using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

internal static class MonitoringConnectionService
{
    internal static async Task<bool> CheckNextAsync(IServiceScopeFactory scopes, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PortalDb>();
        var now = DateTime.UtcNow;
        var due = db.MonitoringExecutions.Where(e => e.Status == "Succeeded" && e.NextConnectionCheckUtc <= now);
        var next = await due.OrderBy(e => e.NextConnectionCheckUtc).Select(e => new { e.OrganizationId, e.Id, e.Revision }).FirstOrDefaultAsync(ct);
        if (next == null) return false;
        // Reserve this check before contacting Docker. If the worker exits, the reservation expires.
        var claimed = await due.Where(e => e.OrganizationId == next.OrganizationId && e.Id == next.Id && e.Revision == next.Revision)
            .ExecuteUpdateAsync(set => set.SetProperty(e => e.NextConnectionCheckUtc, now.AddMinutes(2)).SetProperty(e => e.Revision, e => e.Revision + 1), ct);
        if (claimed == 0) return true;
        var revision = next.Revision + 1;
        var execution = db.MonitoringExecutions.Where(e => e.OrganizationId == next.OrganizationId && e.Id == next.Id);
        var record = await execution.AsNoTracking().SingleOrDefaultAsync(e => e.Revision == revision, ct);
        if (record == null) return true;
        var plan = PortalJson.Decode<MonitoringPlan>(record.Plan);
        var owners = MonitoringContract.AuthorizedOwners(db, plan, record);
        var eligible = execution.Where(e => e.Revision == revision && owners.Any());
        RelayConnectionObservation observation = new("NeedsReview");
        if (plan.Version == 2 && plan.ReconnectionPolicy == MonitoringContract.SameInstanceReconnect &&
            MonitoringContract.Fingerprint(plan) == record.Fingerprint && await owners.AnyAsync(ct))
        {
            var runner = scope.ServiceProvider.GetRequiredService<MonitoringRunnerClient>();
            try
            {
                if (plan.DashboardCheck != null)
                {
                    var expectedCheck = await db.Set<MonitoringStep>().Where(step => step.OrganizationId == record.OrganizationId &&
                        step.ExecutionId == record.Id && step.ActionId == "check" && step.State == "Succeeded")
                        .Select(step => step.ProviderId).SingleOrDefaultAsync(ct);
                    var check = await runner.MonitoringAsync(plan, "check", false, ct);
                    if (check.State == "Unknown") observation = new("Unknown");
                    else if (check.State == "Succeeded" && check.ProviderId == expectedCheck)
                        observation = await runner.ConnectionAsync(plan, false, ct);
                }
                else observation = await runner.ConnectionAsync(plan, false, ct);
                // The runner returns after stopping. Each dispatch reserves its own revision and authority.
                for (var dispatch = 0; dispatch < 2 && observation.State is ("ReconnectRequired" or "RestartPending"); dispatch++)
                {
                    if (await eligible.ExecuteUpdateAsync(set => set.SetProperty(e => e.ConnectionState, "Reconnecting")
                        .SetProperty(e => e.NextConnectionCheckUtc, DateTime.UtcNow.AddMinutes(2))
                        .SetProperty(e => e.Revision, e => e.Revision + 1), ct) == 0)
                    {
                        observation = new("NeedsReview");
                        break;
                    }
                    revision++;
                    observation = await runner.ConnectionAsync(plan, true, ct);
                }
            }
            catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or InvalidDataException or System.Text.Json.JsonException)
            {
                observation = new("Unknown");
            }
        }

        // Publish the attachment receipt and its state together. A late reply cannot describe a moved
        // placement as Bound or overwrite a newer worker's reservation or fresh owner approval.
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var state = observation.State;
        if (state != "NeedsReview" && await eligible.ExecuteUpdateAsync(set => set.SetProperty(e => e.ConnectionState, state)
            .SetProperty(e => e.NextConnectionCheckUtc, DateTime.UtcNow.AddSeconds(12)).SetProperty(e => e.Revision, e => e.Revision + 1), ct) == 1)
        {
            if (state == "Bound") await KeepReceiptAsync(db, record, observation, ct);
            await db.SaveChangesAsync(ct);
        }
        else
        {
            await execution.Where(e => e.Revision == revision).ExecuteUpdateAsync(set => set.SetProperty(e => e.ConnectionState, "NeedsReview")
                .SetProperty(e => e.NextConnectionCheckUtc, (DateTime?)null).SetProperty(e => e.Revision, e => e.Revision + 1), ct);
        }
        await tx.CommitAsync(ct);
        return true;
    }

    private static async Task KeepReceiptAsync(PortalDb db, MonitoringExecution record, RelayConnectionObservation observation, CancellationToken ct)
    {
        if (observation is not { RelayId: { } relay, NetworkReceipt: { } receipt, ReconnectedUtc: { } time }) return;
        var receipts = db.Set<RelayReconnection>();
        if (await receipts.FindAsync([record.OrganizationId, record.Id, receipt], ct) == null)
            receipts.Add(new() { OrganizationId = record.OrganizationId, ExecutionId = record.Id,
                NetworkReceipt = receipt, RelayId = relay, ReconnectedUtc = time });
    }
}
