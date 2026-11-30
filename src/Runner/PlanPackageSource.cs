using System.Collections.Concurrent;
using System.IO.Compression;
using System.Net;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

internal sealed class PlanPackageSource(string cache, RunnerFeedAccess? workspace, CancellationToken deadline) : IAsyncDisposable
{
    internal const string PublicSource = "https://api.nuget.org/v3/index.json";
    private static readonly Uri PublicContent = new("https://api.nuget.org/v3-flatcontainer/");
    private const long CacheLimit = 512L * 1024 * 1024;
    private readonly ConcurrentDictionary<string, Lazy<Task<VersionSet?>>> versions = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<(string, string), Lazy<Task<PackageArchive?>>> packages = new();
    private readonly HttpClient client = new(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false })
        { Timeout = TimeSpan.FromSeconds(60) };
    private WebApplication? app;
    private long cachedBytes;

    public async Task<Uri> StartAsync()
    {
        Directory.CreateDirectory(cache);
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { Args = [] });
        builder.Logging.ClearProviders();
        builder.Logging.SetMinimumLevel(LogLevel.Warning).AddSimpleConsole();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var relay = builder.Build();
        app = relay;
        relay.MapGet("/v3/index.json", () => Results.Ok(new
        {
            Version = "3.0.0",
            Resources = new[] { new Dictionary<string, string>
            {
                ["@id"] = new Uri(Origin(), "packages/").AbsoluteUri,
                ["@type"] = "PackageBaseAddress/3.0.0"
            } }
        }));
        relay.MapGet("/packages/{id}/index.json", async (string id) =>
        {
            if (!PackageIdentity.IsId(id)) return Results.BadRequest();
            var set = await VersionsAsync(id);
            return set is null ? Results.NotFound() : Results.Ok(new { set.Versions });
        });
        relay.MapGet("/packages/{id}/{version}/{file}", async (string id, string version, string file) =>
        {
            if (!PackageIdentity.IsId(id) || !PackageIdentity.IsVersion(version) ||
                (file != $"{id}.{version}.nupkg" && file != $"{id}.nuspec")) return Results.BadRequest();
            var archive = await ArchiveAsync(id, version);
            if (archive is null) return Results.NotFound();
            if (file.EndsWith(".nupkg", StringComparison.Ordinal)) return Results.File(archive.Path, "application/octet-stream");

            using var zip = ZipFile.OpenRead(archive.Path);
            var entry = zip.Entries.SingleOrDefault(item =>
                !item.FullName.Contains('/') && item.Name.EndsWith(".nuspec", StringComparison.OrdinalIgnoreCase));
            if (entry is null || entry.Length > 256 * 1024) return Results.StatusCode(502);
            using var manifest = new MemoryStream();
            await using var opened = entry.Open();
            await opened.CopyToAsync(manifest, deadline);
            return Results.Bytes(manifest.ToArray(), "application/xml");
        });
        await relay.StartAsync(deadline);
        return new Uri(Origin(), "v3/index.json");

        Uri Origin() => new(relay.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single());
    }

    private Task<VersionSet?> VersionsAsync(string id) =>
        versions.GetOrAdd(id, key => new Lazy<Task<VersionSet?>>(() => ReadVersionsAsync(key))).Value;

    public Task<PackageArchive?> ArchiveAsync(string id, string version) =>
        packages.GetOrAdd((id, version), key => new Lazy<Task<PackageArchive?>>(() => DownloadAsync(key.Item1, key.Item2))).Value;

    private async Task<VersionSet?> ReadVersionsAsync(string id)
    {
        var path = $"{id}/index.json";
        if (workspace is not null)
        {
            using var assigned = await GetAsync(path, useWorkspace: true);
            if (assigned.StatusCode != HttpStatusCode.NotFound)
            {
                assigned.EnsureSuccessStatusCode();
                var versionList = await assigned.Content.ReadFromJsonAsync<VersionsResponse>(cancellationToken: deadline);
                if (versionList?.Versions is { Length: > 0 } found) return new(found, true);
            }
        }

        using var fallback = await GetAsync(path, useWorkspace: false);
        if (fallback.StatusCode == HttpStatusCode.NotFound) return null;
        fallback.EnsureSuccessStatusCode();
        var result = await fallback.Content.ReadFromJsonAsync<VersionsResponse>(cancellationToken: deadline);
        return result?.Versions is { Length: > 0 } versions ? new(versions, false) : null;
    }

    private async Task<PackageArchive?> DownloadAsync(string id, string version)
    {
        var set = await VersionsAsync(id);
        if (set is null) return null;
        var name = $"{id}.{version}.nupkg";
        using var response = await GetAsync($"{id}/{version}/{name}", set.FromWorkspace);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        var origin = set.FromWorkspace ? response.Headers.GetValues("X-Nuplane-Package-Source").Single() : PublicSource;
        if (response.Content.Headers.ContentLength > PackageIdentity.DependencyArchiveLimit)
            throw new InvalidDataException($"The dependency package {id} exceeds the package size limit.");

        var directory = Directory.CreateDirectory(Path.Combine(cache, id, version));
        var path = Path.Combine(directory.FullName, name);
        await using var stream = await response.Content.ReadAsStreamAsync(deadline);
        await using var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, useAsync: true);
        var buffer = new byte[65536];
        var total = 0;
        int count;
        while ((count = await stream.ReadAsync(buffer, deadline)) > 0)
        {
            total += count;
            if (total > PackageIdentity.DependencyArchiveLimit || Interlocked.Add(ref cachedBytes, count) > CacheLimit)
                throw new InvalidDataException("The selected dependencies exceed the plan package limit.");
            await output.WriteAsync(buffer.AsMemory(0, count), deadline);
        }
        return new(path, origin);
    }

    private async Task<HttpResponseMessage> GetAsync(string path, bool useWorkspace)
    {
        var endpoint = useWorkspace ? workspace!.Endpoint : PublicContent;
        for (var attempt = 1; ; attempt++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(endpoint, path));
            if (useWorkspace) request.Headers.Add(PlanFeedGrants.HeaderName, workspace!.Grant);
            try
            {
                var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, deadline);
                if (attempt == 3 || (response.StatusCode != HttpStatusCode.TooManyRequests && (int)response.StatusCode < 500))
                    return response;
                response.Dispose();
            }
            catch (HttpRequestException) when (attempt < 3) { }
            await Task.Delay(TimeSpan.FromMilliseconds(400 * attempt), deadline);
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (app is not null) await app.DisposeAsync();
        client.Dispose();
    }

    public sealed record PackageArchive(string Path, string Source);
    private sealed record VersionSet(string[] Versions, bool FromWorkspace);
    private sealed record VersionsResponse(string[] Versions);
}
