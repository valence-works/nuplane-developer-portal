using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Azure.Core;

namespace Nuplane.Portal;

internal sealed class ConfiguredFeed(HttpClient client, IConfiguration configuration, IHostEnvironment environment, IServiceProvider services)
{
    private readonly string? indexUrl = configuration["Feed:ServiceIndex"];
    private readonly string? token = configuration["Feed:ReadToken"];

    public string? IndexUrl => indexUrl;

    public async Task<bool> CopyPackageAsync(string id, string version, Stream output, CancellationToken ct)
    {
        var index = CheckedUri(indexUrl!, "feed service index");
        using var response = await SendAsync(index, index, ct);
        using var metadata = new MemoryStream();
        await CopyAsync(response, metadata, 2 * 1024 * 1024, ct);
        metadata.Position = 0;
        using var document = await JsonDocument.ParseAsync(metadata, cancellationToken: ct);
        var entry = document.RootElement.GetProperty("resources").EnumerateArray().FirstOrDefault(resource =>
            resource.GetProperty("@type").GetString() == "PackageBaseAddress/3.0.0");
        if (entry.ValueKind == JsonValueKind.Undefined) throw new InvalidDataException("The feed has no package content endpoint.");
        var baseAddress = CheckedUri(entry.GetProperty("@id").GetString()!, "package content endpoint");
        // These hosts are provisioned by an operator. Never send credentials to a host discovered from feed metadata.
        var download = new Uri(new Uri(baseAddress.AbsoluteUri.TrimEnd('/') + "/"), $"{id}/{version}/{id}.{version}.nupkg");
        using var package = await SendAsync(download, index, ct, allowNotFound: true);
        if (package.StatusCode == HttpStatusCode.NotFound) return false;
        await CopyAsync(package, output, BuildEndpoints.UploadLimit, ct);
        return true;
    }

    private async Task<HttpResponseMessage> SendAsync(Uri address, Uri index, CancellationToken ct, bool allowNotFound = false)
    {
        var sameOrigin = address.IdnHost == index.IdnHost && address.Port == index.Port;
        if (!sameOrigin && !(configuration.GetSection("Feed:AllowedContentHosts").Get<string[]>() ?? [])
                .Contains(address.IdnHost, StringComparer.OrdinalIgnoreCase))
            throw new InvalidDataException("The feed returned a package content host that has not been approved.");

        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        if (sameOrigin && configuration.GetValue<bool>("Feed:UseBlobIdentity"))
        {
            if (!address.IdnHost.EndsWith(".blob.core.windows.net", StringComparison.Ordinal) || address.Port != 443)
                throw new InvalidDataException("Blob credentials are restricted to Azure Blob endpoints.");
            var credential = services.GetRequiredService<TokenCredential>();
            var access = await credential.GetTokenAsync(new TokenRequestContext(["https://storage.azure.com/.default"]), ct);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access.Token);
            request.Headers.Add("x-ms-version", "2023-11-03");
        }
        else if (sameOrigin && !string.IsNullOrEmpty(token))
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes("nuplane:" + token)));
        var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (response.IsSuccessStatusCode || (allowNotFound && response.StatusCode == HttpStatusCode.NotFound)) return response;
        response.Dispose();
        throw new InvalidDataException("The configured feed did not accept the package request.");
    }

    private Uri CheckedUri(string value, string name)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
            uri.UserInfo.Length > 0 || uri.Query.Length > 0 || uri.Fragment.Length > 0 ||
            !(uri.Scheme == Uri.UriSchemeHttps && !uri.IsLoopback || environment.IsDevelopment() && uri.IsLoopback && uri.Scheme is "http" or "https" &&
                configuration.GetValue<bool>("Feed:AllowLoopback")))
            throw new InvalidDataException($"Configure an HTTPS {name} without embedded credentials.");
        return uri;
    }

    private static async Task CopyAsync(HttpResponseMessage response, Stream output, int limit, CancellationToken ct)
    {
        if (response.Content.Headers.ContentLength > limit) throw new InvalidDataException("The feed response is too large.");
        await using var source = await response.Content.ReadAsStreamAsync(ct);
        var remaining = limit;
        var buffer = new byte[65536];
        int size;
        while ((size = await source.ReadAsync(buffer, ct)) > 0)
        {
            remaining -= size;
            if (remaining < 0) throw new InvalidDataException("The feed response is too large.");
            await output.WriteAsync(buffer.AsMemory(0, size), ct);
        }
    }
}
