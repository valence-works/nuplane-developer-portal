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
                var executed = await ClaimAsync(stoppingToken);
                if (await MonitoringConnectionService.CheckNextAsync(scopes, stoppingToken) || executed) continue;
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
        var record = await db.MonitoringExecutions.Include(e => e.Steps).SingleOrDefaultAsync(e => e.OrganizationId == next.OrganizationId && e.Id == next.Id && e.Lease == lease, ct);
        if (record == null) return true;
        var plan = PortalJson.Decode<MonitoringPlan>(record.Plan);
        if (MonitoringContract.Fingerprint(plan) != record.Fingerprint) throw new InvalidDataException("Invalid stored plan fingerprint.");

        // Revision is a fencing token. Every action receipt and lease update are saved in one transaction.
        foreach (var action in plan.Actions)
        {
            var step = record.Steps.Single(s => s.ActionId == action.Id);
            var completed = step.State == "Succeeded";
            if (!await MonitoringContract.AuthorizedOwners(db, plan, record).AnyAsync(ct))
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
                if (observation.State is "Absent" or "Created" or "Unrecorded")
                {
                    if (Failpoint(action.Id + "-before"))
                    {
                        await StopAsync(db, record, step, "Failed", "The target could not start this action. Existing resources were retained.", ct);
                        return true;
                    }
                    var unrecorded = observation.State == "Unrecorded" ? observation.ProviderId : null;
                    await using (var dispatch = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct))
                    {
                        if (!await MonitoringContract.AuthorizedOwners(db, plan, record).AnyAsync(ct))
                        {
                            await StopAsync(db, record, step, "NeedsReview", "Approval or placement changed during reconciliation.", ct);
                            await dispatch.CommitAsync(ct);
                            return true;
                        }
                        step.State = "Executing";
                        step.Detail = null;
                        if (unrecorded == null) step.Attempts++;
                        record.LeaseUntilUtc = DateTime.UtcNow + LeaseDuration;
                        record.Revision++;
                        await db.SaveChangesAsync(ct);
                        await dispatch.CommitAsync(ct);
                    }
                    observation = await runner.MonitoringAsync(plan, action.Id, true, ct, unrecorded);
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
                await StopAsync(db, record, step, observation.State switch { "Conflict" => "NeedsReview", "Failed" => "Failed", "AwaitingSetup" => "AwaitingSetup", _ => "Uncertain" },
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
        await using var completion = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        if (!await MonitoringContract.AuthorizedOwners(db, plan, record).AnyAsync(ct))
        {
            await StopAsync(db, record, null, "NeedsReview", "Approval or placement changed during execution. Completed action receipts were retained.", ct);
            await completion.CommitAsync(ct);
            return true;
        }
        var application = await db.ServicePlacements.AsNoTracking().SingleAsync(p => p.OrganizationId == plan.Organization && p.Id == plan.Application, ct);
        var appName = await db.LogicalServices.Where(s => s.OrganizationId == plan.Organization && s.Id == application.ServiceId).Select(s => s.Name).SingleAsync(ct);
        var display = plan.DashboardCheck == null ? "HTTP monitor" : "Uptime Kuma";
        var name = $"{display} · {appName[..Math.Min(appName.Length, 85)]} · {plan.Monitor.ToString("N")[..12]}";
        var service = new LogicalService { OrganizationId = plan.Organization, Id = MonitoringContract.Identity(plan.Monitor.ToString(), "service"),
            Name = name, NameKey = name.ToUpperInvariant(), Revision = 1, UpdatedUtc = DateTime.UtcNow };
        db.LogicalServices.Add(service);
        db.ServicePlacements.Add(new() { OrganizationId = plan.Organization, Id = plan.Monitor, EnvironmentId = plan.Environment,
            ServiceId = service.Id, MonitoringExecutionId = record.Id, Revision = 1, UpdatedUtc = DateTime.UtcNow });
        if (plan.ReconnectionPolicy == MonitoringContract.SameInstanceReconnect)
        {
            record.NextConnectionCheckUtc = DateTime.UtcNow;
            record.ConnectionState = "Bound";
        }
        await StopAsync(db, record, null, "Succeeded", null, ct);
        await completion.CommitAsync(ct);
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

}
