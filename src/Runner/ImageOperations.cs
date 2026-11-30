using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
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
        var configuration = new XElement("configuration",
            new XElement("packageSources", new XElement("clear"),
                new XElement("add", new XAttribute("key", "uploaded"), new XAttribute("value", "feed")),
                new XElement("add", new XAttribute("key", "nuget.org"),
                    new XAttribute("value", "https://api.nuget.org/v3/index.json"))),
            new XElement("packageSourceMapping",
                new XElement("packageSource", new XAttribute("key", "uploaded"),
                    new XElement("package", new XAttribute("pattern", input.NuGetId))),
                new XElement("packageSource", new XAttribute("key", "nuget.org"),
                    new XElement("package", new XAttribute("pattern", "*")))));
        await File.WriteAllTextAsync(Path.Combine(directory, "NuGet.Config"), configuration.ToString(), ct);
        await File.WriteAllTextAsync(Path.Combine(directory, "shells.json"), input.ShellSettings, ct);
        var recipe = new ImageRecipe(1, input.BaseImage, "shells.json", new() { [input.NuGetId] = input.Version },
            "NuGet.Config", PullBaseImage: true, Platform: input.Platform);
        await File.WriteAllTextAsync(Path.Combine(directory, "recipe.json"), PortalJson.Encode(recipe), ct);
        var plan = await builder.PlanAsync(Path.Combine(directory, "recipe.json"), Path.Combine(directory, "recipe.lock.json"), ct);
        using var zip = ZipFile.Open(Path.Combine(directory, "inputs.zip"), ZipArchiveMode.Create);
        foreach (var name in RecipeFiles)
            zip.CreateEntryFromFile(Path.Combine(directory, name), name);
        zip.CreateEntryFromFile(archive, "feed/" + archiveName);
        if (input.SourceFeed is not null)
        {
            await using var source = zip.CreateEntry("package-source.json").Open();
            await JsonSerializer.SerializeAsync(source, new { input.SourceFeed, input.NuGetId, input.Version, input.Sha512 }, PortalJson.Options, ct);
        }
        var target = input.Destination;
        return new OperationResult(Plan: JsonSerializer.SerializeToElement(plan, PortalJson.Options),
            Destination: target is null ? null : $"{target.Host}/{target.Repository}", ProjectRevision: input.ProjectRevision);
    }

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
