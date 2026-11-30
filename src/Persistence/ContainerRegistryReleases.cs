using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Azure.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace Nuplane.Portal.Persistence;

public sealed record ReleaseDestination(Guid? RegistryId, string Host, string Repository)
{
    public string Image => $"{Host}/{Repository}";
}

public sealed partial class ContainerRegistryReleases(HttpClient http, PortalDb db, WorkspaceCredentials credentials,
    IConfiguration config, IHostEnvironment environment)
{
    private static readonly TokenRequestContext RegistryScope = new(["https://containerregistry.azure.net/.default"]);
    private static readonly string[] ManifestTypes =
    [
        "application/vnd.oci.image.manifest.v1+json",
        "application/vnd.oci.image.index.v1+json",
        "application/vnd.docker.distribution.manifest.v2+json",
        "application/vnd.docker.distribution.manifest.list.v2+json"
    ];
    private const int ManifestLimit = 4 * 1024 * 1024;

    public async Task<ReleaseDestination?> ResolveAsync(ImageProject project, CancellationToken ct)
    {
        if (project.RegistryId is { } registry && project.Repository is { } repository)
        {
            var host = await db.Resources.AsNoTracking().Where(row => row.OrganizationId == project.OrganizationId &&
                row.Id == registry && row.Kind == ResourceKind.Registry).Select(row => row.Address).SingleOrDefaultAsync(ct);
            return host is null ? null : new(registry, host, repository);
        }

        if (config["Azure:RegistryHost"] is { } azure && WorkspaceAddresses.IsRegistry(azure))
            return new(null, azure, $"nuplane/builds/{project.OrganizationId:N}/{project.Id:N}");
        return DevelopmentHost() is { } local
            ? new(null, local, $"nuplane/{project.OrganizationId:N}/{project.Id:N}") : null;
    }

    public async Task<ReleaseDestination> ResolvePromotionAsync(StablePromotion promotion, CancellationToken ct)
    {
        var separator = promotion.Destination.IndexOf('/');
        if (separator <= 0) throw new InvalidDataException("The saved registry destination is invalid.");
        var host = promotion.Destination[..separator];
        var repository = promotion.Destination[(separator + 1)..];
        if (!WorkspaceAddresses.IsRepository(repository))
            throw new InvalidDataException("The saved repository is invalid.");
        if (promotion.RegistryId is null && (host == DevelopmentHost()
                ? repository != $"nuplane/{promotion.OrganizationId:N}/{promotion.ProjectId:N}"
                : host != config["Azure:RegistryHost"] || repository != $"nuplane/builds/{promotion.OrganizationId:N}/{promotion.ProjectId:N}"))
            throw new InvalidDataException("The saved registry is outside the project destination.");
        if (promotion.RegistryId.HasValue && !await db.Resources.AsNoTracking().AnyAsync(row =>
            row.OrganizationId == promotion.OrganizationId && row.Id == promotion.RegistryId &&
            row.Kind == ResourceKind.Registry && row.Address == host, ct))
            throw new InvalidDataException("The saved registry is unavailable.");
        return new(promotion.RegistryId, host, repository);
    }

    public async Task<Connection> ConnectAsync(Guid organization, ReleaseDestination destination, bool write, CancellationToken ct)
    {
        if (!WorkspaceAddresses.IsRepository(destination.Repository)) throw new InvalidDataException("Invalid repository.");
        if (destination.Host == DevelopmentHost())
            return new(http, new Uri($"http://{destination.Host}/v2/{destination.Repository}/manifests/"), null);
        if (!WorkspaceAddresses.IsRegistry(destination.Host)) throw new InvalidDataException("Invalid registry.");

        var host = destination.Host;
        var scope = $"repository:{destination.Repository}:" + (write ? "pull,push" : "pull");
        string bearer;
        if (destination.RegistryId is { } registry)
        {
            var resource = await db.Resources.AsNoTracking().SingleOrDefaultAsync(row => row.OrganizationId == organization &&
                row.Id == registry && row.Kind == ResourceKind.Registry && row.Address == host, ct);
            if (resource?.Credential is null) throw new InvalidDataException("Registry credentials are unavailable.");
            var account = credentials.Read(resource);
            var auth = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{account.Username}:{account.Password}"));
            using var request = new HttpRequestMessage(HttpMethod.Get,
                $"https://{host}/oauth2/token?service={host}&scope={Uri.EscapeDataString(scope)}");
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic", auth);
            using var response = await http.SendAsync(request, ct);
            bearer = await ReadTokenAsync(response, "access_token", ct);
        }
        else
        {
            if (host != config["Azure:RegistryHost"]) throw new InvalidDataException("The default registry is unavailable.");
            var identity = AzureArtifactStore.ManagedIdentity(config, write ? "Azure:PublisherIdentityClientId" : "Azure:IdentityClientId");
            var token = await identity.GetTokenAsync(RegistryScope, ct);
            using var exchange = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "access_token", ["service"] = host,
                ["tenant"] = config["Azure:TenantId"] ?? throw new InvalidOperationException("Set Azure:TenantId."),
                ["access_token"] = token.Token
            });
            using var exchanged = await http.PostAsync($"https://{host}/oauth2/exchange", exchange, ct);
            var refresh = await ReadTokenAsync(exchanged, "refresh_token", ct);
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "refresh_token", ["service"] = host, ["scope"] = scope, ["refresh_token"] = refresh
            });
            using var scoped = await http.PostAsync($"https://{host}/oauth2/token", form, ct);
            bearer = await ReadTokenAsync(scoped, "access_token", ct);
        }
        return new(http, new Uri($"https://{host}/v2/{destination.Repository}/manifests/"), bearer);
    }

    private string? DevelopmentHost() => environment.IsDevelopment() && config["Workspace:DevelopmentRegistry"] is { } host &&
        Uri.TryCreate($"http://{host}", UriKind.Absolute, out var uri) && uri.IsLoopback && uri.Authority == host ? host : null;

    private static async Task<string> ReadTokenAsync(HttpResponseMessage response, string property, CancellationToken ct)
    {
        response.EnsureSuccessStatusCode();
        var json = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken: ct);
        var found = json.TryGetProperty(property, out var token) || (property == "access_token" && json.TryGetProperty("token", out token));
        return found && token.GetString() is { Length: > 0 } value
            ? value : throw new InvalidDataException("The registry did not issue an access token.");
    }

    public static bool IsDigest(string? value) => value is not null && DigestPattern().IsMatch(value);
    [GeneratedRegex(@"\Asha256:[a-f0-9]{64}\z")]
    private static partial Regex DigestPattern();

    public sealed record Manifest(string Digest, string MediaType, byte[] Content);

    public sealed class Connection(HttpClient http, Uri endpoint, string? bearer)
    {
        public async Task<Manifest?> ReadAsync(string reference, CancellationToken ct)
        {
            if (reference != "stable" && !IsDigest(reference)) throw new ArgumentException("Invalid manifest reference.", nameof(reference));
            using var request = Request(HttpMethod.Get, reference);
            foreach (var type in ManifestTypes) request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue(type));
            request.Headers.CacheControl = new CacheControlHeaderValue { NoCache = true };
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (response.StatusCode == HttpStatusCode.NotFound) return null;
            response.EnsureSuccessStatusCode();
            var typeName = response.Content.Headers.ContentType?.MediaType;
            if (typeName is null || !ManifestTypes.Contains(typeName))
                throw new InvalidDataException("The registry did not return a supported image manifest.");
            await response.Content.LoadIntoBufferAsync(ManifestLimit, ct);
            var bytes = await response.Content.ReadAsByteArrayAsync(ct);
            var digest = "sha256:" + Convert.ToHexStringLower(SHA256.HashData(bytes));
            if (IsDigest(reference) && digest != reference)
                throw new InvalidDataException("The registry manifest bytes do not match the candidate digest.");
            return new(digest, typeName, bytes);
        }

        public async Task WriteStableAsync(Manifest manifest, CancellationToken ct)
        {
            using var request = Request(HttpMethod.Put, "stable");
            request.Content = new ByteArrayContent(manifest.Content);
            request.Content.Headers.ContentType = new MediaTypeHeaderValue(manifest.MediaType);
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            response.EnsureSuccessStatusCode();
        }

        private HttpRequestMessage Request(HttpMethod method, string reference)
        {
            var request = new HttpRequestMessage(method, new Uri(endpoint, "./" + reference));
            if (bearer is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
            return request;
        }
    }
}
