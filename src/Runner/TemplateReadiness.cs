using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

internal static class TemplateReadiness
{
    private static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false, UseProxy = false })
        { Timeout = TimeSpan.FromSeconds(1), MaxResponseContentBufferSize = 128 };

    public static async Task<string> ObserveAsync(TemplateProbe? probe, int? port, CancellationToken ct)
    {
        if (probe is null || port is null) return "Unknown";
        try
        {
            using var response = await Client.GetAsync($"http://127.0.0.1:{port}{probe.Path}", ct);
            if (response.Content.Headers.ContentType?.MediaType != probe.MediaType) return "Unknown";
            var status = (await response.Content.ReadAsStringAsync(ct)).Trim();
            return probe.Responses.FirstOrDefault(r => r.Status == (int)response.StatusCode && r.Body == status)?.State ?? "Unknown";
        }
        catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
        { return "Unknown"; }
    }
}
