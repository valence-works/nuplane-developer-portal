using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

public sealed class RunnerReconciliation(IServiceScopeFactory scopes, ILogger<RunnerReconciliation> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await ReconcileAsync(stoppingToken); }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(exception, "Could not reconcile submitted operations. Retrying.");
            }
        }
    }

    private async Task ReconcileAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PortalDb>();
        var runner = scope.ServiceProvider.GetRequiredService<RunnerClient>();
        var jobs = await db.Operations.AsNoTracking().Where(x => x.Status == OperationStatus.Submitted)
            .OrderBy(x => x.CreatedUtc).Take(100).ToListAsync(ct);

        foreach (var job in jobs)
        {
            RunnerReply reply;
            try { reply = await runner.GetAsync(job, ct); }
            catch (HttpRequestException exception)
            {
                logger.LogWarning(exception, "Runner unavailable for operation {OperationId}.", job.Id);
                continue;
            }
            if (reply.ExecutionId != job.ExternalExecutionId || reply.State is not ("Succeeded" or "Failed")) continue;

            var status = reply.State == "Succeeded" && reply.Result is not null
                ? OperationStatus.Succeeded : OperationStatus.Failed;
            var result = reply.Result is null ? null : PortalJson.Encode(reply.Result);
            await db.Operations.Where(x => x.OrganizationId == job.OrganizationId && x.ProjectId == job.ProjectId &&
                    x.Id == job.Id && x.Status == OperationStatus.Submitted)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(x => x.Status, status)
                    .SetProperty(x => x.ResultJson, result)
                    .SetProperty(x => x.Error, reply.Error), ct);
        }
    }
}
