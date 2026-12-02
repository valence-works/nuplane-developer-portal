using System.IO.Compression;
using System.Text.Json;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

// Optional display metadata from the root archive whose hash was checked during planning.
// A package declaration never grants an operation or causes an HTTP request.
internal static class PackageRoutes
{
    internal static IReadOnlyList<PackageRoute>? Read(string archive)
    {
        using var package = ZipFile.OpenRead(archive);
        var entry = package.GetEntry("packboat/routes.json");
        if (entry is null || entry.Length is 0 or > 16384) return null;
        try
        {
            using var source = entry.Open();
            // Bound actual inflated bytes even when a ZIP directory misreports the length.
            var bytes = new byte[(int)entry.Length + 1];
            var length = source.ReadAtLeast(bytes, bytes.Length, throwOnEndOfStream: false);
            if (length != entry.Length) return null;
            var routes = JsonSerializer.Deserialize<PackageRoute[]>(bytes.AsSpan(0, length), PortalJson.Options);
            if (routes is not { Length: > 0 and <= 64 }) return null;
            return routes.Where(route => route is { Feature.Length: > 0 and <= 128, Path.Length: > 0 and <= 256 } &&
                    route.Method is "GET" or "HEAD" or "POST" or "PUT" or "PATCH" or "DELETE" &&
                    route.Path.StartsWith('/') && !route.Path.Contains("//", StringComparison.Ordinal) &&
                    !route.Path.Any(c => char.IsControl(c) || c is '?' or '#' or '\\'))
                .Distinct().ToArray();
        }
        catch (Exception error) when (error is JsonException or InvalidDataException) { return null; }
    }
}
