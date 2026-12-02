using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

internal sealed class LocalBerths(ArtifactPaths paths, string registry, IHostApplicationLifetime lifetime, ILogger<LocalBerths> logger)
{
    private readonly ConcurrentDictionary<(Guid, Guid), Berth> berths = new();

    public bool Accepts(string image)
    {
        if (!Uri.TryCreate($"http://{registry}", UriKind.Absolute, out var host) || !host.IsLoopback || host.Authority != registry)
            return false;
        var prefix = registry + "/";
        if (image is null || !image.StartsWith(prefix, StringComparison.Ordinal)) return false;
        var separator = image.IndexOf('@', prefix.Length);
        return separator > prefix.Length && WorkspaceAddresses.IsRepository(image[prefix.Length..separator]) &&
            ContainerRegistryReleases.IsDigest(image[(separator + 1)..]);
    }

    public async Task<BerthRun?> ReadAsync(Guid org, Guid project, CancellationToken ct)
    {
        var berth = Get(org, project);
        await berth.Gate.WaitAsync(ct);
        try { return await ReadAsync(berth, ct); }
        finally { berth.Gate.Release(); }
    }

    public async Task<BerthRun?> LaunchAsync(Guid org, Guid project, BerthRequest request, CancellationToken ct)
    {
        var berth = Get(org, project);
        await berth.Gate.WaitAsync(ct);
        try
        {
            var previous = await ReadAsync(berth, ct);
            if (previous?.Launch.Id == request.Launch.Id)
                return previous.Launch == request.Launch && previous.Image == request.Image ? previous : null;
            if (berth.Active || previous?.Status == "Running") return null;

            var run = new BerthRun(request.Launch, request.Image, "Pulling");
            berth.Save(run);
            berth.Active = true;
            _ = ExecuteAsync(berth, run, async deadline =>
            {
                if (previous is not null && await InspectAsync(berth, previous, deadline) is not null)
                    await RequireAsync(["container", "rm", berth.Name(previous)], "Could not remove the previous stopped container.", deadline);
                await RequireAsync(["image", "pull", run.Image], "Could not pull the selected digest from the registry.", deadline);
                berth.Save(run with { Status = "Starting" });
                await RequireAsync(["container", "run", "--detach", "--name", berth.Name(run),
                    "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
                    "--publish", $"127.0.0.1::{run.Launch.ContainerPort}", run.Image], "Could not start the container.", deadline);
                return await InspectAsync(berth, run, deadline) ?? run with { Status = "Failed", Error = "Docker did not return a container." };
            });
            return run;
        }
        finally { berth.Gate.Release(); }
    }

    public async Task<BerthRun?> StopAsync(Guid org, Guid project, Guid launch, CancellationToken ct)
    {
        var berth = Get(org, project);
        await berth.Gate.WaitAsync(ct);
        try
        {
            var run = await ReadAsync(berth, ct);
            if (run?.Launch.Id != launch) return null;
            if (run.Status is "Stopped" or "Stopping" or "Exited") return run;
            if (berth.Active || run.Status != "Running") return null;
            var stopping = run with { Status = "Stopping" };
            berth.Save(stopping);
            berth.Active = true;
            _ = ExecuteAsync(berth, stopping, async deadline =>
            {
                await RequireAsync(["container", "stop", berth.Name(run)], "Could not stop the container.", deadline);
                return stopping with { Status = "Stopped", HostPort = null };
            });
            return stopping;
        }
        finally { berth.Gate.Release(); }
    }

    public async Task<BerthLog?> LogsAsync(Guid org, Guid project, Guid launch, CancellationToken ct)
    {
        var berth = Get(org, project);
        await berth.Gate.WaitAsync(ct);
        try
        {
            var run = berth.Read();
            if (run?.Launch.Id != launch) return null;
            if (await InspectAsync(berth, run, ct) is null) return new("");
            var output = await RequireAsync(["container", "logs", "--tail", "100", berth.Name(run)], "Could not read the container logs.", ct);
            return new((output.Out + output.Error).TrimEnd());
        }
        finally { berth.Gate.Release(); }
    }

    private Berth Get(Guid org, Guid project) =>
        berths.GetOrAdd((org, project), key => new Berth(paths.Project(key.Item1, key.Item2), key.Item1, key.Item2));

    private static async Task<BerthRun?> ReadAsync(Berth berth, CancellationToken ct)
    {
        var run = berth.Read();
        if (run is null || berth.Active) return run;
        var observed = await InspectAsync(berth, run, ct);
        if (observed is not null) return observed;
        return run.Status switch
        {
            "Pulling" or "Starting" or "Running" or "Stopping" => run with
                { Status = "Failed", HostPort = null, Error = "Docker has no container for this launch." },
            _ => run
        };
    }

    private async Task ExecuteAsync(Berth berth, BerthRun run, Func<CancellationToken, Task<BerthRun>> action)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(lifetime.ApplicationStopping);
        deadline.CancelAfter(TimeSpan.FromMinutes(3));
        try { berth.Save(await action(deadline.Token)); }
        catch (Exception error) when (error is InvalidOperationException or IOException or OperationCanceledException or System.ComponentModel.Win32Exception or JsonException)
        {
            logger.LogWarning(error, "Local berth operation {LaunchId} did not complete", run.Launch.Id);
            berth.Save(run with { Status = "Failed", HostPort = null,
                Error = error is OperationCanceledException ? "The Docker operation was interrupted." : error.Message });
        }
        finally
        {
            await berth.Gate.WaitAsync();
            berth.Active = false;
            berth.Gate.Release();
        }
    }

    private static async Task<BerthRun?> InspectAsync(Berth berth, BerthRun run, CancellationToken ct)
    {
        var result = await DockerAsync(["container", "inspect", berth.Name(run)], ct);
        if (!result.Success)
        {
            if (result.Error.Contains("No such container", StringComparison.OrdinalIgnoreCase)) return null;
            throw new InvalidOperationException("Could not read the local Docker runtime.");
        }
        using var json = JsonDocument.Parse(result.Out);
        var container = json.RootElement[0];
        var state = container.GetProperty("State");
        var status = state.GetProperty("Status").GetString();
        if (status == "running")
        {
            int? hostPort = null;
            if (container.GetProperty("NetworkSettings").GetProperty("Ports").TryGetProperty($"{run.Launch.ContainerPort}/tcp", out var ports) &&
                ports.ValueKind == JsonValueKind.Array)
                foreach (var binding in ports.EnumerateArray())
                    if (binding.GetProperty("HostIp").GetString() == "127.0.0.1" &&
                        int.TryParse(binding.GetProperty("HostPort").GetString(), CultureInfo.InvariantCulture, out var port))
                        hostPort = port;
            return run with { Status = "Running", HostPort = hostPort, ExitCode = null, Error = null };
        }
        if (status is "exited" or "dead")
            return run with { Status = run.Status is "Stopped" or "Stopping" ? "Stopped" : "Exited", HostPort = null,
                ExitCode = state.GetProperty("ExitCode").GetInt32(), Error = null };
        return run with { Status = "Failed", HostPort = null, Error = "The container is not running." };
    }

    private static async Task<DockerOutput> RequireAsync(string[] args, string error, CancellationToken ct)
    {
        var output = await DockerAsync(args, ct);
        return output.Success ? output : throw new InvalidOperationException(error);
    }

    private static async Task<DockerOutput> DockerAsync(string[] args, CancellationToken ct)
    {
        var startInfo = new ProcessStartInfo("docker")
            { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var arg in args) startInfo.ArgumentList.Add(arg);
        using var process = Process.Start(startInfo) ?? throw new InvalidOperationException("Could not start Docker.");
        using var cancellation = ct.Register(() =>
        {
            try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
            catch (Exception error) when (error is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        });
        // Inspect is structured JSON. Log output is bounded independently of a container's line length.
        var stdout = args[1] == "logs" ? ReadTailAsync(process.StandardOutput, ct) : process.StandardOutput.ReadToEndAsync(ct);
        var stderr = ReadTailAsync(process.StandardError, ct);
        await process.WaitForExitAsync(ct);
        return new(process.ExitCode == 0, await stdout, await stderr);
    }

    private static async Task<string> ReadTailAsync(StreamReader stream, CancellationToken ct)
    {
        const int limit = 12_000;
        var result = new System.Text.StringBuilder();
        var buffer = new char[2048];
        int read;
        while ((read = await stream.ReadAsync(buffer.AsMemory(), ct)) != 0)
        {
            result.Append(buffer, 0, read);
            if (result.Length > limit) result.Remove(0, result.Length - limit);
        }
        return result.ToString();
    }

    private sealed record DockerOutput(bool Success, string Out, string Error);

    private sealed class Berth(string directory, Guid org, Guid project)
    {
        private readonly string file = Path.Combine(directory, "berth.json");
        public readonly SemaphoreSlim Gate = new(1, 1);
        public bool Active { get; set; }
        public string Name(BerthRun run) => $"packboat-{org:N}-{project:N}-{run.Launch.Id:N}";
        public BerthRun? Read() => File.Exists(file) ? PortalJson.Decode<BerthRun>(File.ReadAllText(file)) : null;
        public void Save(BerthRun run)
        {
            Directory.CreateDirectory(directory);
            var temporary = file + ".tmp";
            File.WriteAllText(temporary, PortalJson.Encode(run));
            File.Move(temporary, file, overwrite: true);
        }
    }
}
