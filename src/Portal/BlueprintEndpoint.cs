using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class BlueprintEndpoint
{
    internal static async Task<IResult> ReadAsync(Guid id, Guid? deployment, HttpContext http, PortalDb db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var project = BuildEndpoints.Project(http);
        var successful = db.Operations.AsNoTracking().Where(op => op.OrganizationId == project.OrganizationId &&
            op.ProjectId == project.Id && op.Status == OperationStatus.Succeeded);
        var chain = await (from publication in successful
            join build in successful on publication.ParentId equals (Guid?)build.Id
            join plan in successful on build.ParentId equals (Guid?)plan.Id
            where publication.Id == id && publication.Kind == OperationKind.Publish && build.Kind == OperationKind.Build &&
                plan.Kind == OperationKind.Plan && publication.PackageId == build.PackageId && build.PackageId == plan.PackageId
            select new { Publication = publication.ResultJson, BuildId = build.Id, PlanId = plan.Id,
                Plan = plan.ResultJson, Input = plan.InputJson }).SingleOrDefaultAsync(ct);
        if (chain?.Publication is null || chain.Plan is null) return Results.NotFound();
        var published = PortalJson.Decode<OperationResult>(chain.Publication);
        var planned = PortalJson.Decode<OperationResult>(chain.Plan);
        if (published.Digest is not { } digest || !ContainerRegistryReleases.IsDigest(digest) ||
            published.Image is not { } image || !image.EndsWith("@" + digest, StringComparison.Ordinal) ||
            planned.Plan is not { } manifest) return Results.NotFound();
        var input = PortalJson.Decode<OperationInput>(chain.Input);
        DeploymentReceipt? receipt = null;
        if (deployment is { } operationId)
        {
            if (((Membership)http.Items[typeof(Membership)]!).Role != MembershipRole.Owner) return Results.StatusCode(StatusCodes.Status403Forbidden);
            var row = await db.CloudOperations.AsNoTracking().SingleOrDefaultAsync(op => op.OrganizationId == project.OrganizationId &&
                op.Id == operationId && op.Kind == CloudOperationKind.Deployment, ct);
            if (row is null) return Results.NotFound();
            var selected = PortalJson.Decode<DeploymentInput>(row.Input);
            if (selected.ProjectId != project.Id || selected.PublicationId != id || selected.Image != image || selected.Digest != digest)
                return Results.NotFound();
            receipt = new(row.Id, row.Status.ToString(), row.Result is null ? null : PortalJson.Decode<DeploymentResult>(row.Result).Revision);
        }
        using var settings = JsonDocument.Parse(input.ShellSettings);
        var shells = Property(Property(settings.RootElement, "CShells"), "Shells");
        return Results.Ok(new { PublicationId = id, chain.BuildId, chain.PlanId, Image = image, Digest = digest,
            Package = new { Id = input.NuGetId, input.Version, input.Sha512 },
            Platform = String(manifest, "platform"), BaseImageDigest = String(manifest, "baseImageDigest"),
            SettingsHash = String(manifest, "shellSettingsSha256"), Shells = ReadShells(shells), planned.DeclaredRoutes,
            Deployment = receipt });
    }

    private static Shell[] ReadShells(JsonElement shells) => shells.ValueKind != JsonValueKind.Object ? [] :
        shells.EnumerateObject().Select(shell =>
        {
            var features = Property(shell.Value, "Features");
            var enabled = features.ValueKind == JsonValueKind.Object ? features.EnumerateObject()
                .Where(entry => entry.Value.ValueKind == JsonValueKind.True).Select(entry => entry.Name).ToArray() : [];
            var routing = Property(Property(shell.Value, "Configuration"), "WebRouting");
            return new Shell(shell.Name, String(routing, "Path"), enabled);
        }).ToArray();

    private static JsonElement Property(JsonElement parent, string name) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) ? value : default;
    private static string? String(JsonElement parent, string name) =>
        Property(parent, name) is { ValueKind: JsonValueKind.String } element ? element.GetString() : null;
    private sealed record Shell(string Name, string? Path, string[] Features);
    private sealed record DeploymentReceipt(Guid Id, string Status, string? Revision);
}
