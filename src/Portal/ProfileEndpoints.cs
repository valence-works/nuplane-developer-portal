using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class ProfileEndpoints
{
    internal sealed record Review(Guid[]? PackageIds, JsonElement ShellSettings, int ProjectRevision, Guid? ProfilePlanId);

    internal static async Task<IResult> ReadAsync(Guid? planId, HttpContext http, PortalDb db, ConfiguredFeed feed, CancellationToken ct)
    {
        var project = BuildEndpoints.Project(http);
        var plans = BuildEndpoints.ProjectOperations(db, project).Where(row => row.Kind == OperationKind.Plan);
        var sourceId = planId ?? project.ProfilePlanId;
        var plan = sourceId.HasValue ? await plans.SingleOrDefaultAsync(row => row.Id == sourceId, ct)
            : await plans.Where(row => row.AutomaticBaselineId == null).OrderByDescending(row => row.CreatedUtc).ThenByDescending(row => row.Id).FirstOrDefaultAsync(ct);
        if (planId.HasValue && plan is null) return Results.NotFound();
        var input = plan is null ? null : PortalJson.Decode<OperationInput>(plan.InputJson);
        var feeds = await ProfileFeeds.AvailableAsync(http, db, feed, ct);
        return Results.Ok(new { PlanId = plan?.Id, project.ProfilePlanId, ProjectRevision = project.Revision,
            PackageIds = input?.DirectPackages().Select(p => p.PackageId) ?? [],
            ShellSettings = input is not null && (input.ProjectRevision == project.Revision || input.ProjectSettingsHash == Hash(project.ShellSettings)) ? input.ShellSettings : project.ShellSettings,
            Feeds = feeds.Select(s => new { s.Id, s.Name }) });
    }

    internal static async Task<IResult> FeaturesAsync(Guid package, HttpContext http, PortalDb db, ArtifactStore artifacts, CancellationToken ct)
    {
        var project = BuildEndpoints.Project(http);
        if (!await db.Packages.AnyAsync(p => p.OrganizationId == project.OrganizationId && p.ProjectId == project.Id && p.Id == package, ct))
            return Results.NotFound();
        await using var stream = await artifacts.OpenPackageAsync(project.OrganizationId, project.Id, package, ct);
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
        try
        {
            if (await ReadEntryAsync(archive, "elsa-package.json", ct) is { } manifest)
            {
                using (manifest)
                    return Results.Ok(manifest.RootElement.GetProperty("features").EnumerateArray().Select(f => f.Clone()).ToArray());
            }
            if (await ReadEntryAsync(archive, "packboat/routes.json", ct) is { } routes)
            {
                using (routes)
                    return Results.Ok(routes.RootElement.EnumerateArray().Select(r => r.GetProperty("feature").GetString())
                        .Where(id => !string.IsNullOrWhiteSpace(id)).Distinct(StringComparer.OrdinalIgnoreCase)
                        .Select(id => new { Id = id, DisplayName = id, Extensions = new { CshellsFeatureName = id } }).ToArray());
            }
            return Results.Ok(Array.Empty<object>());
        }
        catch (Exception e) when (e is JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
        {
            return Results.UnprocessableEntity(new { error = "This package has unreadable feature metadata. Use shell settings JSON to configure it." });
        }
    }

    private static async Task<JsonDocument?> ReadEntryAsync(ZipArchive archive, string name, CancellationToken ct)
    {
        var entry = archive.GetEntry(name);
        if (entry is null) return null;
        if (entry.Length is <= 0 or > 524288) throw new InvalidDataException();
        var bytes = new byte[entry.Length + 1];
        await using var content = entry.Open();
        var length = await content.ReadAtLeastAsync(bytes, bytes.Length, false, ct);
        if (length != entry.Length) throw new InvalidDataException();
        return JsonDocument.Parse(bytes.AsMemory(0, length));
    }

    internal static async Task<IResult> PlanAsync(Review request, HttpContext http, PortalDb db, IConfiguration config, ConfiguredFeed feed, CancellationToken ct)
    {
        var project = BuildEndpoints.Project(http);
        if (request.ProfilePlanId != project.ProfilePlanId) return ProfileChanged();
        if (request.ProjectRevision != project.Revision) return Results.Conflict(new { error = "Project settings changed. Reopen the profile to review the current settings." });
        if (request.PackageIds is not { Length: > 0 and <= 32 } ids || ids.Distinct().Count() != ids.Length)
            return Results.BadRequest(new { error = "Choose between 1 and 32 distinct packages." });
        if (request.ShellSettings.ValueKind != JsonValueKind.Object || request.ShellSettings.GetRawText().Length > 65536)
            return Results.BadRequest(new { error = "Enter shell settings as a JSON object of up to 65536 characters." });
        var rows = await db.Packages.AsNoTracking().Where(p => p.OrganizationId == project.OrganizationId && p.ProjectId == project.Id && ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        if (rows.Count != ids.Length) return Results.NotFound(new { error = "A selected package is unavailable in this project." });
        var packages = ids.Select(id => rows[id]).ToArray();
        if (packages.DistinctBy(p => p.PackageId, StringComparer.OrdinalIgnoreCase).Count() != packages.Length)
            return Results.BadRequest(new { error = "Choose one version of each package." });
        var feeds = await ProfileFeeds.AvailableAsync(http, db, feed, ct);
        var sourceIds = packages.SelectMany(p => feeds.Where(s => s.Resource != null && s.Resource.Address == p.SourceFeed)
            .Select(s => s.Id)).Prepend(project.FeedId ?? Guid.Empty).Where(id => id != Guid.Empty).Distinct().ToArray();
        try
        {
            return await BuildEndpoints.QueuePlanAsync(project, packages[0], http, db, config, ct, request.ShellSettings.GetRawText(),
                packages.Skip(1).Select(p => new ProfilePackage(p.Id, p.PackageId, p.Version, p.Sha512, p.SourceFeed)).ToArray(), sourceIds);
        }
        catch (DbUpdateConcurrencyException) { return ProfileChanged(); }
    }

    internal static string Hash(string settings) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(settings)));

    private static IResult ProfileChanged() => Results.Conflict(new { error = "Another review changed this profile. Reopen the current profile before reviewing." });
}
