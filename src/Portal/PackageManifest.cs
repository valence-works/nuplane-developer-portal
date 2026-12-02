using System.IO.Compression;
using NuGet.Packaging;
using NuGet.Packaging.Core;

namespace Nuplane.Portal;

internal sealed record PackageManifest(PackageIdentity Identity, string Title, string? Description)
{
    public static PackageManifest? Read(Stream stream)
    {
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
        var nuspec = archive.Entries.SingleOrDefault(entry =>
            !entry.FullName.Contains('/') && entry.Name.EndsWith(".nuspec", StringComparison.OrdinalIgnoreCase));
        if (nuspec is null || nuspec.Length > 256 * 1024) return null;

        using var content = nuspec.Open();
        var reader = new NuspecReader(content);
        var identity = reader.GetIdentity();
        var title = reader.GetTitle()?.Trim();
        var description = reader.GetDescription()?.Trim();
        return new(identity, string.IsNullOrEmpty(title) ? TitleFromId(identity.Id) : title,
            description is null or "" or "Package Description" ? null : description);
    }

    public static string TitleFromId(string id)
    {
        var words = id.Split(['.', '-', '_'], StringSplitOptions.RemoveEmptyEntries);
        return words.Length == 0 ? id : string.Join(' ', words.Select(word =>
            word.Any(char.IsUpper) ? word : char.ToUpperInvariant(word[0]) + word[1..]));
    }

    public static bool IsInvalid(Exception error) => error is InvalidDataException or ArgumentException or
        InvalidOperationException or System.Xml.XmlException or PackagingException;
}
