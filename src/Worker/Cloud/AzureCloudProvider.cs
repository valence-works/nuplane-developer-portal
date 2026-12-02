
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Azure.Core;
using Nuplane.Portal.Persistence;
using Pulumi;
using Pulumi.Automation;
using AzureProvider = Pulumi.Azure;

namespace Nuplane.Portal.Worker;

internal sealed class AzureCloudProvider(HttpClient http, AzureCloudAuthentication authentication, PulumiRegistryStacks stacks) : ICloudProvider
{
    public string Name => "azure";
    private const string WriterRole = "2a1e307c-b015-4ebd-883e-5b7698a07328";
    private const string ReaderRole = "b93aa761-3e63-49ed-ac28-beffa264f7ac";
    private static readonly TokenRequestContext ArmScope = new(["https://management.azure.com/.default"]);

    public async Task<(string Plan, CloudPreview Summary)> PreviewRegistryAsync(CloudConnection connection, RegistryProvisionInput input, CancellationToken ct)
    {
        if (connection.AzureScope().ContainerApp is { } target)
            await ReadDeploymentTargetAsync(connection, target, authentication.Credential(connection), ct);

        return await stacks.PreviewAsync(connection, input, Program(connection, input), authentication.PulumiEnvironment(connection), ct);
    }

    public async Task<RegistryProvisionResult> ProvisionRegistryAsync(CloudConnection connection, RegistryProvisionInput input,
        Guid operation, string plan, CancellationToken ct)
    {
        if (connection.AzureScope().ContainerApp is { } target)
            await ReadDeploymentTargetAsync(connection, target, authentication.Credential(connection), ct);

        var result = await stacks.ApplyAsync(connection, input, operation, plan, Program(connection, input),
            authentication.PulumiEnvironment(connection), ct);
        if (result.Host != input.RegistryName + ".azurecr.io" ||
            !result.ResourceId.Equals(connection.AzureScope().RegistryId(input.RegistryName), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("The Pulumi outputs do not match the approved registry.");
        return result;
    }

    private static PulumiFn Program(CloudConnection connection, RegistryProvisionInput input) =>
        PulumiFn.Create(() => RegistryProgram(connection.AzureScope(), input));

    private static Dictionary<string, object?> RegistryProgram(AzureCloudScope scope, RegistryProvisionInput input)
    {
        var registry = new AzureProvider.ContainerService.Registry("registry", new()
        {
            Name = input.RegistryName, ResourceGroupName = scope.ResourceGroup, Location = scope.Location,
            Sku = "Basic", AdminEnabled = false, RoleAssignmentMode = "AbacRepositoryPermissions",
            AnonymousPullEnabled = false, AzureadAuthenticationAsArmPolicyEnabled = true,
            Tags = { ["managed-by"] = "nuplane" }
        }, new CustomResourceOptions { Protect = true });
        Grant("publish", scope.PublisherPrincipalId, scope.CliUser && scope.PublisherClientId is null ? "User" : "ServicePrincipal", WriterRole);
        if (scope.Reader is { } reader) Grant("portal-read", reader.PrincipalId, "ServicePrincipal", ReaderRole);
        if (scope.ContainerApp is { } target && target.PullPrincipalId != scope.Reader?.PrincipalId)
            Grant("runtime-pull", target.PullPrincipalId, "ServicePrincipal", ReaderRole);
        return new() { ["registryHost"] = registry.LoginServer, ["registryId"] = registry.Id };

        void Grant(string name, Guid principal, string type, string role)
        {
            _ = new AzureProvider.Authorization.Assignment(name, new()
            {
                Scope = registry.Id, PrincipalId = principal.ToString(), PrincipalType = type,
                RoleDefinitionId = $"{scope.SubscriptionPath}/providers/Microsoft.Authorization/roleDefinitions/{role}",
                ConditionVersion = "2.0",
                Condition = "@Resource[Microsoft.ContainerRegistry/registries/repositories:name] StringLike 'nuplane/*'"
            });
        }
    }

    public async Task<DeploymentResult> DeployAsync(CloudConnection connection, DeploymentInput input, Guid operation, CancellationToken ct)
    {
        var target = connection.AzureScope().ContainerApp ?? throw new CloudOperationException("The Container App connection is unavailable.");
        var credential = authentication.Credential(connection);
        var path = connection.AzureScope().AppId(target);
        var suffix = "np-" + operation.ToString("N")[..16];
        var revision = $"{target.Name}--{suffix}";
        var (snapshot, etag) = await ReadDeploymentTargetAsync(connection, target, credential, ct);
        var properties = snapshot["properties"]!.AsObject();
        var current = properties["latestRevisionName"]?.GetValue<string>();
        var host = input.Image[..input.Image.IndexOf('/')];
        if (current != revision)
        {
            var template = properties["template"]!.DeepClone();
            template["revisionSuffix"] = suffix;
            Container(template, target.Container)["image"] = input.Image;
            var registries = properties["configuration"]!["registries"]?.DeepClone().AsArray() ?? new JsonArray();
            var existing = registries.SingleOrDefault(item => item?["server"]?.GetValue<string>().Equals(host, StringComparison.OrdinalIgnoreCase) == true);
            if (existing is not null && existing["identity"]?.GetValue<string>() != "system")
                throw new CloudOperationException("The app already uses a different identity for this registry. Review its registry connection.");
            if (existing is null) registries.Add(new JsonObject { ["server"] = host, ["identity"] = "system" });
            var patch = new JsonObject
            {
                ["location"] = snapshot["location"]!.GetValue<string>(),
                ["properties"] = new JsonObject
                {
                    ["template"] = template,
                    ["configuration"] = new JsonObject { ["registries"] = registries }
                }
            };
            // Redispatches use the same revision suffix and reattach to that exact revision.
            using var response = await SendAsync(HttpMethod.Patch, path, credential, patch, etag, ct);
            response.EnsureSuccessStatusCode();
        }

        while (true)
        {
            await Task.Delay(TimeSpan.FromSeconds(4), ct);
            using var response = await SendAsync(HttpMethod.Get, path, credential, null, null, ct);
            response.EnsureSuccessStatusCode();
            var live = (await ReadAsync(response, ct))["properties"]!.AsObject();
            if (live["provisioningState"]?.GetValue<string>() is "Failed" or "Canceled")
                throw new CloudOperationException("Azure reported that the Container App rollout failed.");
            if (live["latestRevisionName"]?.GetValue<string>() != revision) continue;
            using var revisionResponse = await SendAsync(HttpMethod.Get, $"{path}/revisions/{revision}", credential, null, null, ct);
            if (revisionResponse.StatusCode == System.Net.HttpStatusCode.NotFound) continue;
            revisionResponse.EnsureSuccessStatusCode();
            var revisionProperties = (await ReadAsync(revisionResponse, ct))["properties"]!.AsObject();
            if (revisionProperties["provisioningState"]?.GetValue<string>() is "ProvisioningFailed" or "Failed" ||
                revisionProperties["runningState"]?.GetValue<string>() is "Failed" or "Degraded")
                throw new CloudOperationException("The new Container App revision did not become healthy. Check its Azure logs.");
            if (live["latestReadyRevisionName"]?.GetValue<string>() != revision ||
                revisionProperties["active"]?.GetValue<bool>() != true || revisionProperties["healthState"]?.GetValue<string>() != "Healthy") continue;
            if (Container(revisionProperties["template"]!, target.Container)["image"]?.GetValue<string>() != input.Image)
                throw new CloudOperationException("The ready Container App revision does not match the approved image digest.");
            return new(revision, input.Image);
        }
    }

    private async Task<(JsonObject Body, EntityTagHeaderValue? Etag)> ReadDeploymentTargetAsync(CloudConnection connection,
        ContainerAppTarget target, TokenCredential credential, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, connection.AzureScope().AppId(target), credential, null, null, ct);
        response.EnsureSuccessStatusCode();
        var body = await ReadAsync(response, ct);
        var properties = body["properties"]!.AsObject();
        if (!Guid.TryParse(body["identity"]?["principalId"]?.GetValue<string>(), out var principal) || principal != target.PullPrincipalId ||
            !Guid.TryParse(body["identity"]?["tenantId"]?.GetValue<string>(), out var tenant) || tenant != connection.AzureScope().TenantId ||
            properties["configuration"]?["activeRevisionsMode"]?.GetValue<string>() != "Single")
            throw new CloudOperationException("The Container App must use single-revision mode and the approved system-assigned identity.");
        _ = Container(properties["template"]!, target.Container);
        return (body, response.Headers.ETag);
    }

    private static JsonObject Container(JsonNode template, string name) => template["containers"]?.AsArray()
        .OfType<JsonObject>().SingleOrDefault(item => item["name"]?.GetValue<string>() == name)
        ?? throw new CloudOperationException("The connected Container App no longer contains the configured container.");

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, TokenCredential credential, JsonObject? patch,
        EntityTagHeaderValue? etag, CancellationToken ct)
    {
        var token = await credential.GetTokenAsync(ArmScope, ct);
        using var request = new HttpRequestMessage(method, $"https://management.azure.com{path}?api-version=2025-01-01");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        if (etag is not null) request.Headers.IfMatch.Add(etag);
        if (patch is not null) request.Content = JsonContent.Create(patch);
        return await http.SendAsync(request, ct);
    }

    private static async Task<JsonObject> ReadAsync(HttpResponseMessage response, CancellationToken ct) =>
        await response.Content.ReadFromJsonAsync<JsonObject>(ct) ?? throw new InvalidDataException("Azure returned no Container App details.");

}
