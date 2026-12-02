using Nuplane.Portal.Persistence;
using Nuplane.Portal.Worker;

// This test executable links the real job worker but contains no Pulumi or Azure provisioning implementation.
internal sealed class FixtureRegistryProvider(IConfiguration configuration, FixtureHostedTarget hosted) : ICloudProvider
{
    private readonly string calls = configuration["Fixture:Calls"] ?? throw new InvalidOperationException("Set the fixture call journal.");
    public string Name => "azure";

    public async Task<(string Plan, CloudPreview Summary)> PreviewRegistryAsync(CloudConnection connection, RegistryProvisionInput input, CancellationToken ct)
    {
        await RecordAsync("preview", input.RegistryName, ct);
        if (input.RegistryName == "pbpreviewfailure") throw new CloudOperationException("Fixture rejected the registry preview.");
        return (Plan(connection, input), new(new Dictionary<string, int> { ["Create"] = 2 }));
    }

    public async Task<RegistryProvisionResult> ProvisionRegistryAsync(CloudConnection connection, RegistryProvisionInput input,
        Guid operation, string plan, CancellationToken ct)
    {
        await RecordAsync("apply", input.RegistryName, ct);
        if (plan != Plan(connection, input)) throw new CloudOperationException("The saved fixture plan does not match the reviewed registry.");
        if (input.RegistryName == "pbapplyfailure") throw new CloudOperationException("Fixture rejected registry creation.");
        var target = connection.Scope.RegistryTarget(input.RegistryName) ?? throw new InvalidOperationException("Invalid fixture target.");
        var host = input.RegistryName == "pbhostedregistry" ? configuration["Workspace:DevelopmentRegistry"] : target.Host;
        return new(host ?? throw new InvalidOperationException("Set the fixture development registry."), target.Id);
    }

    public Task<DeploymentResult> DeployAsync(CloudConnection connection, DeploymentInput input, Guid operation, CancellationToken ct) =>
        hosted.DeployAsync(connection, input, operation, ct);

    private static string Plan(CloudConnection connection, RegistryProvisionInput input) => PortalJson.Encode(new { connection.Id, connection.ScopeHash, input });
    private Task RecordAsync(string action, string registry, CancellationToken ct) =>
        File.AppendAllTextAsync(calls, $"{action} {registry}\n", ct);
}
