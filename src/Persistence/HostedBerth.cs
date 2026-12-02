using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Azure.Core;

namespace Nuplane.Portal.Persistence;

public interface IHostedBerthObserver
{
    string Provider { get; }
    Task<HostedObservation> ObserveAsync(CloudConnection connection, CancellationToken ct);
}

// Version stays inside the protected review and worker journal. It does not expose ARM configuration.
public sealed record HostedObservation(string State, string? Revision, string? Image, string? Health, string? Endpoint, string? Version, string? Detail = null);
public sealed class HostedTargetException(string message) : Exception(message);

public sealed class AzureHostedBerthObserver(HttpClient http, AzureCloudAuthentication authentication) : IHostedBerthObserver
{
    public string Provider => "azure";
    public async Task<HostedObservation> ObserveAsync(CloudConnection connection, CancellationToken ct)
    {
        var scope = connection.AzureScope();
        var target = scope.ContainerApp ?? throw new HostedTargetException("The Container App is not configured.");
        return await new AzureContainerApp(http).ObserveAsync(scope, target, authentication.ObservationCredential(connection), ct);
    }
}

public sealed record AzureAppSnapshot(JsonObject Body, EntityTagHeaderValue? Etag)
{
    public JsonObject Properties => Body["properties"]!.AsObject();
    public string? ReadyRevision => (string?)Properties["latestReadyRevisionName"];
    public string Version()
    {
        var reviewed = new JsonArray(Etag?.ToString(), (string?)Properties["latestRevisionName"], ReadyRevision, (string?)Properties["runningStatus"],
            Canonical(Properties["configuration"]), Canonical(Properties["template"]));
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(reviewed.ToJsonString())));
    }
    private static JsonNode? Canonical(JsonNode? node) => node switch
    {
        JsonObject obj => new JsonObject(obj.OrderBy(field => field.Key, StringComparer.Ordinal)
            .Select(field => KeyValuePair.Create(field.Key, Canonical(field.Value)))),
        JsonArray array => new JsonArray(array.Select(Canonical).ToArray()),
        _ => node?.DeepClone()
    };
}

public sealed class AzureContainerApp(HttpClient http)
{
    private static readonly TokenRequestContext Arm = new(["https://management.azure.com/.default"]);

    public async Task<AzureAppSnapshot> TargetAsync(AzureCloudScope scope, ContainerAppTarget target, TokenCredential credential, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, scope.AppId(target), credential, null, null, ct);
        response.EnsureSuccessStatusCode();
        var body = await ReadAsync(response, ct);
        var properties = body["properties"]!.AsObject();
        if (!Guid.TryParse((string?)body["identity"]?["principalId"], out var principal) || principal != target.PullPrincipalId ||
            !Guid.TryParse((string?)body["identity"]?["tenantId"], out var tenant) || tenant != scope.TenantId ||
            !string.Equals((string?)properties["configuration"]?["activeRevisionsMode"], "Single", StringComparison.OrdinalIgnoreCase))
            throw new HostedTargetException("The Container App must use single-revision mode and its approved system-assigned identity.");
        _ = Container(properties["template"]!, target.Container);
        return new(body, response.Headers.ETag);
    }

    public async Task<JsonObject?> RevisionAsync(string path, string name, TokenCredential credential, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, path + "/revisions/" + Uri.EscapeDataString(name), credential, null, null, ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        return (await ReadAsync(response, ct))["properties"]!.AsObject();
    }

    public async Task<HostedObservation> ObserveAsync(AzureCloudScope scope, ContainerAppTarget target, TokenCredential credential, CancellationToken ct)
    {
        var snapshot = await TargetAsync(scope, target, credential, ct);
        var current = snapshot.Properties;
        var ready = snapshot.ReadyRevision;
        if (string.IsNullOrEmpty(ready) || (string?)current["runningStatus"] is "Stopped" or "Stopping")
            return new("NotReady", null, null, null, null, null, "Azure reports no serving revision.");
        var revision = await RevisionAsync(scope.AppId(target), ready, credential, ct);
        if (revision is null) return new("NotReady", null, null, null, null, null, "Azure has not confirmed the ready revision.");
        var health = (string?)revision["healthState"];
        var image = (string?)Container(revision["template"]!, target.Container)["image"];
        var ingress = current["configuration"]?["ingress"];
        if ((bool?)revision["active"] != true || health != "Healthy" || string.IsNullOrWhiteSpace(image) ||
            (string?)revision["runningState"] is "Failed" or "Stopped" or "Degraded" ||
            ingress is not null && revision["trafficWeight"] is { } traffic && (int)traffic != 100)
            return new("NotReady", null, null, health, null, null, "Azure has not confirmed an active, healthy serving revision.");

        var host = (string?)ingress?["fqdn"];
        var endpoint = (bool?)ingress?["external"] == true && (string?)ingress?["transport"] != "tcp" &&
            Uri.CheckHostName(host) == UriHostNameType.Dns && host!.Contains('.') ? "https://" + host + "/" : null;
        var stable = (string?)current["latestRevisionName"] == ready &&
            (string?)current["provisioningState"] is not ("InProgress" or "Updating" or "Deleting");
        return new("Serving", ready, image, health, endpoint, stable ? snapshot.Version() : null,
            stable ? null : "The previous ready revision is serving while Azure changes the app.");
    }

    public static JsonObject Container(JsonNode template, string name) => template["containers"]?.AsArray().OfType<JsonObject>()
        .SingleOrDefault(item => (string?)item["name"] == name) ?? throw new HostedTargetException("The configured container is missing from this Container App.");

    public async Task PatchAsync(string path, TokenCredential credential, JsonObject patch, EntityTagHeaderValue? etag, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Patch, path, credential, patch, etag, ct);
        if (response.StatusCode == HttpStatusCode.PreconditionFailed)
            throw new HostedTargetException("The Container App changed after review. Review the current revision again.");
        response.EnsureSuccessStatusCode();
    }

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, TokenCredential credential, JsonObject? patch,
        EntityTagHeaderValue? etag, CancellationToken ct)
    {
        var token = await credential.GetTokenAsync(Arm, ct);
        using var request = new HttpRequestMessage(method, $"https://management.azure.com{path}?api-version=2025-01-01");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        if (etag is not null) request.Headers.IfMatch.Add(etag);
        if (patch is not null) request.Content = JsonContent.Create(patch);
        return await http.SendAsync(request, ct);
    }

    private static async Task<JsonObject> ReadAsync(HttpResponseMessage response, CancellationToken ct) =>
        await response.Content.ReadFromJsonAsync<JsonObject>(ct) ?? throw new InvalidDataException("Azure returned no Container App details.");
}
