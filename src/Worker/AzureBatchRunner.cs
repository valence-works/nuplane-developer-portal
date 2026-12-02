using System.Data;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Azure.Core;
using Azure.Storage.Sas;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

internal sealed class AzureBatchRunner(HttpClient http, TokenCredential credential, AzureArtifactStore artifacts,
    IConfiguration configuration, PortalDb db, PlanFeedGrants grants) : IRunnerClient
{
    private const string Api = "?api-version=2025-06-01";
    private const string TaskId = "run";
    private static readonly MediaTypeHeaderValue BatchJson = MediaTypeHeaderValue.Parse("application/json; odata=minimalmetadata");
    private static readonly TokenRequestContext TokenScope = new(["https://batch.core.windows.net//.default"]);
    private readonly string runnerPrefix = configuration["Azure:RunnerBundlePrefix"]
        ?? throw new InvalidOperationException("Set Azure:RunnerBundlePrefix to the staged runner version.");
    private readonly string runnerSha = configuration["Azure:RunnerArchiveSha256"]
        ?? throw new InvalidOperationException("Set Azure:RunnerArchiveSha256.");
    private readonly string vmSize = configuration["Azure:BatchVmSize"] ?? "Standard_D4ds_v5";
    private readonly bool singlePool = configuration.GetValue<bool>("Azure:WaitForPlanPoolRelease");

    public Task<RunnerReply> CreateOrGetAsync(OperationInput input, CancellationToken ct) =>
        input.Kind == OperationKind.Publish || singlePool
            ? Task.FromResult(new RunnerReply(input.OperationId.ToString("N"), "Accepted"))
            : SubmitAsync(input, ct);

    private async Task<RunnerReply> SubmitAsync(OperationInput input, CancellationToken ct)
    {
        var execution = input.OperationId.ToString("N");
        using var present = await SendAsync(HttpMethod.Get, "jobs/" + execution, null, ct);
        if (present.IsSuccessStatusCode) return new RunnerReply(execution, "Accepted");
        if (present.StatusCode != HttpStatusCode.NotFound) Raise(present);
        if (input.Platform != "linux/amd64") throw new InvalidOperationException("The Azure runner uses linux/amd64.");

        var expiry = DateTimeOffset.UtcNow.AddHours(2);
        var delegation = await artifacts.DelegateAsync(expiry, ct);
        var org = input.OrganizationId;
        var project = input.ProjectId;
        var operation = input.OperationId;
        var source = input.Kind == OperationKind.Plan ? artifacts.Package(org, project, input.PackageId)
            : artifacts.Job(org, project, input.ParentId!.Value, "inputs.zip");
        string WriteUrl(string name, BlobSasPermissions permissions = BlobSasPermissions.Create | BlobSasPermissions.Write) =>
            artifacts.Delegate(artifacts.Job(org, project, operation, name), delegation, expiry, permissions).AbsoluteUri;
        var environment = new Dictionary<string, string>
        {
            ["NU_JOB"] = Convert.ToBase64String(Encoding.UTF8.GetBytes(PortalJson.Encode(grants.Attach(input)))),
            ["NU_RUNNER_SHA"] = runnerSha,
            ["NU_CLAIM_URL"] = WriteUrl("started", BlobSasPermissions.Create),
            ["NU_STAGE_URL"] = WriteUrl("stage.json"),
            ["NU_LOG_URL"] = WriteUrl("build.log"),
            ["NU_RESULT_URL"] = WriteUrl("result.json"),
            ["NU_OUTPUT_URL"] = WriteUrl(input.Kind == OperationKind.Plan ? "inputs.zip" : "verified-image.tar")
        };
        var files = new List<object>
        {
            new { httpUrl = ReadUrl(artifacts.Artifact(runnerPrefix + "/batch-task.sh")), filePath = "batch-task.sh" },
            new { httpUrl = ReadUrl(artifacts.Artifact(runnerPrefix + "/runner.tar")), filePath = "runner.tar" },
            new { httpUrl = ReadUrl(source), filePath = "source" }
        };
        if (input.Kind == OperationKind.Plan)
            foreach (var package in input.AdditionalPackages ?? [])
                files.Add(new { httpUrl = ReadUrl(artifacts.Package(org, project, package.PackageId)),
                    filePath = $"workspace/{org:N}/{project:N}/packages/{package.PackageId:N}.nupkg" });
        if (input.Kind == OperationKind.Plan && input.Automatic is { } automatic)
            files.Add(new { httpUrl = ReadUrl(artifacts.Job(org, project, automatic.BaselinePlanId, "inputs.zip")), filePath = "baseline.zip" });
        var job = new
        {
            id = execution,
            constraints = new { maxWallClockTime = "PT90M", maxTaskRetryCount = 0 },
            jobManagerTask = new
            {
                id = TaskId,
                commandLine = "/bin/bash batch-task.sh",
                killJobOnCompletion = true,
                runExclusive = true,
                requiredSlots = 1,
                constraints = new { maxWallClockTime = "PT35M", maxTaskRetryCount = 0 },
                userIdentity = new { autoUser = new { scope = "task", elevationLevel = "admin" } },
                resourceFiles = files,
                environmentSettings = environment.Select(pair => new { name = pair.Key, value = pair.Value }).ToArray()
            },
            poolInfo = new
            {
                autoPoolSpecification = new
                {
                    poolLifetimeOption = "job",
                    keepAlive = false,
                    pool = new
                    {
                        vmSize,
                        targetDedicatedNodes = 1,
                        taskSlotsPerNode = 1,
                        virtualMachineConfiguration = new
                        {
                            // The manager task runs on the VM host and uses the image's Docker daemon.
                            imageReference = new { publisher = "microsoft-dsvm", offer = "ubuntu-hpc", sku = "2404", version = "latest" },
                            nodeAgentSKUId = "batch.node.ubuntu 24.04"
                        }
                    }
                }
            }
        };
        using var response = await SendAsync(HttpMethod.Post, "jobs", job, ct);
        if (response.StatusCode == HttpStatusCode.Conflict)
        {
            using var existing = await SendAsync(HttpMethod.Get, "jobs/" + execution, null, ct);
            if (!existing.IsSuccessStatusCode) return await RejectAsync(response, input, ct);
        }
        else if (!response.IsSuccessStatusCode) return await RejectAsync(response, input, ct);
        return new RunnerReply(execution, "Accepted");

        string ReadUrl(Azure.Storage.Blobs.BlobClient blob) => artifacts.Delegate(blob, delegation, expiry, BlobSasPermissions.Read).AbsoluteUri;
    }

    public async Task<RunnerReply> GetAsync(Operation operation, CancellationToken ct)
    {
        var execution = operation.Id.ToString("N");
        var result = await ReadResultAsync(operation, ct);
        if (result is not null) return result;
        if (operation.Kind == OperationKind.Publish) return new RunnerReply(execution, "Running", Stage: ExecutionStage.PublishingImage);

        using var task = await SendAsync(HttpMethod.Get, $"jobs/{execution}/tasks/{TaskId}", null, ct);
        if (task.StatusCode == HttpStatusCode.NotFound)
            return await GetJobStateAsync(operation, taskCompleted: false, ct);
        if (!task.IsSuccessStatusCode) Raise(task);
        var state = await StateAsync(task, ct);
        // The task writes its result after the artifact transfer and before it exits.
        if (state == "completed")
            return await ReadResultAsync(operation, ct) ?? await GetJobStateAsync(operation, taskCompleted: true, ct);
        // A failed auto pool can leave its manager task active even after the job completes.
        if (state != "running") return await GetJobStateAsync(operation, taskCompleted: false, ct);
        await using var stage = await artifacts.OpenAsync(operation.OrganizationId, operation.ProjectId, operation.Id, "stage.json", ct);
        return new RunnerReply(execution, "Running", Stage: stage is null ? null
            : await JsonSerializer.DeserializeAsync<ExecutionStage>(stage, PortalJson.Options, ct));
    }

    private async Task<RunnerReply> GetJobStateAsync(Operation operation, bool taskCompleted, CancellationToken ct)
    {
        var execution = operation.Id.ToString("N");
        using var job = await SendAsync(HttpMethod.Get, "jobs/" + execution, null, ct);
        if (job.StatusCode == HttpStatusCode.NotFound)
        {
            // A pending operation keeps its ID across worker restarts and retries.
            if (singlePool) return await TryAdmitAsync(operation, ct);
            return Failed(execution);
        }
        if (!job.IsSuccessStatusCode) Raise(job);
        using var json = await JsonDocument.ParseAsync(await job.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        var state = json.RootElement;
        if (state.GetProperty("state").GetString() != "completed")
            return taskCompleted ? Failed(execution) : new RunnerReply(execution, "Accepted");
        if (state.TryGetProperty("executionInfo", out var info) && info.TryGetProperty("schedulingError", out var error))
            return Failure(execution, ErrorCode(error));
        return Failed(execution);
    }

    private async Task<RunnerReply> TryAdmitAsync(Operation operation, CancellationToken ct)
    {
        var execution = operation.Id.ToString("N");
        // The lock spans the check and submission so overlapping worker revisions cannot reserve the same slot.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = """
            DECLARE @result int;
            EXEC @result = sp_getapplock @Resource = @scope, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 0;
            SELECT @result;
            """;
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@scope";
        parameter.DbType = DbType.String;
        parameter.Value = "nuplane/batch-admission/" + http.BaseAddress!.Host;
        command.Parameters.Add(parameter);
        var lockResult = (int)(await command.ExecuteScalarAsync(ct) ?? -1);
        if (lockResult < 0 || await HasBatchItemsAsync("jobs", "&maxresults=1&$select=id&$filter=state%20ne%20%27completed%27", ct) ||
            await HasBatchItemsAsync("pools", "&maxresults=1&$select=id", ct))
            return new RunnerReply(execution, "Accepted");

        var input = PortalJson.Decode<OperationInput>(operation.InputJson);
        if (input.OrganizationId != operation.OrganizationId || input.ProjectId != operation.ProjectId ||
            input.OperationId != operation.Id || input.Kind != operation.Kind)
            throw new InvalidDataException("Operation inputs do not match their tenant scope.");
        var result = await SubmitAsync(input, ct);
        await transaction.CommitAsync(ct);
        return result;
    }

    private async Task<bool> HasBatchItemsAsync(string path, string query, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, path, null, ct, query);
        if (!response.IsSuccessStatusCode) Raise(response);
        using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        return body.RootElement.GetProperty("value").GetArrayLength() > 0;
    }

    private async Task<RunnerReply?> ReadResultAsync(Operation operation, CancellationToken ct)
    {
        await using var stream = await artifacts.OpenAsync(operation.OrganizationId, operation.ProjectId, operation.Id, "result.json", ct);
        if (stream is null) return null;
        var result = await JsonSerializer.DeserializeAsync<RunnerReply>(stream, PortalJson.Options, ct);
        return result?.ExecutionId == operation.Id.ToString("N") ? result : throw new InvalidDataException("Unexpected result identity.");
    }

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body, CancellationToken ct, string query = "")
    {
        using var request = new HttpRequestMessage(method, path + Api + query);
        var token = await credential.GetTokenAsync(TokenScope, ct);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        if (body is not null) request.Content = JsonContent.Create(body, BatchJson, PortalJson.Options);
        return await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
    }

    private static async Task<string?> StateAsync(HttpResponseMessage response, CancellationToken ct)
    {
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        return json.RootElement.GetProperty("state").GetString();
    }

    private async Task<RunnerReply> RejectAsync(HttpResponseMessage response, OperationInput input, CancellationToken ct)
    {
        if (response.StatusCode is not (HttpStatusCode.BadRequest or HttpStatusCode.Conflict or HttpStatusCode.Forbidden)) Raise(response);
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        var reply = Failure(input.OperationId.ToString("N"), ErrorCode(json.RootElement));
        await artifacts.Job(input.OrganizationId, input.ProjectId, input.OperationId, "result.json")
            .UploadAsync(BinaryData.FromObjectAsJson(reply, PortalJson.Options), overwrite: true, cancellationToken: ct);
        return reply;
    }

    private static string? ErrorCode(JsonElement obj)
    {
        if (obj.ValueKind != JsonValueKind.Object) return null;
        if (obj.TryGetProperty("error", out var error)) obj = error;
        return obj.TryGetProperty("code", out var code) && code.ValueKind == JsonValueKind.String ? code.GetString() : null;
    }

    private static RunnerReply Failure(string execution, string? code) => code?.Contains("Quota", StringComparison.OrdinalIgnoreCase) == true
        ? new RunnerReply(execution, "Failed", Error: "Azure Batch could not schedule a build pool because its quota was reached.")
        : Failed(execution);

    private static void Raise(HttpResponseMessage response) => throw new HttpRequestException(
        $"Azure Batch rejected the request with HTTP {(int)response.StatusCode}.", null, response.StatusCode);

    private static RunnerReply Failed(string execution) => new(execution, "Failed", Error: "Azure Batch finished without a complete verified result. Review the build log and Batch task diagnostics.");
}
