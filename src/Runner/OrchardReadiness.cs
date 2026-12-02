using System.Net;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

internal static class OrchardReadiness
{
    private static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false, UseProxy = false })
        { Timeout = TimeSpan.FromSeconds(1), MaxResponseContentBufferSize = 128 };

    public static async Task<string> ObserveAsync(int? port, CancellationToken ct)
    {
        if (port is null) return "Unknown";
        try
        {
            using var response = await Client.GetAsync($"http://127.0.0.1:{port}{OrchardTemplate.ReadinessPath}", ct);
            if (response.Content.Headers.ContentType?.MediaType != "text/plain") return "Unknown";
            var status = (await response.Content.ReadAsStringAsync(ct)).Trim();
            return (response.StatusCode, status) switch
            {
                (HttpStatusCode.OK, "Healthy") => "Healthy",
                (HttpStatusCode.ServiceUnavailable, "Unhealthy") or (HttpStatusCode.OK, "Degraded") => status,
                _ => "Unknown"
            };
        }
        catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
        { return "Unknown"; }
    }
}
