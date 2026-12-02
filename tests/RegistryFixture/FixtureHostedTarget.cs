using System.Net.Http.Headers;
using System.Net.Http.Json;
using Nuplane.Portal.Persistence;
using Nuplane.Portal.Worker;

internal sealed class FixtureHostedTarget(HttpClient http, IConfiguration config, IHttpContextAccessor? context = null) : IHostedBerthObserver
{
    public string Provider => "azure";

    public async Task<HostedObservation> ObserveAsync(CloudConnection connection, CancellationToken ct)
    {
        using var request = Request(HttpMethod.Get, connection, "observation");
        const string hold = "X-Packboat-Fixture-Hold";
        if (context?.HttpContext?.Request.Headers[hold].ToString() == "1") request.Headers.Add(hold, "1");
        using var result = await http.SendAsync(request, ct);
        result.EnsureSuccessStatusCode();
        return await result.Content.ReadFromJsonAsync<HostedObservation>(ct) ?? throw new InvalidDataException("Missing fixture observation.");
    }

    public async Task<DeploymentResult> DeployAsync(CloudConnection connection, DeploymentInput input, Guid operation, CancellationToken ct)
    {
        using var request = Request(HttpMethod.Post, connection, "deployments");
        request.Content = JsonContent.Create(new { input, operation });
        using var result = await http.SendAsync(request, ct);
        if (!result.IsSuccessStatusCode) throw new CloudOperationException("The controlled hosted target rejected the deployment.");
        return await result.Content.ReadFromJsonAsync<DeploymentResult>(ct) ?? throw new InvalidDataException("Missing fixture deployment result.");
    }

    private HttpRequestMessage Request(HttpMethod method, CloudConnection connection, string path)
    {
        var url = new Uri(config["Fixture:HostedEndpoint"] ?? throw new InvalidOperationException("No controlled hosted target."));
        if (!url.IsLoopback || url.Scheme != "http" || connection.Id.ToString() != config["Fixture:ConnectionId"])
            throw new InvalidOperationException("Use the configured loopback fixture connection.");
        var request = new HttpRequestMessage(method, new Uri(url, path));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config["Fixture:HostedToken"]);
        return request;
    }
}
