using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class HttpMonitoringPreviewV1
{
    [JsonConverter(typeof(JsonStringEnumConverter<RequirementKind>))]
    private enum RequirementKind { HttpEndpoint, MonitorArtifact, RetainedStorage }
    [JsonConverter(typeof(JsonStringEnumConverter<PlanResource>))]
    private enum PlanResource
    {
        [JsonStringEnumMemberName("application")] Application,
        [JsonStringEnumMemberName("monitor")] Monitor,
        [JsonStringEnumMemberName("data")] Data
    }
    private sealed record Requirement(RequirementKind Kind, PlanResource Resource, string Detail);
    private sealed record SecretReference(Guid Id)
    {
        public string Kind => nameof(SecretReference);
        public PlanResource Resource => PlanResource.Monitor;
    }

    private sealed record EnvironmentRef(Guid Id, string Name, int Revision);
    private sealed record PlacementRef(Guid Id, Guid ServiceId, string Name, Guid? ProjectId, string ProjectName, int Revision);
    private sealed record PlacementInput(EnvironmentRef Environment, PlacementRef Placement, int ServiceRevision, int? ProjectRevision);
    private sealed record Step(string Id, string Action, string Title, string Detail, string[] DependsOn);
    private sealed record Binding(string Kind, string Source, string Target);
    private sealed record Preview(string Blueprint, int Version, EnvironmentRef Environment, PlacementRef Application, PlacementRef? Monitor,
        List<Step> Steps, Binding Binding, string DataPolicy, SecretReference[] SecretReferences, Requirement[] Requirements, string Fingerprint = "");

    public static async Task<IResult> ReadAsync(Guid org, Guid environment, Guid application, Guid? monitor,
        HttpContext http, PortalDb db, CancellationToken ct)
    {
        if (application == monitor)
            return Results.BadRequest(new { error = "Choose separate placements for the application and monitor." });

        var visible = PortalFeature.VisibleProjects(db, http.User);
        var selected = await (from placement in db.ServicePlacements.AsNoTracking()
            where placement.OrganizationId == org && placement.EnvironmentId == environment && !placement.Detached &&
                (placement.Id == application || placement.Id == monitor)
            join env in db.ServiceEnvironments on new { placement.OrganizationId, Id = placement.EnvironmentId } equals new { env.OrganizationId, env.Id }
            join service in db.LogicalServices on new { placement.OrganizationId, Id = placement.ServiceId } equals new { service.OrganizationId, service.Id }
            join project in visible on new { placement.OrganizationId, Id = placement.ProjectId } equals new { project.OrganizationId, Id = (Guid?)project.Id } into projects
            from project in projects.DefaultIfEmpty()
            where placement.ProjectId == null || project != null
            select new PlacementInput(new(env.Id, env.Name, env.Revision),
                new(placement.Id, service.Id, service.Name, placement.ProjectId, project == null ? "Direct deployment" : project.Name, placement.Revision), service.Revision, project == null ? null : project.Revision))
            .ToListAsync(ct);
        var target = selected.SingleOrDefault(input => input.Placement.Id == application);
        var existing = selected.SingleOrDefault(input => input.Placement.Id == monitor);
        if (target is null || monitor.HasValue && existing is null) return Results.NotFound();
        return Results.Ok(Describe(org, target, existing));
    }

    private static Preview Describe(Guid org, PlacementInput target, PlacementInput? existing)
    {
        var steps = new List<Step> { new("application", "Reuse", "Reuse the application",
            $"Use the saved placement of {target.Placement.Name} in {target.Environment.Name} as the check target.", []) };
        string dataPolicy;
        string artifactRequirement;
        if (existing is null)
        {
            steps.Add(new("data", "Create", "Create monitoring storage", "Keep check history in storage dedicated to the new monitor.", []));
            steps.Add(new("monitor", "Create", "Create the monitor", "Configure a monitoring service with its own retained history.", ["data"]));
            dataPolicy = "Create dedicated storage for monitoring history. Retain it when the monitor is replaced or removed.";
            artifactRequirement = "Select a qualified monitoring image and verify its immutable digest and platform compatibility.";
        }
        else
        {
            steps.Add(new("monitor", "Reuse", "Reuse the monitor", $"Configure the existing placement of {existing.Placement.Name} in this environment.", []));
            dataPolicy = "Preserve any existing monitoring data in place. Verify the selected monitor's storage and retention settings.";
            artifactRequirement = "Verify that the existing monitor's artifact and runtime support an anonymous HTTP check.";
        }
        steps.Add(new("binding", "Update", "Configure the HTTP check",
            "Update the monitor configuration to check the application endpoint using anonymous HTTP.", ["application", "monitor"]));
        var preview = new Preview("http-monitor", 1, target.Environment, target.Placement, existing?.Placement, steps,
            new("HttpEndpoint", "monitor", "application"), dataPolicy, [], [
                new(RequirementKind.HttpEndpoint, PlanResource.Application,
                    "Identify the application endpoint and verify that it accepts anonymous HTTP from the monitor's network."),
                new(RequirementKind.MonitorArtifact, PlanResource.Monitor, artifactRequirement),
                new(RequirementKind.RetainedStorage, existing is null ? PlanResource.Data : PlanResource.Monitor,
                    "Verify storage ownership, retention and compatibility with the intended runtime target.")
            ]);

        // The signed-in role, read time, and owner-only deployment receipt are outside this review.
        // Include source revisions so a change and subsequent rename back still invalidates an old review.
        var input = new { OrganizationId = org, Preview = preview, target.ServiceRevision, target.ProjectRevision,
            MonitorServiceRevision = existing?.ServiceRevision, MonitorProjectRevision = existing?.ProjectRevision };
        var bytes = JsonSerializer.SerializeToUtf8Bytes(input, PortalJson.Options);
        return preview with { Fingerprint = "sha256:" + Convert.ToHexStringLower(SHA256.HashData(bytes)) };
    }
}
