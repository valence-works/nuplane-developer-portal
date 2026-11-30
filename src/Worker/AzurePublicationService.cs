using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

internal sealed class AzurePublicationService(IServiceScopeFactory scopes, ILogger<AzurePublicationService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await PublishNextAsync(stoppingToken); }
            catch (Exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Could not reconcile the Azure publication queue. Retrying.");
            }
        }
    }

    private async Task PublishNextAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PortalDb>();
        var operation = await db.Operations.AsNoTracking().Where(op => op.Kind == OperationKind.Publish &&
                (op.Status == OperationStatus.Submitted || op.Status == OperationStatus.Running))
            .OrderBy(op => op.CreatedUtc).FirstOrDefaultAsync(ct);
        if (operation is null) return;
        var input = PortalJson.Decode<OperationInput>(operation.InputJson);
        if (input.OperationId != operation.Id || input.OrganizationId != operation.OrganizationId || input.ProjectId != operation.ProjectId)
            throw new InvalidDataException("Unexpected publication scope.");

        var publisher = scope.ServiceProvider.GetRequiredService<AzurePublisher>();
        try { await publisher.PublishAsync(input, ct); }
        catch (Exception error) when (!ct.IsCancellationRequested &&
            error is not Azure.RequestFailedException { Status: 408 or 429 or >= 500 } &&
            error is not HttpRequestException { StatusCode: System.Net.HttpStatusCode.TooManyRequests or >= System.Net.HttpStatusCode.InternalServerError })
        {
            logger.LogWarning("Azure publication {OperationId} failed ({ErrorType}).", operation.Id, error.GetType().Name);
            var storage = scope.ServiceProvider.GetRequiredService<AzureArtifactStore>();
            var result = storage.Job(operation.OrganizationId, operation.ProjectId, operation.Id, "result.json");
            try
            {
                await result.UploadAsync(BinaryData.FromObjectAsJson(new RunnerReply(operation.Id.ToString("N"), "Failed",
                    Error: "Could not publish the verified archive to the configured ACR repository.", Stage: ExecutionStage.PublishingImage),
                    PortalJson.Options), overwrite: false, cancellationToken: ct);
            }
            catch (Azure.RequestFailedException conflict) when (conflict.Status is 409 or 412) { }
        }
    }
}
