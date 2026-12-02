using System.Collections.Immutable;
using Nuplane.Portal.Persistence;
using Pulumi.Automation;

namespace Nuplane.Portal.Worker;

internal sealed class PulumiRegistryStacks(IConfiguration configuration)
{
    public async Task<(string Plan, CloudPreview Summary)> PreviewAsync(CloudConnection connection, RegistryProvisionInput input,
        PulumiFn program, Dictionary<string, string?> providerEnvironment, CancellationToken ct)
    {
        var directory = Directory.CreateTempSubdirectory("nuplane-infra-");
        try
        {
            using var stack = await StackAsync(connection, input, program, providerEnvironment, directory.FullName, ct);
            var planPath = Path.Combine(directory.FullName, "preview.json");
            var preview = await stack.PreviewAsync(new PreviewOptions { Plan = planPath, Refresh = true }, ct);
            if (preview.ChangeSummary.Keys.Any(change => change is not (OperationType.Create or OperationType.Same or OperationType.Read)))
                throw new CloudOperationException("The preview would change existing infrastructure. Review the registry stack with your administrator.");
            var settings = await stack.Workspace.GetStackSettingsAsync(stack.Name, ct);
            var approval = new PulumiApproval(await File.ReadAllTextAsync(planPath, ct), settings);
            return (PortalJson.Encode(approval), new(preview.ChangeSummary.ToDictionary(change => change.Key.ToString(), change => change.Value)));
        }
        finally { directory.Delete(recursive: true); }
    }

    public async Task<RegistryProvisionResult> ApplyAsync(CloudConnection connection, RegistryProvisionInput input, Guid operation,
        string plan, PulumiFn program, Dictionary<string, string?> providerEnvironment, CancellationToken ct)
    {
        var directory = Directory.CreateTempSubdirectory("nuplane-infra-");
        try
        {
            using var stack = await StackAsync(connection, input, program, providerEnvironment, directory.FullName, ct);
            var message = $"Nuplane registry request {operation:N}";
            var last = (await stack.GetHistoryAsync(new HistoryOptions { PageSize = 1, ShowSecrets = false }, ct)).FirstOrDefault();
            // Reconcile a worker restart after Pulumi committed the same operation.
            IImmutableDictionary<string, OutputValue> outputs;
            if (last is { Result: UpdateState.Succeeded } && last.Message == message)
                outputs = await stack.GetOutputsAsync(ct);
            else
            {
                var approval = PortalJson.Decode<PulumiApproval>(plan);
                if (approval.Settings is not null) await stack.Workspace.SaveStackSettingsAsync(stack.Name, approval.Settings, ct);
                var planPath = Path.Combine(directory.FullName, "approved.json");
                await File.WriteAllTextAsync(planPath, approval.Plan, ct);
                outputs = (await stack.UpAsync(new UpOptions { Plan = planPath, Message = message, ShowSecrets = false }, ct)).Outputs;
            }
            if (outputs["registryHost"] is not { IsSecret: false, Value: string host } ||
                outputs["registryId"] is not { IsSecret: false, Value: string id })
                throw new InvalidDataException("The Pulumi stack did not produce registry details.");
            return new(host, id);
        }
        finally { directory.Delete(recursive: true); }
    }

    private sealed record PulumiApproval(string Plan, StackSettings? Settings);

    private async Task<WorkspaceStack> StackAsync(CloudConnection connection, RegistryProvisionInput input, PulumiFn program,
        Dictionary<string, string?> providerEnvironment, string workDir, CancellationToken ct)
    {
        const string project = "nuplane-registries";
        var backend = configuration["Cloud:PulumiBackend"] ?? throw new InvalidOperationException("Configure a Pulumi state backend.");
        var name = $"{connection.Provider}-{connection.Id:N}-{input.RegistryName}";
        if (configuration["Cloud:PulumiOrganization"] is { Length: > 0 } organization)
            name = $"{organization}/{project}/{name}";
        var options = new InlineProgramArgs(project, name, program)
        {
            WorkDir = workDir,
            ProjectSettings = new ProjectSettings(project, ProjectRuntimeName.Dotnet) { Backend = new ProjectBackend { Url = backend } },
            EnvironmentVariables = providerEnvironment,
            SecretsProvider = configuration["Cloud:PulumiSecretsProvider"],
            PulumiHome = configuration["Cloud:PulumiHome"]
        };
        if (configuration["Cloud:PulumiPassphrase"] is { Length: > 0 } passphrase)
            options.EnvironmentVariables["PULUMI_CONFIG_PASSPHRASE"] = passphrase;
        if (configuration["Cloud:PulumiAccessToken"] is { Length: > 0 } token)
            options.EnvironmentVariables["PULUMI_ACCESS_TOKEN"] = token;
        return await LocalWorkspace.CreateOrSelectStackAsync(options, ct);
    }
}
