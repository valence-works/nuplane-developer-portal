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
        var record = await db.MonitoringExecutions.SingleAsync(e => e.OrganizationId == next.OrganizationId && e.Id == next.Id, ct);
        var plan = PortalJson.Decode<MonitoringPlan>(record.Plan);
        var approvers = MonitoringContract.Approvers(db, plan, record.RequestedBy);
        var state = "NeedsReview";
        if (plan.Version == 2 && plan.ReconnectionPolicy == MonitoringContract.SameInstanceReconnect &&
            MonitoringContract.Fingerprint(plan) == record.Fingerprint && await approvers.AnyAsync(ct))
        {
            var runner = scope.ServiceProvider.GetRequiredService<MonitoringRunnerClient>();
            try
            {
                var observation = await runner.ConnectionAsync(plan, false, ct);
                await KeepReceiptAsync(db, record, observation, ct);
                state = observation.State;
                if (state == "ReconnectRequired")
                {
                    if (await approvers.AnyAsync(ct))
                    {
                        record.NextConnectionCheckUtc = DateTime.UtcNow.AddMinutes(2);
                        record.Revision++;
                        await db.SaveChangesAsync(ct);
                        observation = await runner.ConnectionAsync(plan, true, ct);
                        await KeepReceiptAsync(db, record, observation, ct);
                        state = observation.State;
                    }
                    else state = "NeedsReview";
                }
            }
            catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or InvalidDataException or System.Text.Json.JsonException)
            {
                state = "Unknown";
            }
        }
        record.ConnectionState = state;
        record.NextConnectionCheckUtc = state == "NeedsReview" ? null : DateTime.UtcNow.AddSeconds(12);
        record.Revision++;
        await db.SaveChangesAsync(ct);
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
