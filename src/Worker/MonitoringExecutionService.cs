using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

internal sealed class MonitoringExecutionService(IServiceScopeFactory scopes, ILogger<MonitoringExecutionService> log,
    IHostEnvironment host, IConfiguration settings) : BackgroundService
{
    private static readonly TimeSpan LeaseDuration = TimeSpan.FromMinutes(2);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (await ClaimAsync(stoppingToken)) continue;
            }
            catch (Exception e) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogWarning("Monitoring reconciliation will retry after {ErrorType}.", e.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }

    private async Task<bool> ClaimAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PortalDb>();
        var now = DateTime.UtcNow;
        var ready = db.MonitoringExecutions.Where(e => e.ApprovedUtc != null &&
            (e.Status == "Pending" || (e.Status == "Executing" && e.LeaseUntilUtc <= now)));
        var next = await ready.OrderBy(e => e.ApprovedUtc).Select(e => new { e.OrganizationId, e.Id, e.Revision }).FirstOrDefaultAsync(ct);
        if (next == null) return false;
        var lease = Guid.NewGuid();
        var claimed = await ready.Where(e => e.OrganizationId == next.OrganizationId && e.Id == next.Id && e.Revision == next.Revision)
            .ExecuteUpdateAsync(set => set.SetProperty(e => e.Lease, lease).SetProperty(e => e.LeaseUntilUtc, now + LeaseDuration)
                .SetProperty(e => e.Status, "Executing").SetProperty(e => e.Revision, e => e.Revision + 1), ct);
        if (claimed == 0) return true;
        var runner = scope.ServiceProvider.GetRequiredService<MonitoringRunnerClient>();
        var record = await db.MonitoringExecutions.Include(e => e.Steps).SingleAsync(e => e.OrganizationId == next.OrganizationId && e.Id == next.Id, ct);
        var plan = PortalJson.Decode<MonitoringPlan>(record.Plan);
        if (MonitoringContract.Fingerprint(plan) != record.Fingerprint) throw new InvalidDataException("Invalid stored plan fingerprint.");

        // Revision is a fencing token. Every action receipt and lease update are saved in one transaction.
        foreach (var action in plan.Actions)
        {
            var step = record.Steps.Single(s => s.ActionId == action.Id);
            var completed = step.State == "Succeeded";
            if (!await AuthorizedAsync(db, plan, record.RequestedBy, ct))
            {
                await StopAsync(db, record, completed ? null : step, "NeedsReview", "The approving membership, placement or target changed.", ct);
                return true;
            }
            record.LeaseUntilUtc = DateTime.UtcNow + LeaseDuration;
            record.Revision++;
            await db.SaveChangesAsync(ct);
            ActionObservation observation;
            try
            {
                observation = await runner.MonitoringAsync(plan, action.Id, false, ct);
                if (completed)
                {
                    if (observation.State == "Succeeded" && observation.ProviderId == step.ProviderId) continue;
                    await StopAsync(db, record, null, "NeedsReview", "A completed resource changed.", ct);
                    return true;
                }
                if (observation.State is "Absent" or "Created")
                {
                    if (Failpoint(action.Id + "-before"))
                    {
                        await StopAsync(db, record, step, "Failed", "The target could not start this action. Existing resources were retained.", ct);
                        return true;
                    }
                    if (!await AuthorizedAsync(db, plan, record.RequestedBy, ct))
                    {
                        await StopAsync(db, record, step, "NeedsReview", "Approval or placement changed during reconciliation.", ct);
                        return true;
                    }
                    step.State = "Executing";
                    step.Detail = null;
                    step.Attempts++;
                    record.Revision++;
                    await db.SaveChangesAsync(ct);
                    observation = await runner.MonitoringAsync(plan, action.Id, true, ct);
                    if (Failpoint(action.Id + "-unacknowledged")) throw new HttpRequestException("Acknowledgement unavailable.");
                }
            }
            catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or InvalidDataException or System.Text.Json.JsonException)
            {
                await StopAsync(db, record, completed ? null : step, "Uncertain", "The target did not confirm the outcome. Reconcile before retrying.", ct);
                return true;
            }
            if (observation.State != "Succeeded" || string.IsNullOrEmpty(observation.ProviderId))
            {
                await StopAsync(db, record, step, observation.State switch { "Conflict" => "NeedsReview", "Failed" => "Failed", _ => "Uncertain" },
                    observation.Detail ?? "Review the observed resource before continuing.", ct);
                return true;
            }
            step.State = "Succeeded";
            step.ProviderId = observation.ProviderId;
            step.Detail = null;
            step.CompletedUtc = DateTime.UtcNow;
            record.Revision++;
            await db.SaveChangesAsync(ct);
        }
        if (!await AuthorizedAsync(db, plan, record.RequestedBy, ct))
        {
            await StopAsync(db, record, null, "NeedsReview", "The application changed during execution.", ct);
            return true;
        }
        var application = await db.ServicePlacements.AsNoTracking().SingleAsync(p => p.OrganizationId == plan.Organization && p.Id == plan.Application, ct);
        var appName = await db.LogicalServices.Where(s => s.OrganizationId == plan.Organization && s.Id == application.ServiceId).Select(s => s.Name).SingleAsync(ct);
        var name = $"HTTP monitor · {appName[..Math.Min(appName.Length, 85)]} · {plan.Monitor.ToString("N")[..12]}";
        var service = new LogicalService { OrganizationId = plan.Organization, Id = MonitoringContract.Identity(plan.Monitor.ToString(), "service"),
            Name = name, NameKey = name.ToUpperInvariant(), Revision = 1, UpdatedUtc = DateTime.UtcNow };
        db.LogicalServices.Add(service);
        db.ServicePlacements.Add(new() { OrganizationId = plan.Organization, Id = plan.Monitor, EnvironmentId = plan.Environment,
            ServiceId = service.Id, MonitoringExecutionId = record.Id, Revision = 1, UpdatedUtc = DateTime.UtcNow });
        await StopAsync(db, record, null, "Succeeded", null, ct);
        return true;
    }

    private bool Failpoint(string name)
    {
        if (!host.IsDevelopment() || settings["Testing:MonitoringFaultDirectory"] is not { Length: > 0 } directory) return false;
        return File.Exists(Path.Combine(directory, name));
    }

    private static async Task StopAsync(PortalDb db, MonitoringExecution record, MonitoringStep? step, string state, string? detail, CancellationToken ct)
    {
        if (step != null) { step.State = state; step.Detail = detail; }
        record.Status = state;
        record.Detail = detail;
        record.Lease = null;
        record.LeaseUntilUtc = null;
        record.Revision++;
        await db.SaveChangesAsync(ct);
    }

    private static async Task<bool> AuthorizedAsync(PortalDb db, MonitoringPlan p, Guid owner, CancellationToken ct) =>
        await db.Memberships.AnyAsync(m => m.OrganizationId == p.Organization && m.Id == owner && m.Role == MembershipRole.Owner, ct) &&
        await (from placement in db.ServicePlacements
               join environment in db.ServiceEnvironments on new { placement.OrganizationId, Id = placement.EnvironmentId } equals new { environment.OrganizationId, environment.Id }
               join service in db.LogicalServices on new { placement.OrganizationId, Id = placement.ServiceId } equals new { service.OrganizationId, service.Id }
               where placement.OrganizationId == p.Organization && placement.Id == p.Application && !placement.Detached && placement.Revision == p.PlacementRevision &&
                   placement.LocalLaunchId == p.Endpoint.Launch && placement.ProjectId == p.Project && service.Revision == p.ServiceRevision &&
                   environment.Id == p.Environment && environment.Revision == p.EnvironmentRevision && environment.ExecutionTargetId == p.Target.Id
               select placement.Id).AnyAsync(ct) &&
        (p.Project == null || await db.Projects.AnyAsync(project => project.Id == p.Project && project.OrganizationId == p.Organization && project.Revision == p.ProjectRevision, ct));
}
