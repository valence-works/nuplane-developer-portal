using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using NuGet.Packaging;
using Nuplane.Portal.Persistence;
using Wolverine.EntityFrameworkCore;

namespace Nuplane.Portal;

public static partial class BuildEndpoints
{
    internal const int UploadLimit = 32 * 1024 * 1024;

    public static async Task<IResult> UploadAsync(HttpContext http, PortalDb db, ArtifactPaths paths, CancellationToken ct)
    {
        if (http.Request.ContentLength is not (> 0 and <= UploadLimit) ||
            http.Request.ContentType != "application/octet-stream")
            return Results.BadRequest(new { error = "Upload a .nupkg using application/octet-stream (32 MiB maximum)." });

        var project = Project(http);
        var id = Guid.NewGuid();
        var file = paths.Upload(project.OrganizationId, project.Id, id);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var committed = false;
        try
        {
            string packageId;
            string version;
            string digest;
            await using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None))
            {
                await http.Request.Body.CopyToAsync(output, ct);
                output.Position = 0;
                digest = Convert.ToBase64String(await SHA512.HashDataAsync(output, ct));
                output.Position = 0;
                using var archive = new ZipArchive(output, ZipArchiveMode.Read, leaveOpen: true);
                var nuspec = archive.Entries.SingleOrDefault(x =>
                    !x.FullName.Contains('/') && x.Name.EndsWith(".nuspec", StringComparison.OrdinalIgnoreCase));
                if (nuspec is null || nuspec.Length > 256 * 1024)
                    return Results.BadRequest(new { error = "The package requires one valid NuGet manifest." });
                using var reader = new PackageArchiveReader(archive);
                var identity = await reader.GetIdentityAsync(ct);
                packageId = identity.Id.ToLowerInvariant();
                version = identity.Version.ToNormalizedString().ToLowerInvariant();
                if (!PackageIdPattern().IsMatch(packageId) || version.Length > 100)
                    return Results.BadRequest(new { error = "The package identity is invalid." });
            }

            var current = await FindVersionAsync(db, project, packageId, version, ct);
            if (current is not null) return ExistingPackage(current, digest);
            var package = new PackageVersion
            {
                Id = id, OrganizationId = project.OrganizationId, ProjectId = project.Id,
                PackageId = packageId, Version = version, Sha512 = digest
            };
            db.Packages.Add(package);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException)
            {
                db.Entry(package).State = EntityState.Detached;
                current = await FindVersionAsync(db, project, packageId, version, ct);
                if (current is null) throw;
                return ExistingPackage(current, digest);
            }
            committed = true;
            return Results.Ok(new { package.Id, package.PackageId, package.Version });
        }
        catch (Exception exception) when (exception is InvalidDataException or ArgumentException or InvalidOperationException or
            System.Xml.XmlException or NuGet.Packaging.Core.PackagingException)
        {
            return Results.BadRequest(new { error = "The upload is not a valid NuGet package." });
        }
        finally
        {
            if (!committed) File.Delete(file);
        }
    }

    private static Task<PackageVersion?> FindVersionAsync(PortalDb db, ImageProject project, string id, string version, CancellationToken ct) =>
        db.Packages.SingleOrDefaultAsync(x => x.OrganizationId == project.OrganizationId && x.ProjectId == project.Id &&
            x.PackageId == id && x.Version == version, ct);

    private static IResult ExistingPackage(PackageVersion package, string digest) =>
        package.Sha512 == digest
            ? Results.Ok(new { package.Id, package.PackageId, package.Version })
            : Results.Conflict(new { error = "This package version already exists with different contents. Upload the original archive or pack it with a new version." });

    public static async Task<IResult> PlanAsync(Guid package, HttpContext http, PortalDb db, IConfiguration config, CancellationToken ct)
    {
        var project = Project(http);
        var upload = await db.Packages.FindAsync([project.OrganizationId, project.Id, package], ct);
        if (upload is null) return Results.NotFound();
        var platform = config["Portal:Platform"] ?? (RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "linux/arm64" : "linux/amd64");
        var input = new OperationInput(project.OrganizationId, project.Id, Guid.NewGuid(), upload.Id, OperationKind.Plan,
            null, upload.PackageId, upload.Version, upload.Sha512, project.BaseImage, project.ShellSettings, platform);
        return await EnqueueAsync(input, http, db, ct);
    }

    public static Task<IResult> BuildAsync(Guid plan, HttpContext http, PortalDb db, CancellationToken ct) =>
        ContinueAsync(plan, OperationKind.Plan, OperationKind.Build, http, db, ct);

    public static Task<IResult> PublishAsync(Guid build, HttpContext http, PortalDb db, CancellationToken ct) =>
        ContinueAsync(build, OperationKind.Build, OperationKind.Publish, http, db, ct);

    private static async Task<IResult> ContinueAsync(Guid id, OperationKind prior, OperationKind next, HttpContext http,
        PortalDb db, CancellationToken ct)
    {
        var parent = await FindAsync(id, http, db, ct);
        if (parent is null || parent.Kind != prior) return Results.NotFound();
        if (parent.Status != OperationStatus.Succeeded)
            return Results.Conflict(new { error = "The prerequisite operation has not succeeded." });

        var existing = await FindChildAsync(db, parent.OrganizationId, parent.ProjectId, id, next, ct);
        if (existing is not null) return Accepted(existing);

        var input = PortalJson.Decode<OperationInput>(parent.InputJson) with
        {
            OperationId = Guid.NewGuid(), ParentId = parent.Id, Kind = next
        };
        return await EnqueueAsync(input, http, db, ct);
    }

    private static Task<Operation?> FindChildAsync(PortalDb db, Guid org, Guid project, Guid id, OperationKind kind, CancellationToken ct) =>
        db.Operations.AsNoTracking().SingleOrDefaultAsync(x => x.OrganizationId == org && x.ProjectId == project &&
            x.ParentId == id && x.Kind == kind, ct);

    private static async Task<IResult> EnqueueAsync(OperationInput input, HttpContext http, PortalDb db, CancellationToken ct)
    {
        var operation = new Operation
        {
            OrganizationId = input.OrganizationId, ProjectId = input.ProjectId, Id = input.OperationId, Kind = input.Kind,
            PackageId = input.PackageId, ParentId = input.ParentId, InputJson = PortalJson.Encode(input)
        };
        db.Operations.Add(operation);
        var outbox = http.Features.Get<PortalHostServices>()!.Provider.GetRequiredService<IDbContextOutbox>();
        outbox.Enroll(db);
        await outbox.PublishAsync(new DispatchOperation(input.OrganizationId, input.ProjectId, input.OperationId));
        try { await outbox.SaveChangesAndFlushMessagesAsync(ct); }
        catch (DbUpdateException) when (input.ParentId.HasValue)
        {
            var existing = await FindChildAsync(db, input.OrganizationId, input.ProjectId, input.ParentId.Value, input.Kind, ct);
            if (existing is null) throw;
            return Accepted(existing);
        }
        return Accepted(operation);
    }

    public static async Task<IResult> GetAsync(Guid id, HttpContext http, PortalDb db, CancellationToken ct)
    {
        var operation = await FindAsync(id, http, db, ct);
        return operation is null ? Results.NotFound() : Results.Ok(new
        {
            operation.Id, operation.ParentId, Kind = operation.Kind.ToString(), Status = operation.Status.ToString(),
            operation.ExternalExecutionId, operation.Error,
            Result = operation.ResultJson is null ? null : PortalJson.Decode<OperationResult>(operation.ResultJson)
        });
    }

    public static async Task<IResult> LogsAsync(Guid id, HttpContext http, PortalDb db, ArtifactPaths paths, CancellationToken ct)
    {
        var operation = await FindAsync(id, http, db, ct);
        if (operation is null) return Results.NotFound();
        var file = Path.Combine(paths.Job(operation.OrganizationId, operation.ProjectId, id), "build.log");
        if (!File.Exists(file)) return Results.Text("", "text/plain");
        return Results.Stream(new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite), "text/plain");
    }

    public static async Task<IResult> InputsAsync(Guid id, HttpContext http, PortalDb db, ArtifactPaths paths, CancellationToken ct)
    {
        var operation = await FindAsync(id, http, db, ct);
        if (operation is not { Kind: OperationKind.Plan, Status: OperationStatus.Succeeded }) return Results.NotFound();
        var dir = paths.Job(operation.OrganizationId, operation.ProjectId, id);
        return Results.File(Path.Combine(dir, "inputs.zip"), "application/zip", "nuplane-build-inputs.zip");
    }

    private static IResult Accepted(Operation op) =>
        Results.Accepted($"/api/orgs/{op.OrganizationId}/projects/{op.ProjectId}/operations/{op.Id}", new { op.Id });

    private static ImageProject Project(HttpContext http) => (ImageProject)http.Items[typeof(ImageProject)]!;

    private static Task<Operation?> FindAsync(Guid id, HttpContext http, PortalDb db, CancellationToken ct)
    {
        var project = Project(http);
        return db.Operations.AsNoTracking().SingleOrDefaultAsync(x =>
            x.OrganizationId == project.OrganizationId && x.ProjectId == project.Id && x.Id == id, ct);
    }

    [GeneratedRegex(@"\A[a-z0-9_][a-z0-9_.-]{0,99}\z", RegexOptions.CultureInvariant)]
    private static partial Regex PackageIdPattern();
}
