using System.IO.Compression;
using System.Reflection;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Text.Json;

namespace Nuplane.Portal;

// Read package metadata without loading package assemblies into the portal process.
internal static class PackageFeatures
{
    internal sealed record Setting(string Name, string? DisplayName, string? JsonType, JsonElement? DefaultValue,
        bool Required, bool Secret, bool? Nullable, bool RequirementUnknown, string? DefaultSource, string? ClrType, bool NonEmpty);
    internal sealed record Dependency(string FeatureId, bool Optional);
    internal sealed record Feature(string Id, string? DisplayName, string? Description, Dependency[] Dependencies, Setting[] Settings,
        string? ManifestId = null);

    internal static bool Unreadable(Exception error) => error is JsonException or InvalidDataException or KeyNotFoundException or
        InvalidOperationException or EndOfStreamException or BadImageFormatException;

    internal static Feature[] Combine(IEnumerable<Feature> features) =>
        features.GroupBy(f => f.Id, StringComparer.OrdinalIgnoreCase).Select(group =>
        {
            var first = group.First();
            var runtime = group.SelectMany(feature => feature.Settings).Where(setting => setting.Secret);
            return first with { Settings = runtime.Concat(first.Settings).DistinctBy(s => s.Name, StringComparer.OrdinalIgnoreCase).ToArray() };
        }).ToArray();

    internal static async Task<Feature[]> ReadAsync(Stream stream, CancellationToken ct)
    {
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
        if (archive.GetEntry("elsa-package.json") is { } manifest)
        {
            using var document = JsonDocument.Parse(await ReadEntryAsync(manifest, 512 * 1024, ct));
            var root = document.RootElement;
            var legacyElsa = Text(root, "schemaVersion") == "1.0";
            var libraries = new Lazy<Task<byte[][]>>(() => ReadOptionalLibrariesAsync(archive, ct));
            var features = new List<Feature>();
            foreach (var feature in root.GetProperty("features").EnumerateArray())
            {
                var id = feature.TryGetProperty("extensions", out var extensions) ? Text(extensions, "cshellsFeatureName") : null;
                id ??= Text(feature, "id") ?? throw new InvalidDataException();
                var dependencies = Array(feature, "dependencies").Select(item => new Dependency(
                    Text(item, "featureId") ?? throw new InvalidDataException(), Flag(item, "optional"))).ToArray();
                var settings = Array(feature, "settings").ToArray();
                var typeName = Text(feature, "typeName");
                var hints = legacyElsa && typeName is not null && settings.Any(NeedsLegacyEvidence)
                    ? ReadSettingHints(await libraries.Value, typeName) : null;
                features.Add(new Feature(id, Text(feature, "displayName"), Text(feature, "description"), dependencies,
                    settings.Select(setting => ReadSetting(setting, legacyElsa, hints)).ToArray(), Text(feature, "id")));
            }
            return Combine(features);
        }

        // Scan one target per library. Prefer the host framework over fallback targets.
        var discovered = new Dictionary<string, Feature>(StringComparer.OrdinalIgnoreCase);
        foreach (var bytes in await ReadLibrariesAsync(archive, ct))
        {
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
                    if (name.Length > 0) discovered.TryAdd(name, new(name, name, null, [], []));
                }
            }
        }
        return discovered.Values.OrderBy(f => f.Id).ToArray();
    }

    private static bool NeedsLegacyEvidence(JsonElement setting) =>
        Flag(setting, "required") || IsLegacyBooleanDefault(setting);

    private static bool IsLegacyBooleanDefault(JsonElement setting) =>
        Text(setting, "jsonType") == "boolean" && FlagValue(setting, "defaultValue") == false &&
        FlagValue(Child(setting, "extensions"), "nullable") != true;

    private static Setting ReadSetting(JsonElement setting, bool legacyElsa, Dictionary<string, SettingHints>? hints)
    {
        var name = Text(setting, "name") ?? throw new InvalidDataException();
        var extensions = Child(setting, "extensions");
        var nullable = FlagValue(setting, "nullable") ?? FlagValue(extensions, "nullable");
        var secret = Flag(setting, "secret") || Flag(extensions, "sensitive");
        var declared = Flag(setting, "required");
        var validationRequired = Flag(Child(setting, "validation"), "required");
        var property = hints?.GetValueOrDefault(name);
        var rawDefault = Child(setting, "defaultValue");
        var unknown = legacyElsa && declared && !validationRequired && nullable != true &&
            rawDefault.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null && property is null;
        var required = validationRequired || property?.Required == true ||
            declared && !unknown && (!legacyElsa || nullable == true || rawDefault.ValueKind is not (JsonValueKind.Undefined or JsonValueKind.Null));
        JsonElement? defaultValue = rawDefault.ValueKind == JsonValueKind.Undefined || secret ||
            legacyElsa && IsLegacyBooleanDefault(setting) && property?.DeclaredDefault != true ? null : rawDefault.Clone();
        var acceptsNull = validationRequired || property?.RejectNull == true ? false : nullable;
        return new(name, Text(setting, "displayName"), Text(setting, "jsonType"), defaultValue, required, secret,
            acceptsNull, unknown, defaultValue.HasValue ? "manifest" : null, Text(setting, "clrType"), property?.NonEmpty ?? validationRequired);
    }

    private sealed record SettingHints(bool Required, bool RejectNull, bool NonEmpty, bool DeclaredDefault);

    private static Dictionary<string, SettingHints>? ReadSettingHints(byte[][] libraries, string typeName)
    {
        foreach (var bytes in libraries)
        {
            try
            {
                using var pe = new PEReader(new MemoryStream(bytes, writable: false));
                if (!pe.HasMetadata) continue;
                var metadata = pe.GetMetadataReader();
                foreach (var handle in metadata.TypeDefinitions)
                {
                    if (TypeName(metadata, handle) != typeName) continue;
                    var type = metadata.GetTypeDefinition(handle);
                    return type.GetProperties().Select(metadata.GetPropertyDefinition).ToDictionary(
                        property => metadata.GetString(property.Name), property => ReadHints(metadata, property), StringComparer.Ordinal);
                }
            }
            catch (Exception error) when (error is BadImageFormatException or InvalidOperationException or ArgumentException)
            {
                // An unreadable assembly leaves legacy author intent unknown.
            }
        }
        return null;
    }

    private static SettingHints ReadHints(MetadataReader metadata, PropertyDefinition property)
    {
        var required = false;
        var rejectNull = false;
        var nonEmpty = false;
        var declaredDefault = false;
        foreach (var handle in property.GetCustomAttributes())
        {
            var attribute = metadata.GetCustomAttribute(handle);
            var type = attribute.Constructor.Kind switch
            {
                HandleKind.MethodDefinition => metadata.GetMethodDefinition((MethodDefinitionHandle)attribute.Constructor).GetDeclaringType(),
                HandleKind.MemberReference => metadata.GetMemberReference((MemberReferenceHandle)attribute.Constructor).Parent,
                _ => default(EntityHandle)
            };
            switch (TypeName(metadata, type))
            {
                case "System.ComponentModel.DataAnnotations.RequiredAttribute":
                    required = true;
                    rejectNull = true;
                    nonEmpty = !ReadNamedArguments(metadata.GetBlobReader(attribute.Value)).AllowEmptyStrings;
                    break;
                case "System.ComponentModel.DefaultValueAttribute":
                    declaredDefault = true;
                    break;
                case "Elsa.Specifications.PackageManifest.Generator.Hints.ManifestSettingAttribute":
                    var hints = ReadNamedArguments(metadata.GetBlobReader(attribute.Value));
                    required |= hints.Required;
                    declaredDefault |= hints.DeclaredDefault;
                    break;
            }
        }
        return new(required, rejectNull, nonEmpty, declaredDefault);
    }

    // Both hint attributes have a parameterless constructor and use boolean/string named arguments.
    private static (bool Required, bool AllowEmptyStrings, bool DeclaredDefault) ReadNamedArguments(BlobReader reader)
    {
        if (reader.ReadUInt16() != 1) throw new BadImageFormatException();
        var count = reader.ReadUInt16();
        var required = false;
        var allowEmptyStrings = false;
        var declaredDefault = false;
        for (var i = 0; i < count; i++)
        {
            reader.ReadByte(); // Named field or property.
            var type = reader.ReadSerializationTypeCode();
            var name = reader.ReadSerializedString();
            switch (type)
            {
                case SerializationTypeCode.Boolean:
                    var value = reader.ReadBoolean();
                    required |= name == "Required" && value;
                    allowEmptyStrings |= name == "AllowEmptyStrings" && value;
                    break;
                case SerializationTypeCode.String:
                    var text = reader.ReadSerializedString();
                    declaredDefault |= name == "DefaultValue" && !string.IsNullOrWhiteSpace(text);
                    break;
                default:
                    throw new BadImageFormatException();
            }
        }
        return (required, allowEmptyStrings, declaredDefault);
    }

    private static string? TypeName(MetadataReader metadata, EntityHandle handle)
    {
        (StringHandle Namespace, StringHandle Name) identity = handle.Kind switch
        {
            HandleKind.TypeDefinition => DefinitionName(metadata.GetTypeDefinition((TypeDefinitionHandle)handle)),
            HandleKind.TypeReference => ReferenceName(metadata.GetTypeReference((TypeReferenceHandle)handle)),
            _ => default
        };
        return identity.Name.IsNil ? null : metadata.GetString(identity.Namespace) + "." + metadata.GetString(identity.Name);

        static (StringHandle, StringHandle) DefinitionName(TypeDefinition type) => (type.Namespace, type.Name);
        static (StringHandle, StringHandle) ReferenceName(TypeReference type) => (type.Namespace, type.Name);
    }

    private static async Task<byte[][]> ReadLibrariesAsync(ZipArchive archive, CancellationToken ct)
    {
        var libraries = archive.Entries.Select(e => (Entry: e, Parts: e.FullName.Split('/')))
            .Where(e => e.Parts is ["lib", _, _] && e.Entry.Name.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
            .GroupBy(e => e.Entry.Name, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.OrderByDescending(e => e.Parts[1] == "net10.0").ThenByDescending(e => e.Parts[1]).First().Entry).ToArray();
        if (libraries.Sum(e => e.Length) > 64L * 1024 * 1024) throw new InvalidDataException();
        var bytes = new List<byte[]>();
        foreach (var library in libraries)
            bytes.Add(await ReadEntryAsync(library, 32 * 1024 * 1024, ct));
        return bytes.ToArray();
    }

    private static async Task<byte[][]> ReadOptionalLibrariesAsync(ZipArchive archive, CancellationToken ct)
    {
        try { return await ReadLibrariesAsync(archive, ct); }
        catch (Exception error) when (Unreadable(error))
        {
            // Legacy evidence is optional. The manifest still supplies declared settings.
            return [];
        }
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

    private static bool Flag(JsonElement parent, string name) => FlagValue(parent, name) == true;

    private static bool? FlagValue(JsonElement parent, string name) => Child(parent, name).ValueKind switch
    {
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => null
    };

    private static JsonElement Child(JsonElement parent, string name) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) ? value : default;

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
