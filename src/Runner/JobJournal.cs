using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

public sealed class JobJournal(ArtifactPaths paths)
{
    private const string Accepted = "accepted.json";
    private const string Result = "result.json";

    internal static string AcceptedFile(string directory) => Path.Combine(directory, Accepted);

    public string DirectoryFor(Guid org, Guid project, Guid op) => paths.Job(org, project, op);

    public async Task<RunnerReply> AcceptAsync(OperationInput input, CancellationToken ct)
    {
        var directory = DirectoryFor(input.OrganizationId, input.ProjectId, input.OperationId);
        Directory.CreateDirectory(directory);
        var accepted = AcceptedFile(directory);
        var serialized = PortalJson.Encode(input);
        await CreateOnceAsync(accepted, serialized, ct);
        if (await File.ReadAllTextAsync(accepted, ct) != serialized)
            throw new InvalidOperationException("The attempt is already assigned to different inputs.");
        return (await ReadAsync(directory, input.OperationId, ct))!;
    }

    public async Task<RunnerReply?> ReadAsync(string directory, Guid operation, CancellationToken ct)
    {
        if (!File.Exists(AcceptedFile(directory))) return null;
        var result = Path.Combine(directory, Result);
        return File.Exists(result)
            ? PortalJson.Decode<RunnerReply>(await File.ReadAllTextAsync(result, ct))
            : new RunnerReply(operation.ToString("N"), File.Exists(Path.Combine(directory, "started.json")) ? "Running" : "Accepted");
    }

    public IEnumerable<string> Pending() =>
        Directory.EnumerateFiles(paths.Root, Accepted, SearchOption.AllDirectories)
            .Where(file => !File.Exists(Path.Combine(Path.GetDirectoryName(file)!, Result)));

    public async Task FinishAsync(string directory, RunnerReply reply, CancellationToken ct) =>
        await CreateOnceAsync(Path.Combine(directory, Result), PortalJson.Encode(reply), ct);

    public static async Task<bool> CreateOnceAsync(string file, string contents, CancellationToken ct)
    {
        var temporary = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await File.WriteAllTextAsync(temporary, contents, ct);
            File.Move(temporary, file, overwrite: false);
            return true;
        }
        catch (IOException) when (File.Exists(file)) { return false; }
        finally { File.Delete(temporary); }
    }
}

public sealed class JobExecutor(JobJournal journal, ImageOperations operations, ILogger<JobExecutor> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(250));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            foreach (var job in journal.Pending())
            {
                stoppingToken.ThrowIfCancellationRequested();
                try { await ExecuteJobAsync(job, stoppingToken); }
                catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogError(exception, "Could not process a runner journal entry.");
                }
            }
        }
    }

    internal async Task ExecuteJobAsync(string file, CancellationToken stoppingToken)
    {
        var input = PortalJson.Decode<OperationInput>(await File.ReadAllTextAsync(file, stoppingToken));
        var directory = Path.GetDirectoryName(file)!;
        var execution = input.OperationId.ToString("N");
        if (!await JobJournal.CreateOnceAsync(Path.Combine(directory, "started.json"),
                PortalJson.Encode(DateTime.UtcNow), stoppingToken))
        {
            await journal.FinishAsync(directory, new RunnerReply(execution, "Failed",
                Error: "The runner restarted during this operation. Request a new plan and attempt."), stoppingToken);
            return;
        }

        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        deadline.CancelAfter(TimeSpan.FromMinutes(15));
        RunnerReply result;
        try
        {
            var output = await operations.ExecuteAsync(input, directory, deadline.Token);
            result = new RunnerReply(execution, "Succeeded", output);
        }
        catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
        {
            logger.LogWarning(exception, "Runner operation {Id} failed.", input.OperationId);
            await File.AppendAllTextAsync(Path.Combine(directory, "build.log"), exception.Message + Environment.NewLine, stoppingToken);
            result = new RunnerReply(execution, "Failed", Error: "The runner operation failed. See its build log.");
        }
        await journal.FinishAsync(directory, result, stoppingToken);
    }
}
