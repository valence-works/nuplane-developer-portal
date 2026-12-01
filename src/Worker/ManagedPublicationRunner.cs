using System.Text.Json;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

// Development runners share a filesystem with the worker. Registry credentials stay in the worker.
internal sealed class ManagedPublicationRunner(RunnerClient local, ArtifactStore artifacts) : IRunnerClient
{
    internal static bool IsManaged(OperationInput input) => input.Kind == OperationKind.Publish && input.Destination?.Managed == true;

    public Task<RunnerReply> CreateOrGetAsync(OperationInput input, CancellationToken ct) => IsManaged(input)
        ? Task.FromResult(new RunnerReply(input.OperationId.ToString("N"), "Running", Stage: ExecutionStage.PublishingImage))
        : local.CreateOrGetAsync(input, ct);

    public async Task<RunnerReply> GetAsync(Operation operation, CancellationToken ct)
    {
        if (operation.Kind != OperationKind.Publish || !IsManaged(PortalJson.Decode<OperationInput>(operation.InputJson)))
            return await local.GetAsync(operation, ct);
        await using var result = await artifacts.OpenAsync(operation.OrganizationId, operation.ProjectId, operation.Id, "result.json", ct);
        return result is null ? new RunnerReply(operation.Id.ToString("N"), "Running", Stage: ExecutionStage.PublishingImage)
            : await JsonSerializer.DeserializeAsync<RunnerReply>(result, PortalJson.Options, ct)
                ?? throw new InvalidDataException("The publication returned no result.");
    }
}
