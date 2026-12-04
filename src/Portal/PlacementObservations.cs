using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class PlacementObservations
{
    private sealed record Scope(MonitoringExecution Execution, int MonitorRevision, bool Approved = false);
    private sealed record View(Guid Environment, Guid Application, Guid Monitor, Guid Execution,
        string State, DateTimeOffset? ObservedAt, int? HttpStatus);

    private static Task<Scope?> VisibleAsync(Guid org, Guid environment, Guid monitor, HttpContext http, PortalDb db,
        CancellationToken ct, IQueryable<Membership>? authority = null)
    {
        var reader = OnboardingEndpoints.MembershipsFor(db, http.User).Where(m => m.OrganizationId == org);
        var projects = PortalFeature.VisibleProjects(db, http.User);
        var visible = db.ServicePlacements.AsNoTracking().Where(p => p.OrganizationId == org && p.EnvironmentId == environment &&
            !p.Detached && (p.ProjectId == null || projects.Any(project => project.Id == p.ProjectId && project.OrganizationId == org)));
        var executions = db.MonitoringExecutions.AsNoTracking().Include(e => e.Steps).AsSingleQuery();
        var scope = from placement in visible
                    join execution in executions on new { placement.OrganizationId, Id = placement.MonitoringExecutionId }
                        equals new { execution.OrganizationId, Id = (Guid?)execution.Id }
                    where reader.Any() && placement.Id == monitor && execution.EnvironmentId == environment &&
                        visible.Any(p => p.Id == execution.ApplicationId && p.Id != monitor)
                    select new { Execution = execution, MonitorRevision = placement.Revision };
        return authority == null
            ? scope.Select(s => new Scope(s.Execution, s.MonitorRevision, false)).SingleOrDefaultAsync(ct)
            : scope.Select(s => new Scope(s.Execution, s.MonitorRevision, authority.Any())).SingleOrDefaultAsync(ct);
    }

    private static Task<bool> ApprovedAsync(PortalDb db, MonitoringPlan plan, MonitoringExecution execution, CancellationToken ct) =>
        MonitoringContract.AuthorizedOwners(db, plan, execution).AnyAsync(ct);

    public static async Task<IResult> ReadAsync(Guid org, Guid environment, Guid monitor, HttpContext http, PortalDb db,
        LocalBerthClient client, TimeProvider clock, CancellationToken ct)
    {
        var scope = await VisibleAsync(org, environment, monitor, http, db, ct);
        if (scope == null) return Results.NotFound();
        var execution = scope.Execution;
        IResult Result(string state, DateTimeOffset? at = null, int? status = null) =>
            Results.Ok(new View(environment, execution.ApplicationId, monitor, execution.Id, state, at, status));

        var plan = PortalJson.Decode<MonitoringPlan>(execution.Plan);
        if (!client.Enabled || !MonitoringContract.HasBindingSamples(plan.Template)) return Result("Unavailable");
        var monitored = execution.Steps.SingleOrDefault(s => s.ActionId == "monitor" && s.State == "Succeeded")?.ProviderId;
        var relay = execution.Steps.SingleOrDefault(s => s.ActionId == "connect" && s.State == "Succeeded")?.ProviderId;
        if (plan.Organization != org || plan.Environment != environment || plan.Monitor != monitor ||
            plan.Application != execution.ApplicationId || MonitoringContract.Fingerprint(plan) != execution.Fingerprint ||
            execution.ApprovedUtc == null || execution.Status != "Succeeded" || monitored == null || relay == null ||
            execution.ConnectionState is not ("Bound" or "ApplicationStopped") || !await ApprovedAsync(db, plan, execution, ct))
            return Result("Unknown");

        BoundEndpointObservation? sample;
        try { sample = await client.InspectMonitoringAsync<BoundEndpointObservation>(plan, "placement-observation", ct); }
        catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        { sample = null; }

        // Do not publish a late provider reply against a moved placement or changed approval.
        var current = await VisibleAsync(org, environment, monitor, http, db, ct,
            MonitoringContract.AuthorizedOwners(db, plan, execution));
        if (current == null) return Results.NotFound();
        if (current.MonitorRevision != scope.MonitorRevision || current.Execution.Id != execution.Id ||
            current.Execution.Revision != execution.Revision || !current.Approved)
            return Result("Unknown");
        if (sample == null || sample.State == "Unavailable") return Result("Unavailable");
        if (sample is { State: "ExpectedStop", ObservedAt: { } stop }) return Result("ExpectedStop", stop);
        var now = clock.GetUtcNow();
        if (current.Execution.ConnectionState == "Bound" && sample.MonitorReceipt == monitored && sample.RelayReceipt == relay &&
            sample.ObservedAt is { } time && time <= now && sample.State is ("Responding" or "Degraded" or "Stale"))
            return Result(time < now - MonitoringContract.BindingSampleLifetime ? "Stale" : sample.State, time, sample.HttpStatus);
        return Result("Unknown");
    }
}
