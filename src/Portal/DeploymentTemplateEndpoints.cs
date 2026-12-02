using Microsoft.AspNetCore.DataProtection;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static partial class OciRuntimeEndpoints
{
    private sealed record SelectTemplate(Guid Id, string Name, string? Version = null, string? ContractDigest = null);

    private static async Task<IResult> TemplateDescriptorAsync(Guid org, string templateId, HttpContext http, LocalBerthClient runner, CancellationToken ct)
    {
        if (DeploymentTemplates.ById(templateId) is not { } template) return Results.NotFound();
        TemplateTarget? target = null;
        if (runner.Enabled)
            try { target = await runner.ReadAsync<TemplateTarget>(org, Slot, $"templates/{templateId}", ct); }
            catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
            { /* The catalog remains readable while its target is offline. */ }

        var d = template.Definition;
        var a = d.Artifact;
        var binding = template.Bind(org, Guid.Empty, target?.Storage.State ?? "Unavailable");
        return Results.Ok(new { d.Id, d.Name, d.Version, d.SchemaVersion, template.ContractDigest, Contract = d,
            a.Registry, a.Repository, a.Reference, a.SourceDigest, a.Digest, a.Platform, TargetPlatform = target?.Platform,
            Compatible = target?.Platform == a.Platform, ContractAvailable = target?.ContractDigest == template.ContractDigest,
            runner.Enabled, CanManage = BerthEndpoints.CanManage(http), binding.VolumeName, binding.MountPath, binding.Database,
            binding.DatabasePath, binding.Recipe, binding.ReadinessPath, d.Settings.ContainerPort, d.Settings.AppPath, binding.StorageState });
    }

    private static async Task<IResult> ReviewTemplateAsync(Guid org, string templateId, SelectTemplate draft, HttpContext http, LocalBerthClient runner,
        OciRegistry registries, IDataProtectionProvider protection, CancellationToken ct)
    {
        if (DeploymentTemplates.ById(templateId) is not { } template || !runner.Enabled) return Results.NotFound();
        var d = template.Definition;
        if (draft.Version != d.Version || draft.ContractDigest != template.ContractDigest)
        {
            // Older Orchard clients submit only id/name. Keep this exception tied to the original declaration.
            if (draft.Version is not null || draft.ContractDigest is not null || !DeploymentTemplates.AcceptsLegacyReview(template))
                return Results.Conflict(new { error = "The template version or contract digest changed. Refresh the template and review it again." });
        }
        var target = await runner.ReadAsync<TemplateTarget>(org, Slot, $"templates/{templateId}", ct);
        if (target?.Platform != d.Artifact.Platform)
            return Results.Conflict(new { error = $"{d.Name} {d.Version} requires a native {d.Artifact.Platform} local Docker target." });
        if (target.ContractDigest != template.ContractDigest)
            return Results.Conflict(new { error = "The local runner does not have the selected template contract." });
        if (target.Storage.State is not ("New" or "Retained") || target.Storage.VolumeId == Guid.Empty ||
            target.Storage.State == "Retained" && target.Storage.VolumeId is null)
            return Results.Conflict(new { error = "The storage volume is missing or its ownership could not be verified." });
        var a = d.Artifact;
        var artifact = await registries.ReviewAsync(org, template.Source, a.Repository, a.Reference, target.Platform, ct);
        if (artifact is null || !template.MatchesArtifact(artifact))
            return Results.Conflict(new { error = "The upstream registry no longer matches the curated release digests." });
        artifact = artifact with { Template = template.Bind(org, target.Storage.VolumeId ?? Guid.NewGuid(), target.Storage.State) };
        return ProtectReview(org, draft.Id, draft.Name, d.Settings.ContainerPort, d.Settings.AppPath, artifact, http, protection);
    }
}
