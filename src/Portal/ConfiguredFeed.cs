using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Azure.Core;
using NuGet.Versioning;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal sealed class ConfiguredFeed(HttpClient client, IConfiguration configuration, IHostEnvironment environment,
    IServiceProvider services, IHttpClientFactory clients, WorkspaceCredentials credentials)
{
    private readonly string? indexUrl = configuration["Feed:ServiceIndex"];
    private readonly string? token = configuration["Feed:ReadToken"];
    private readonly HttpClient workspaceClient = clients.CreateClient(WorkspaceNetwork.Client);

    public string? IndexUrl => indexUrl;

    public async Task<bool> CopyPackageAsync(string id, string version, WorkspaceResource? resource, Stream output, int sizeLimit, CancellationToken ct)
    {
        var origin = ReadSource(resource);
        var baseAddress = await GetContentAddressAsync(origin, ct);
        var download = new Uri(baseAddress, $"{id}/{version}/{id}.{version}.nupkg");
        using var package = await SendAsync(download, origin, ct, allowNotFound: true);
        if (package.StatusCode == HttpStatusCode.NotFound) return false;
        await CopyAsync(package, output, sizeLimit, ct);
        return true;
    }

    public async Task<string[]?> ReadVersionsAsync(string id, WorkspaceResource? resource, CancellationToken ct)
    {
        var origin = ReadSource(resource);
        var content = await GetContentAddressAsync(origin, ct);
        using var response = await SendAsync(new Uri(content, $"{id}/index.json"), origin, ct, allowNotFound: true);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        using var buffer = new MemoryStream();
        await CopyAsync(response, buffer, 2 * 1024 * 1024, ct);
        buffer.Position = 0;
        using var document = await JsonDocument.ParseAsync(buffer, cancellationToken: ct);
        return document.RootElement.GetProperty("versions").EnumerateArray().Select(entry => entry.GetString())
            .Where(value => value is { Length: > 0 and <= 100 }).Select(value => value!).ToArray();
    }

    public async Task VerifyAsync(string address, WorkspaceCredentials.Credential? credential, CancellationToken ct) =>
        _ = await GetContentAddressAsync(CreateSource(address, true, credential), ct);

    internal sealed record SearchHit(string Id, string? Version, string? Description, string? Title, bool? UpdateAvailable);

    public async Task<SearchHit[]> SearchAsync(string query, bool prerelease, WorkspaceResource? resource, CancellationToken ct, NuGetVersion? selected = null)
    {
        var source = ReadSource(resource);
        var endpoint = await ServiceAsync(source, "SearchQueryService", ct);
        if (endpoint is null)
            throw new NotSupportedException("This feed supports lookup by exact package ID only.");
        var uri = new UriBuilder(endpoint) { Query = $"q={Uri.EscapeDataString(query)}&prerelease={prerelease.ToString().ToLowerInvariant()}&semVerLevel=2.0.0&take=25" }.Uri;
        // A public search service can be delegated to another host. Keep credentials at their registered origin.
        using var response = source.IsWorkspace && uri.GetLeftPart(UriPartial.Authority) != source.Index.GetLeftPart(UriPartial.Authority)
            ? await workspaceClient.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct)
            : await SendAsync(uri, source, ct);
        response.EnsureSuccessStatusCode();
        using var document = await ReadJsonAsync(response, ct);
        return document.RootElement.GetProperty("data").EnumerateArray().Take(25)
            .Where(item => Text(item, "id") is { Length: > 0 and <= 100 })
            .Select(item =>
            {
                var versions = item.TryGetProperty("versions", out var history) && history.ValueKind == JsonValueKind.Array
                    ? history.EnumerateArray().Select(entry => Text(entry, "version")) : Enumerable.Empty<string?>();
                var latest = EligibleVersions(versions.Prepend(Text(item, "version")), prerelease).FirstOrDefault();
                var description = Text(item, "description");
                return new SearchHit(Text(item, "id")!, latest?.ToNormalizedString(),
                    description is { Length: > 320 } ? description[..320] : description, Text(item, "title"),
                    latest is null || selected is null ? null : VersionComparer.VersionRelease.Compare(latest, selected) > 0);
            }).ToArray();
    }

    private static string? Text(JsonElement item, string key) =>
        item.ValueKind == JsonValueKind.Object && item.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() : null;

    internal static IEnumerable<NuGetVersion> EligibleVersions(IEnumerable<string?> versions, bool prerelease) =>
        versions.Where(v => v is { Length: > 0 and <= 100 })
            .Select(v => NuGetVersion.TryParse(v, out var parsed) ? parsed : null).OfType<NuGetVersion>()
            .Where(v => prerelease || !v.IsPrerelease)
            .Distinct<NuGetVersion>(VersionComparer.VersionRelease)
            .OrderByDescending(v => v, VersionComparer.VersionRelease);

    private async Task<Uri> GetContentAddressAsync(Source source, CancellationToken ct)
    {
        var address = await ServiceAsync(source, "PackageBaseAddress", ct)
            ?? throw new InvalidDataException("The feed has no package content endpoint.");
        CheckOrigin(address, source);
        return new Uri(address.AbsoluteUri.TrimEnd('/') + "/");
    }

    private async Task<Uri?> ServiceAsync(Source source, string type, CancellationToken ct)
    {
        using var response = await SendAsync(source.Index, source, ct);
        using var document = await ReadJsonAsync(response, ct);
        foreach (var resource in document.RootElement.GetProperty("resources").EnumerateArray())
        {
            var value = resource.GetProperty("@type");
            var types = value.ValueKind == JsonValueKind.Array ? value.EnumerateArray().Select(e => e.GetString()) : [value.GetString()];
            if (types.Any(entry => entry == type || entry?.StartsWith(type + "/", StringComparison.Ordinal) == true))
                return CheckedUri(resource.GetProperty("@id").GetString()!, type);
        }
        return null;
    }

    private static async Task<JsonDocument> ReadJsonAsync(HttpResponseMessage response, CancellationToken ct)
    {
        using var metadata = new MemoryStream();
        await CopyAsync(response, metadata, 2 * 1024 * 1024, ct);
        metadata.Position = 0;
        return await JsonDocument.ParseAsync(metadata, cancellationToken: ct);
    }

    private bool CheckOrigin(Uri address, Source source)
    {
        var sameOrigin = address.IdnHost == source.Index.IdnHost && address.Port == source.Index.Port && address.Scheme == source.Index.Scheme;
        if (!sameOrigin && (source.IsWorkspace || !(configuration.GetSection("Feed:AllowedContentHosts").Get<string[]>() ?? [])
                .Contains(address.IdnHost, StringComparer.OrdinalIgnoreCase)))
            throw new InvalidDataException("The feed returned a package content host that has not been approved.");
        return sameOrigin;
    }

    private async Task<HttpResponseMessage> SendAsync(Uri address, Source source, CancellationToken ct, bool allowNotFound = false)
    {
        var sameOrigin = CheckOrigin(address, source);
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        if (sameOrigin && !source.IsWorkspace && configuration.GetValue<bool>("Feed:UseBlobIdentity"))
        {
            if (!address.IdnHost.EndsWith(".blob.core.windows.net", StringComparison.Ordinal) || address.Port != 443)
                throw new InvalidDataException("Blob credentials are restricted to Azure Blob endpoints.");
            var credential = services.GetRequiredService<TokenCredential>();
            var access = await credential.GetTokenAsync(new TokenRequestContext(["https://storage.azure.com/.default"]), ct);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access.Token);
            request.Headers.Add("x-ms-version", "2023-11-03");
        }
        else if (sameOrigin && source.Credential is { } credential)
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes(credential.Username + ":" + credential.Password)));
        var connection = source.IsWorkspace ? workspaceClient : client;
        var response = await connection.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (response.IsSuccessStatusCode || (allowNotFound && response.StatusCode == HttpStatusCode.NotFound)) return response;
        response.Dispose();
        throw new InvalidDataException("The configured feed did not accept the package request.");
    }

    private Source CreateSource(string address, bool workspace, WorkspaceCredentials.Credential? credential) =>
        new(CheckedUri(address, "feed service index"), workspace, workspace ? credential :
            string.IsNullOrEmpty(token) ? null : new WorkspaceCredentials.Credential("nuplane", token));

    private Source ReadSource(WorkspaceResource? resource) => CreateSource(resource?.Address ?? indexUrl!, resource is not null,
        resource?.Credential is not null ? credentials.Read(resource) : null);

    private sealed record Source(Uri Index, bool IsWorkspace, WorkspaceCredentials.Credential? Credential);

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
