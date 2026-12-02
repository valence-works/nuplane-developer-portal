using Microsoft.AspNetCore.DataProtection;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static partial class OciRuntimeEndpoints
{
    private sealed record SelectOrchard(Guid Id, string Name);

    private static async Task<IResult> OrchardDescriptorAsync(Guid org, HttpContext http, LocalBerthClient runner, CancellationToken ct)
    {
        OrchardTarget? target = null;
        if (runner.Enabled)
            try { target = await runner.ReadAsync<OrchardTarget>(org, Slot, "templates/orchard-core", ct); }
            catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
            { /* The catalog remains readable while its target is offline. */ }

        return Results.Ok(new { OrchardTemplate.Id, OrchardTemplate.Name, OrchardTemplate.Version, OrchardTemplate.Source.Registry,
            Repository = OrchardTemplate.Source.Namespace, Reference = OrchardTemplate.Version, OrchardTemplate.SourceDigest, OrchardTemplate.Digest,
            OrchardTemplate.Platform, TargetPlatform = target?.Platform, Compatible = target?.Platform == OrchardTemplate.Platform,
            runner.Enabled, CanManage = BerthEndpoints.CanManage(http), VolumeName = OrchardTemplate.VolumeName(org),
            OrchardTemplate.MountPath, OrchardTemplate.Database, OrchardTemplate.DatabasePath, OrchardTemplate.Recipe,
            OrchardTemplate.ReadinessPath, ContainerPort = 80, AppPath = "/", StorageState = target?.Storage.State ?? "Unavailable" });
    }

    private static async Task<IResult> ReviewOrchardAsync(Guid org, SelectOrchard draft, HttpContext http, LocalBerthClient runner, OciRegistry registries,
        IDataProtectionProvider protection, CancellationToken ct)
    {
        if (!runner.Enabled) return Results.NotFound();
        var target = await runner.ReadAsync<OrchardTarget>(org, Slot, "templates/orchard-core", ct);
        if (target?.Platform != OrchardTemplate.Platform)
            return Results.Conflict(new { error = "Orchard Core CMS 3.0.1 requires a native linux/amd64 local Docker target." });
        if (target.Storage.State is not ("New" or "Retained"))
            return Results.Conflict(new { error = "The storage volume is missing or its ownership could not be verified." });
        var source = OrchardTemplate.Source;
        var artifact = await registries.ReviewAsync(org, source, source.Namespace, OrchardTemplate.Version, target.Platform, ct);
        if (artifact is null || !OrchardTemplate.MatchesArtifact(artifact))
            return Results.Conflict(new { error = "The upstream registry no longer matches the curated release digests." });
        artifact = artifact with { Template = OrchardTemplate.Bind(org, target.Storage.VolumeId ?? Guid.NewGuid(), target.Storage.State) };
        return ProtectReview(org, draft.Id, draft.Name, 80, "/", artifact, http, protection);
    }
}
