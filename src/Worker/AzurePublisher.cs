using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using Azure.Core;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

internal sealed partial class AzurePublisher(HttpClient http, AzureArtifactStore artifacts, IConfiguration configuration)
{
    private static readonly TokenRequestContext RegistryScope = new(["https://containerregistry.azure.net/.default"]);
    private readonly TokenCredential credential = AzureArtifactStore.ManagedIdentity(configuration, "Azure:PublisherIdentityClientId");
    private readonly string registry = ValidHost(configuration["Azure:RegistryHost"]);
    private readonly string tenant = configuration["Azure:TenantId"] ?? throw new InvalidOperationException("Set Azure:TenantId.");
    private const string EntraUser = "00000000-0000-0000-0000-000000000000";

    public async Task<RunnerReply> PublishAsync(OperationInput input, CancellationToken ct)
    {
        var execution = input.OperationId.ToString("N");
        var result = artifacts.Job(input.OrganizationId, input.ProjectId, input.OperationId, "result.json");
        if (await result.ExistsAsync(ct))
        {
            var previous = (await result.DownloadContentAsync(ct)).Value.Content.ToObjectFromJson<RunnerReply>(PortalJson.Options);
            return previous?.ExecutionId == execution ? previous : throw new InvalidDataException("Unexpected publication identity.");
        }

        var directory = Directory.CreateTempSubdirectory("nuplane-publish-");
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(directory.FullName, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        try
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            deadline.CancelAfter(TimeSpan.FromMinutes(12));
            var token = deadline.Token;
            var authFile = Path.Combine(directory.FullName, "auth.json");
            var refresh = await RegistryTokenAsync(token);
            await RequireSkopeoAsync(["login", "--authfile", authFile, "--username", EntraUser, "--password-stdin", registry], refresh, token);
            var build = input.ParentId!.Value;
            var repository = $"{registry}/nuplane/builds/{input.OrganizationId:N}/{input.ProjectId:N}";
            var tag = $"docker://{repository}:candidate-{build:N}";
            // A replay adopts the immutable candidate tag if a previous publisher completed the registry push.
            var (inspected, output) = await SkopeoAsync(["inspect", "--authfile", authFile, "--format", "{{.Digest}}", tag], null, token);
            var digest = output.Trim();
            if (inspected != 0 || !DigestPattern().IsMatch(digest))
            {
                var archive = Path.Combine(directory.FullName, "image.tar");
                var digestFile = Path.Combine(directory.FullName, "digest.txt");
                await artifacts.Job(input.OrganizationId, input.ProjectId, build, "verified-image.tar").DownloadToAsync(archive, token);
                await RequireSkopeoAsync(["copy", "--dest-authfile", authFile, "--digestfile", digestFile, "docker-archive:" + archive, tag], null, token);
                digest = (await File.ReadAllTextAsync(digestFile, token)).Trim();
            }
            if (!DigestPattern().IsMatch(digest)) throw new InvalidDataException("ACR returned an invalid manifest digest.");
            var reply = new RunnerReply(execution, "Succeeded", new OperationResult(Image: repository + "@" + digest, Digest: digest),
                Stage: ExecutionStage.PublishingImage);
            await result.UploadAsync(BinaryData.FromObjectAsJson(reply, PortalJson.Options), overwrite: true, cancellationToken: ct);
            return reply;
        }
        finally { directory.Delete(recursive: true); }
    }

    private async Task<string> RegistryTokenAsync(CancellationToken ct)
    {
        var token = await credential.GetTokenAsync(RegistryScope, ct);
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "access_token", ["service"] = registry, ["tenant"] = tenant, ["access_token"] = token.Token
        });
        using var response = await http.PostAsync(new Uri($"https://{registry}/oauth2/exchange"), form, ct);
        response.EnsureSuccessStatusCode();
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        return json.RootElement.GetProperty("refresh_token").GetString() ?? throw new InvalidDataException("ACR returned no token.");
    }

    private static async Task RequireSkopeoAsync(string[] arguments, string? stdin, CancellationToken ct)
    {
        var (exit, _) = await SkopeoAsync(arguments, stdin, ct);
        if (exit != 0) throw new InvalidOperationException($"The private registry {arguments[0]} operation failed.");
    }

    private static async Task<(int Exit, string Output)> SkopeoAsync(string[] arguments, string? stdin, CancellationToken ct)
    {
        var info = new ProcessStartInfo("skopeo")
        {
            UseShellExecute = false, RedirectStandardInput = stdin is not null,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (var argument in arguments) info.ArgumentList.Add(argument);
        using var process = Process.Start(info) ?? throw new InvalidOperationException("Could not start skopeo.");
        using var cancellation = ct.Register(() =>
        {
            try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
            catch (InvalidOperationException) { }
        });
        var output = process.StandardOutput.ReadToEndAsync(ct);
        var error = process.StandardError.ReadToEndAsync(ct);
        if (stdin is not null)
        {
            await process.StandardInput.WriteLineAsync(stdin.AsMemory(), ct);
            process.StandardInput.Close();
        }
        await process.WaitForExitAsync(ct);
        await error; // Don't propagate process text that may contain registry connection details.
        return (process.ExitCode, await output);
    }

    private static string ValidHost(string? host) => host is not null && HostPattern().IsMatch(host)
        ? host : throw new InvalidOperationException("Set Azure:RegistryHost to an Azure Container Registry hostname.");

    [GeneratedRegex(@"\A[a-z0-9]{5,50}\.azurecr\.io\z")]
    private static partial Regex HostPattern();
    [GeneratedRegex(@"\Asha256:[a-f0-9]{64}\z")]
    private static partial Regex DigestPattern();
}
