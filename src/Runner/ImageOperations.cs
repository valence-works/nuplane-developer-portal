using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using NuGet.Packaging;
using Nuplane.ImageBuilder;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

public sealed partial class ImageOperations(ArtifactPaths paths, string? registry)
{
    private static readonly string[] RecipeFiles = ["recipe.json", "recipe.lock.json", "shells.json", "NuGet.Config"];
    private readonly ImageProfileBuilder builder = new();

    public Task<OperationResult> ExecuteAsync(OperationInput input, string directory,
        Func<ExecutionStage, CancellationToken, Task> reportStage, CancellationToken ct) =>
        input.Kind switch
        {
            OperationKind.Plan => PlanAsync(input, directory, reportStage, ct),
            OperationKind.Build => BuildAsync(input, directory, reportStage, ct),
            OperationKind.Publish => PublishAsync(input, directory, reportStage, ct),
            _ => throw new ArgumentOutOfRangeException(nameof(input))
        };

    private async Task<OperationResult> PlanAsync(OperationInput input, string directory,
        Func<ExecutionStage, CancellationToken, Task> reportStage, CancellationToken ct)
    {
        await reportStage(ExecutionStage.ResolvingPackages, ct);
        var upload = paths.Upload(input.OrganizationId, input.ProjectId, input.PackageId);
        var feed = Directory.CreateDirectory(Path.Combine(directory, "feed"));
        var archiveName = input.NuGetId + "." + input.Version + ".nupkg";
        var archive = Path.Combine(feed.FullName, archiveName);
        File.Copy(upload, archive);
        await using (var stream = File.OpenRead(archive))
        {
            if (Convert.ToBase64String(await SHA512.HashDataAsync(stream, ct)) != input.Sha512)
                throw new InvalidDataException("The uploaded archive differs from the approved package.");
        }
        var cache = Path.Combine(directory, "dependency-cache");
        try
        {
            await using var source = new PlanPackageSource(cache, input.FeedAccess, ct);
            var endpoint = await source.StartAsync();
            var configuration = PlanConfiguration(input.NuGetId, endpoint);
            var configPath = Path.Combine(directory, "NuGet.Config");
            await File.WriteAllTextAsync(configPath, configuration.ToString(), ct);
            await File.WriteAllTextAsync(Path.Combine(directory, "shells.json"), input.ShellSettings, ct);
            var recipe = new ImageRecipe(1, input.BaseImage, "shells.json", new() { [input.NuGetId] = input.Version },
                "NuGet.Config", PullBaseImage: true, Platform: input.Platform);
            var recipePath = Path.Combine(directory, "recipe.json");
            var lockPath = Path.Combine(directory, "recipe.lock.json");
            await File.WriteAllTextAsync(recipePath, PortalJson.Encode(recipe), ct);
            var plan = await builder.PlanAsync(recipePath, lockPath, ct);

            var locked = await SnapshotPackagesAsync(input, plan, feed.FullName, source, ct);
            await File.WriteAllTextAsync(configPath, BakedConfiguration().ToString(), ct);
            var manifest = Path.Combine(directory, "package-sources.json");
            await File.WriteAllTextAsync(manifest, PortalJson.Encode(locked), ct);
            using var zip = ZipFile.Open(Path.Combine(directory, "inputs.zip"), ZipArchiveMode.Create);
            foreach (var name in RecipeFiles)
                zip.CreateEntryFromFile(Path.Combine(directory, name), name);
            foreach (var package in locked)
                zip.CreateEntryFromFile(Path.Combine(feed.FullName, ArchiveName(package.Id, package.Version)),
                    "feed/" + ArchiveName(package.Id, package.Version));
            zip.CreateEntryFromFile(manifest, "package-sources.json");
            if (input.SourceFeed is not null)
            {
                await using var root = zip.CreateEntry("package-source.json").Open();
                await JsonSerializer.SerializeAsync(root, new { input.SourceFeed, input.NuGetId, input.Version, input.Sha512 }, PortalJson.Options, ct);
            }
            return new OperationResult(Plan: JsonSerializer.SerializeToElement(plan, PortalJson.Options),
                Destination: input.Destination is { } target ? $"{target.Host}/{target.Repository}" : null, ProjectRevision: input.ProjectRevision);
        }
        finally
        {
            if (Directory.Exists(cache)) Directory.Delete(cache, recursive: true);
        }
    }

    private static XElement PlanConfiguration(string root, Uri source) => new("configuration",
        new XElement("packageSources", new XElement("clear"),
            new XElement("add", new XAttribute("key", "uploaded"), new XAttribute("value", "feed")),
            new XElement("add", new XAttribute("key", "resolved"), new XAttribute("value", source),
                new XAttribute("allowInsecureConnections", "true"))),
        new XElement("packageSourceMapping",
            new XElement("packageSource", new XAttribute("key", "uploaded"), new XElement("package", new XAttribute("pattern", root))),
            new XElement("packageSource", new XAttribute("key", "resolved"), new XElement("package", new XAttribute("pattern", "*")))),
        new XElement("auditSources", new XElement("clear"),
            new XElement("add", new XAttribute("key", "nuget.org"), new XAttribute("value", PlanPackageSource.PublicSource))));

    private static XElement BakedConfiguration() => new("configuration",
        new XElement("packageSources", new XElement("clear"),
            new XElement("add", new XAttribute("key", "approved"), new XAttribute("value", "feed"))));

    private static async Task<IReadOnlyList<PackageEvidence>> SnapshotPackagesAsync(OperationInput input, ProfileLock plan,
        string feed, PlanPackageSource relay, CancellationToken ct)
    {
        var pinned = new Dictionary<(string Id, string Version), PackageEvidence>();
        var names = new Dictionary<string, (string Id, string Version)>(StringComparer.Ordinal)
        {
            [ArchiveName(input.NuGetId, input.Version)] = (input.NuGetId, input.Version)
        };
        foreach (var framework in plan.NuGetLock.GetProperty("dependencies").EnumerateObject())
        foreach (var entry in framework.Value.EnumerateObject())
        {
            var id = entry.Name.ToLowerInvariant();
            var version = entry.Value.GetProperty("resolved").GetString()!.ToLowerInvariant();
            var expected = entry.Value.GetProperty("contentHash").GetString();
            if (!PackageIdentity.IsId(id) || !PackageIdentity.IsVersion(version))
                throw new InvalidDataException("NuGet returned an invalid locked package identity.");
            if (pinned.TryGetValue((id, version), out var prior))
            {
                if (prior.NuGetContentHash != expected) throw new InvalidDataException($"NuGet returned conflicting hashes for {id} {version}.");
                continue;
            }

            var archive = ArchiveName(id, version);
            if (!names.TryAdd(archive, (id, version)) && names[archive] != (id, version))
            {
                var existing = names[archive];
                throw new InvalidDataException($"Packages {existing.Id} {existing.Version} and {id} {version} have the same archive name.");
            }
            var path = Path.Combine(feed, archive);
            var origin = input.SourceFeed ?? "upload";
            if (id != input.NuGetId || version != input.Version)
            {
                var cached = await relay.ArchiveAsync(id, version)
                    ?? throw new InvalidDataException($"The approved dependency {id} {version} is unavailable.");
                File.Copy(cached.Path, path);
                origin = cached.Source;
            }
            await using var read = File.OpenRead(path);
            var sha = Convert.ToBase64String(await SHA512.HashDataAsync(read, ct));
            read.Position = 0;
            using var reader = new PackageArchiveReader(read, leaveStreamOpen: true);
            var contentHash = reader.GetContentHash(ct, () => sha);
            if (contentHash != expected) throw new InvalidDataException($"The dependency {id} {version} differs from its NuGet lock hash.");
            pinned.Add((id, version), new(id, version, sha, contentHash, origin));
        }
        if (!pinned.ContainsKey((input.NuGetId, input.Version)))
            throw new InvalidDataException("The selected package is missing from the NuGet lock.");
        return pinned.Values.OrderBy(package => package.Id, StringComparer.Ordinal).ThenBy(package => package.Version, StringComparer.Ordinal).ToArray();
    }

    private static string ArchiveName(string id, string version) => $"{id}.{version}.nupkg";
    private sealed record PackageEvidence(string Id, string Version, string Sha512, string NuGetContentHash, string Source);

    private async Task<OperationResult> BuildAsync(OperationInput input, string directory,
        Func<ExecutionStage, CancellationToken, Task> reportStage, CancellationToken ct)
    {
        await reportStage(ExecutionStage.BuildingImage, ct);
        var planDir = Parent(input);
        foreach (var name in RecipeFiles)
            File.Copy(Path.Combine(planDir, name), Path.Combine(directory, name));
        var feed = Directory.CreateDirectory(Path.Combine(directory, "feed"));
        foreach (var nupkg in Directory.EnumerateFiles(Path.Combine(planDir, "feed"), "*.nupkg"))
            File.Copy(nupkg, Path.Combine(feed.FullName, Path.GetFileName(nupkg)));
        var manifest = Path.Combine(planDir, "package-sources.json");
        if (File.Exists(manifest)) await VerifySnapshotAsync(manifest, feed.FullName, ct);

        var tag = LocalTag(input.OperationId);
        var progress = new BuildLog(Path.Combine(directory, "build.log"));
        var result = await builder.BuildAsync(Path.Combine(directory, "recipe.json"),
            Path.Combine(directory, "recipe.lock.json"), tag, progress, ct);
        progress.Report("Verifying the stock host with networking disabled.");
        await reportStage(ExecutionStage.VerifyingImage, ct);
        await builder.VerifyAsync(result.ImageId, TimeSpan.FromMinutes(1), ct);
        await reportStage(ExecutionStage.SavingImage, ct);
        await DockerAsync(directory, ["save", "--output", Path.Combine(directory, "verified-image.tar"), tag], ct);
        progress.Report("Verified image saved.");
        return new OperationResult(Image: result.ImageId);
    }

    private static async Task VerifySnapshotAsync(string manifest, string feed, CancellationToken ct)
    {
        var packages = PortalJson.Decode<PackageEvidence[]>(await File.ReadAllTextAsync(manifest, ct));
        var remaining = Directory.EnumerateFiles(feed, "*.nupkg").Select(Path.GetFileName).ToHashSet(StringComparer.Ordinal);
        foreach (var package in packages)
        {
            var name = ArchiveName(package.Id, package.Version);
            if (!PackageIdentity.IsId(package.Id) || !PackageIdentity.IsVersion(package.Version) || !remaining.Remove(name))
                throw new InvalidDataException("The approved package archive set has changed.");
            await using var read = File.OpenRead(Path.Combine(feed, name));
            if (Convert.ToBase64String(await SHA512.HashDataAsync(read, ct)) != package.Sha512)
                throw new InvalidDataException($"The approved archive for {package.Id} {package.Version} has changed.");
        }
        if (remaining.Count > 0) throw new InvalidDataException("The approved package archive set has changed.");
    }

    private async Task<OperationResult> PublishAsync(OperationInput input, string directory,
        Func<ExecutionStage, CancellationToken, Task> reportStage, CancellationToken ct)
    {
        await reportStage(ExecutionStage.PublishingImage, ct);
        var registryHost = registry ?? throw new InvalidOperationException("Configure a registry before publishing.");
        var buildId = input.ParentId!.Value;
        var archive = Path.Combine(Parent(input), "verified-image.tar");
        await DockerAsync(directory, ["load", "--input", archive], ct);
        var repository = registryHost + "/nuplane/" + input.OrganizationId.ToString("N") + "/" + input.ProjectId.ToString("N");
        if (input.Destination is { } destination)
        {
            if (!string.Equals(destination.Host, registryHost, StringComparison.OrdinalIgnoreCase) ||
                !WorkspaceAddresses.IsRepository(destination.Repository))
                throw new InvalidDataException("The destination is outside the configured development registry.");
            repository = $"{registryHost}/{destination.Repository}";
        }
        var tag = repository + ":candidate-" + buildId.ToString("N");
        await DockerAsync(directory, ["tag", LocalTag(buildId), tag], ct);
        var output = await DockerAsync(directory, ["push", tag], ct);
        var digest = DigestPattern().Match(output);
        if (!digest.Success) throw new InvalidDataException("The registry push did not return an image manifest digest.");
        return new OperationResult(Image: repository + "@" + digest.Groups[1].Value, Digest: digest.Groups[1].Value);
    }

    private static string LocalTag(Guid buildId) => "nuplane-local/candidate:" + buildId.ToString("N");
    private string Parent(OperationInput input) =>
        paths.Job(input.OrganizationId, input.ProjectId, input.ParentId!.Value);

    [GeneratedRegex(@"digest:\s+(sha256:[a-f0-9]{64})")]
    private static partial Regex DigestPattern();

    private static async Task<string> DockerAsync(string directory, string[] arguments, CancellationToken ct)
    {
        var start = new ProcessStartInfo("docker")
        {
            WorkingDirectory = directory, UseShellExecute = false,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        using var process = Process.Start(start) ?? throw new InvalidOperationException("Could not start Docker.");
        using var cancellation = ct.Register(() =>
        {
            try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
            catch (InvalidOperationException) { }
        });
        var stdout = process.StandardOutput.ReadToEndAsync(ct);
        var stderr = process.StandardError.ReadToEndAsync(ct);
        await process.WaitForExitAsync(ct);
        var output = await stdout + Environment.NewLine + await stderr;
        await File.AppendAllTextAsync(Path.Combine(directory, "build.log"), output, ct);
        if (process.ExitCode != 0) throw new InvalidOperationException($"Docker {arguments[0]} failed with exit code {process.ExitCode}.");
        return output;
    }

    private sealed class BuildLog(string file) : IProgress<string>
    {
        private readonly object sync = new();
        public void Report(string value) { lock (sync) File.AppendAllText(file, value + Environment.NewLine); }
    }
}
