using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Azure.Core;
using Nuplane.Portal.Persistence;

// Exercise the production ARM reader with the wire shapes returned by the Container App and revision APIs.
var target = new ContainerAppTarget("hosted", "apps", "service", Guid.NewGuid());
var scope = new AzureCloudScope(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "registry-rg", "westeurope", target, false, null, null);
var path = scope.AppId(target);
const string ready = "hosted--release1";
const string image = "workload.azurecr.io/nuplane/api@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
var properties = new JsonObject
{
    ["runningStatus"] = "Running", ["provisioningState"] = "Succeeded", ["latestRevisionName"] = ready, ["latestReadyRevisionName"] = ready,
    ["configuration"] = new JsonObject { ["activeRevisionsMode"] = "Single", ["ingress"] = new JsonObject {
        ["external"] = true, ["transport"] = "auto", ["fqdn"] = "hosted.env.example" } },
    ["template"] = Template("example/can-change:latest")
};
var app = new JsonObject { ["id"] = path, ["properties"] = properties, ["identity"] = new JsonObject {
    ["principalId"] = target.PullPrincipalId.ToString(), ["tenantId"] = scope.TenantId.ToString() } };
var revision = new JsonObject { ["active"] = true, ["healthState"] = "Healthy", ["runningState"] = "Running",
    ["provisioningState"] = "Provisioned", ["trafficWeight"] = 100, ["template"] = Template(image) };
var revisionBody = new JsonObject { ["id"] = path + "/revisions/" + ready, ["properties"] = revision };
var latestRevision = new JsonObject { ["active"] = false, ["runningState"] = "Activating", ["healthState"] = "None",
    ["provisioningState"] = "Provisioning", ["template"] = Template("workload:other") };
var config = properties["configuration"]!.AsObject();
config["secrets"] = new JsonArray(new JsonObject { ["name"] = "a" }, new JsonObject { ["name"] = "b" });
config["registries"] = new JsonArray(new JsonObject { ["server"] = "a.example" }, new JsonObject { ["server"] = "b.example" });
config["identitySettings"] = new JsonArray(new JsonObject { ["identity"] = "first" }, new JsonObject { ["identity"] = "second" });
var calls = new List<string>();
var token = new TestCredential();
var etag = new EntityTagHeaderValue("\"initial\"");
var missing = false;
var forbidden = "";
using var http = new HttpClient(new RoutingHandler(request =>
{
    Check(request.Method == HttpMethod.Get && request.Content is null);
    Check(request.RequestUri!.Host == "management.azure.com" && request.RequestUri.Query == "?api-version=2025-01-01");
    Check(request.Headers.Authorization?.Scheme == "Bearer" && request.Headers.Authorization.Parameter == "fixture-only");
    var resource = request.RequestUri.AbsolutePath;
    calls.Add(resource);
    if (resource == forbidden) return new(HttpStatusCode.Forbidden);
    if (resource == path) return new(HttpStatusCode.OK) { Content = JsonContent.Create(app), Headers = { ETag = etag } };
    if (resource == path + "/revisions/hosted--rolling") return new(HttpStatusCode.OK)
        { Content = JsonContent.Create(new JsonObject { ["id"] = resource, ["properties"] = latestRevision.DeepClone() }) };
    Check(resource == path + "/revisions/" + ready);
    return missing ? new(HttpStatusCode.NotFound) : new(HttpStatusCode.OK) { Content = JsonContent.Create(revisionBody) };
}));
var client = new AzureContainerApp(http);
Task<HostedObservation> Read() => client.ObserveAsync(scope, target, token, CancellationToken.None);
properties["provisioningState"] = "Failed";
Check(await client.ObserveRolloutAsync(scope, target, token, "hosted--replacement", image, default) is null);
bool applicationFailed = false;
try { await client.ObserveRolloutAsync(scope, target, token, ready, image, default); }
catch (HostedTargetException) { applicationFailed = true; }
Check(applicationFailed);
properties["provisioningState"] = "Succeeded";
Check(await client.ObserveRolloutAsync(scope, target, token, ready, image, default) == new DeploymentResult(ready, image));
calls.Clear();
var initial = await Read();
Check(initial is { State: "Serving", Revision: ready, Image: image, Health: "Healthy", Endpoint: "https://hosted.env.example/", Version.Length: 64 });
Check(calls.SequenceEqual([path, path + "/revisions/" + ready]));
forbidden = path + "/revisions/" + ready;
var restricted = await Read();
Check(restricted is { State: "Unavailable", Endpoint: null, Revision: null, Version: null, ResourceVersion.Length: 64 } &&
    restricted.ResourceVersion == initial.ResourceVersion);
forbidden = path;
bool appDenied = false;
try { await Read(); } catch (HttpRequestException e) when (e.StatusCode == HttpStatusCode.Forbidden) { appDenied = true; }
Check(appDenied);
forbidden = "";
Check((await Read()).Version == initial.Version);
Check(initial.ResourceVersion?.Length == 64 && (await Read()).ResourceVersion == initial.ResourceVersion);
foreach (var field in new[] { "secrets", "registries", "identitySettings" })
{
    var values = config[field]!.AsArray();
    config[field] = new JsonArray(values.Reverse().Select(row => row?.DeepClone()).ToArray());
}
etag = new("\"changed-wire-order\"");
Check((await Read()).Version == initial.Version);
var command = properties["template"]!["containers"]![1]!;
command["args"] = new JsonArray("first", "second");
var ordered = (await Read()).Version;
command["args"] = new JsonArray("second", "first");
Check((await Read()).Version != ordered);
command.AsObject().Remove("args");
properties["latestRevisionName"] = "hosted--rolling";
Check(await Read() is { State: "Serving", Revision: ready, Image: image, Version: null });
latestRevision["runningState"] = "Failed";
var oldServing = await Read();
Check(oldServing is { State: "Serving", Revision: ready, Version: not null } && oldServing.Version != initial.Version);
properties["latestReadyRevisionName"] = null;
var failedOnly = await Read();
Check(failedOnly is { State: "NotReady", Revision: "hosted--rolling", Endpoint: null, Version: not null });
latestRevision["template"] = Template("workload:new-failed");
Check((await Read()).Version != failedOnly.Version);
properties["latestReadyRevisionName"] = ready;
properties["latestRevisionName"] = ready;
var ingress = properties["configuration"]!["ingress"]!.AsObject();
ingress["external"] = false;
Check(await Read() is { State: "Serving", Endpoint: null } secure && secure.Version != initial.Version);
ingress["external"] = true;
ingress["transport"] = "Tcp";
Check((await Read()).Endpoint is null);
ingress["transport"] = "http2";
ingress["fqdn"] = "invalid host";
Check((await Read()).Endpoint is null);
ingress["fqdn"] = "hosted.env.example";
etag = new("\"new\"");
Check((await Read()).Version != initial.Version);
revision["healthState"] = "Unhealthy";
var recovery = await Read();
Check(recovery is { State: "NotReady", Revision: ready, Health: "Unhealthy", Endpoint: null, Version: not null });
var intent = new DeploymentInput(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), image, image.Split('@')[1], recovery.Version, recovery.Revision);
async Task CheckWorker()
{
    var snap = await client.TargetAsync(scope, target, token, CancellationToken.None);
    await client.RequireBaselineAsync(scope, target, token, snap, intent, CancellationToken.None);
}
await CheckWorker();
Check(recovery.Version != (await AfterConfigurationChange()).Version);
bool rejected = false;
try { await CheckWorker(); } catch (HostedTargetException) { rejected = true; }
Check(rejected);
revision["healthState"] = "Healthy";
revision["trafficWeight"] = 0;
Check(await Read() is { State: "NotReady", Endpoint: null });
revision["trafficWeight"] = 100;
revision["active"] = false;
Check((await Read()).State == "NotReady");
revision["active"] = true;
missing = true;
Check((await Read()).State == "NotReady");
missing = false;
properties["runningStatus"] = "Stopped";
calls.Clear();
var stopped = await Read();
Check(stopped is { State: "NotReady", Revision: null, Image: null, Endpoint: null, Version: null, ResourceVersion.Length: 64 });
Check(stopped.ResourceVersion != initial.ResourceVersion);
Check(calls.SequenceEqual([path]));
properties["provisioningState"] = "Updating";
Check((await Read()).ResourceVersion is null);
properties["provisioningState"] = "Succeeded";
properties["runningStatus"] = "Running";
properties["configuration"]!["activeRevisionsMode"] = "Multiple";
await Reject(Read);
properties["configuration"]!["activeRevisionsMode"] = "Single";
app["identity"]!["principalId"] = Guid.NewGuid().ToString();
await Reject(Read);
app["identity"]!["principalId"] = target.PullPrincipalId.ToString();
revisionBody["id"] = path + "/revisions/other";
await Reject(Read);
revisionBody["id"] = path + "/revisions/" + ready;
revision["template"] = new JsonObject { ["containers"] = new JsonArray() };
await Reject(Read);
Console.WriteLine("Hosted Berth ARM GET checks passed: approved identity and revision, ready vs rolling, traffic, stopped/unhealthy, private/TCP ingress and changing target version.");

async Task<HostedObservation> AfterConfigurationChange()
{
    config["secrets"]![0]!["keyVaultUrl"] = "https://example.vault.azure.net/secrets/replacement";
    return await Read();
}

static JsonObject Template(string selected) => new() { ["containers"] = new JsonArray(
    new JsonObject { ["name"] = "sidecar", ["image"] = "sidecar:other" }, new JsonObject { ["name"] = "service", ["image"] = selected }) };
static void Check(bool success, [System.Runtime.CompilerServices.CallerLineNumber] int line = 0)
{ if (!success) throw new Exception($"Hosted Berth contract check failed on line {line}."); }
static async Task Reject(Func<Task<HostedObservation>> action)
{
    try { await action(); } catch (HostedTargetException) { return; }
    throw new Exception("Expected an unavailable target.");
}
sealed class RoutingHandler(Func<HttpRequestMessage, HttpResponseMessage> route) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => Task.FromResult(route(request));
}
sealed class TestCredential : TokenCredential
{
    public override AccessToken GetToken(TokenRequestContext request, CancellationToken ct) =>
        request.Scopes.SequenceEqual(["https://management.azure.com/.default"])
            ? new("fixture-only", DateTimeOffset.UtcNow.AddMinutes(2)) : throw new InvalidOperationException("Unexpected token scope.");
    public override ValueTask<AccessToken> GetTokenAsync(TokenRequestContext request, CancellationToken ct) => ValueTask.FromResult(GetToken(request, ct));
}
