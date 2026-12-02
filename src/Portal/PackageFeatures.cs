using System.IO.Compression;
using System.Reflection;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Text.Json;

namespace Nuplane.Portal;

// Read package metadata without loading package assemblies into the portal process.
internal static class PackageFeatures
{
    internal sealed record Setting(string Name, string? DisplayName, string? JsonType, JsonElement? DefaultValue, bool Required, bool Secret);
    internal sealed record Dependency(string FeatureId, bool Optional);
    internal sealed record Feature(string Id, string? DisplayName, string? Description, Dependency[] Dependencies, Setting[] Settings);

    internal static async Task<Feature[]> ReadAsync(Stream stream, CancellationToken ct)
    {
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
        if (archive.GetEntry("elsa-package.json") is { } manifest)
        {
            using var document = JsonDocument.Parse(await ReadEntryAsync(manifest, 512 * 1024, ct));
            return document.RootElement.GetProperty("features").EnumerateArray().Select(feature =>
            {
                var id = feature.TryGetProperty("extensions", out var extensions) ? Text(extensions, "cshellsFeatureName") : null;
                id ??= Text(feature, "id") ?? throw new InvalidDataException();
                var dependencies = Array(feature, "dependencies").Select(item => new Dependency(
                    Text(item, "featureId") ?? throw new InvalidDataException(), Flag(item, "optional"))).ToArray();
                var settings = Array(feature, "settings").Select(item => new Setting(Text(item, "name") ?? throw new InvalidDataException(),
                    Text(item, "displayName"), Text(item, "jsonType"), item.TryGetProperty("defaultValue", out var v) ? v.Clone() : null,
                    Flag(item, "required"), Flag(item, "secret"))).ToArray();
                return new Feature(id, Text(feature, "displayName"), Text(feature, "description"), dependencies, settings);
            }).DistinctBy(f => f.Id, StringComparer.OrdinalIgnoreCase).ToArray();
        }

        // Scan one target per library. Prefer the host framework over fallback targets.
        var libraries = archive.Entries.Select(e => (Entry: e, Parts: e.FullName.Split('/')))
            .Where(e => e.Parts is ["lib", _, _] && e.Entry.Name.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
            .GroupBy(e => e.Entry.Name, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.OrderByDescending(e => e.Parts[1] == "net10.0").ThenByDescending(e => e.Parts[1]).First().Entry).ToArray();
        if (libraries.Sum(e => e.Length) > 64L * 1024 * 1024) throw new InvalidDataException();
        var features = new Dictionary<string, Feature>(StringComparer.OrdinalIgnoreCase);
        foreach (var library in libraries)
        {
            var bytes = await ReadEntryAsync(library, 32 * 1024 * 1024, ct);
            using var pe = new PEReader(new MemoryStream(bytes, writable: false));
            if (!pe.HasMetadata) continue;
            var metadata = pe.GetMetadataReader();
            foreach (var handle in metadata.TypeDefinitions)
            {
                var type = metadata.GetTypeDefinition(handle);
                if ((type.Attributes & TypeAttributes.Abstract) != 0) continue;
                foreach (var a in type.GetCustomAttributes())
                {
                    var attribute = metadata.GetCustomAttribute(a);
                    if (attribute.Constructor.Kind != HandleKind.MemberReference) continue;
                    var parent = metadata.GetMemberReference((MemberReferenceHandle)attribute.Constructor).Parent;
                    if (parent.Kind != HandleKind.TypeReference) continue;
                    var reference = metadata.GetTypeReference((TypeReferenceHandle)parent);
                    if (!metadata.StringComparer.Equals(reference.Namespace, "CShells.Features") ||
                        !metadata.StringComparer.Equals(reference.Name, "ShellFeatureAttribute")) continue;
                    var reader = metadata.GetBlobReader(attribute.Value);
                    if (reader.ReadUInt16() != 1) continue;
                    var name = reader.ReadSerializedString() ?? ConventionalName(metadata.GetString(type.Name));
                    if (name.Length > 0) features.TryAdd(name, new(name, name, null, [], []));
                }
            }
        }
        return features.Values.OrderBy(f => f.Id).ToArray();
    }

    private static string ConventionalName(string name)
    {
        foreach (var suffix in new[] { "ShellFeature", "Feature" })
            if (name.EndsWith(suffix, StringComparison.Ordinal)) return name[..^suffix.Length];
        return name;
    }

    private static IEnumerable<JsonElement> Array(JsonElement parent, string name) =>
        parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Array ? value.EnumerateArray() : [];

    private static string? Text(JsonElement parent, string name) => parent.ValueKind == JsonValueKind.Object &&
        parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static bool Flag(JsonElement parent, string name) =>
        parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    private static async Task<byte[]> ReadEntryAsync(ZipArchiveEntry entry, int limit, CancellationToken ct)
    {
        if (entry.Length <= 0 || entry.Length > limit) throw new InvalidDataException();
        var bytes = new byte[entry.Length];
        await using var content = entry.Open();
        await content.ReadExactlyAsync(bytes, ct);
        if (content.ReadByte() != -1) throw new InvalidDataException();
        return bytes;
    }
}
