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
        var runner = scope.ServiceProvider.GetRequiredService<IRunnerClient>();
        var jobs = await db.Operations.AsNoTracking()
            .Where(x => x.Status == OperationStatus.Submitted || x.Status == OperationStatus.Running)
            .OrderBy(x => x.CreatedUtc).ToListAsync(ct);

        foreach (var job in jobs)
        {
            RunnerReply reply;
            try { reply = await runner.GetAsync(job, ct); }
            catch (Exception exception) when (exception is HttpRequestException or Azure.RequestFailedException ||
                (exception is OperationCanceledException && !ct.IsCancellationRequested))
            {
                logger.LogWarning(exception, "Runner unavailable for operation {OperationId}.", job.Id);
                continue;
            }
            if (reply.ExecutionId != job.ExternalExecutionId) continue;
            var current = db.Operations.Where(x => x.OrganizationId == job.OrganizationId && x.ProjectId == job.ProjectId &&
                x.Id == job.Id && x.ExternalExecutionId == reply.ExecutionId &&
                (x.Status == OperationStatus.Submitted || x.Status == OperationStatus.Running));
            if (reply.State == "Running")
            {
                if (job.Status == OperationStatus.Running && job.Stage == reply.Stage) continue;
                await current.ExecuteUpdateAsync(set => set
                    .SetProperty(x => x.Status, OperationStatus.Running)
                    .SetProperty(x => x.Stage, x => reply.Stage != null && (x.Stage == null || x.Stage < reply.Stage)
                        ? reply.Stage : x.Stage), ct);
                continue;
            }
            if (reply.State is not ("Succeeded" or "Failed")) continue;

            var status = reply.State == "Succeeded" && reply.Result is not null
                ? OperationStatus.Succeeded : OperationStatus.Failed;
            var result = reply.Result is null ? null : PortalJson.Encode(reply.Result);
            var completed = DateTime.UtcNow;
            await current.ExecuteUpdateAsync(set => set
                .SetProperty(x => x.Status, status)
                .SetProperty(x => x.Stage, x => reply.Stage ?? x.Stage)
                .SetProperty(x => x.CompletedUtc, completed)
                .SetProperty(x => x.ResultJson, result)
                .SetProperty(x => x.Error, reply.Error), ct);
        }
    }
}
