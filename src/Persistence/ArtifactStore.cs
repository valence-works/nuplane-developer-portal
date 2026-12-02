using Azure;
using Azure.Core;
using Azure.Identity;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Sas;
using Microsoft.Extensions.Configuration;

namespace Nuplane.Portal.Persistence;

public abstract class ArtifactStore
{
    public abstract Task PutPackageAsync(Guid org, Guid project, Guid id, Stream package, CancellationToken ct);
    public abstract Task<Stream> OpenPackageAsync(Guid org, Guid project, Guid id, CancellationToken ct);
    public abstract Task DeletePackageAsync(Guid org, Guid project, Guid id, CancellationToken ct);
    public abstract Task<Stream?> OpenAsync(Guid org, Guid project, Guid operation, string file, CancellationToken ct);

    public abstract Task StorePublicationResultAsync(Guid org, Guid project, Guid operation, RunnerReply reply, CancellationToken ct);

    public static string PackageKey(Guid org, Guid project, Guid id) => $"{org:N}/{project:N}/packages/{id:N}.nupkg";
    public static string JobKey(Guid org, Guid project, Guid operation, string file) => $"{org:N}/{project:N}/jobs/{operation:N}/{file}";
}

public sealed class FileArtifactStore(ArtifactPaths paths) : ArtifactStore
{
    public override Task<Stream> OpenPackageAsync(Guid org, Guid project, Guid id, CancellationToken ct) =>
        Task.FromResult<Stream>(File.OpenRead(paths.Upload(org, project, id)));

    public override async Task PutPackageAsync(Guid org, Guid project, Guid id, Stream package, CancellationToken ct)
    {
        var file = paths.Upload(org, project, id);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        await using var destination = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None, 8192, useAsync: true);
        await package.CopyToAsync(destination, ct);
    }

    public override Task DeletePackageAsync(Guid org, Guid project, Guid id, CancellationToken ct)
    {
        File.Delete(paths.Upload(org, project, id));
        return Task.CompletedTask;
    }

    public override async Task StorePublicationResultAsync(Guid org, Guid project, Guid operation, RunnerReply reply, CancellationToken ct)
    {
        var job = paths.Job(org, project, operation);
        Directory.CreateDirectory(job);
        var temporary = Path.Combine(job, $"publication-{Guid.NewGuid():N}.json");
        var destination = Path.Combine(job, "result.json");
        try
        {
            await File.WriteAllTextAsync(temporary, PortalJson.Encode(reply), ct);
            try { File.Move(temporary, destination); }
            catch (IOException) when (File.Exists(destination)) { }
        }
        finally { File.Delete(temporary); }
    }

    public override Task<Stream?> OpenAsync(Guid org, Guid project, Guid operation, string file, CancellationToken ct)
    {
        try
        {
            var path = Path.Combine(paths.Job(org, project, operation), file);
            return Task.FromResult<Stream?>(new FileStream(path, FileMode.Open, FileAccess.Read,
                FileShare.ReadWrite | FileShare.Delete, 8192, useAsync: true));
        }
        catch (FileNotFoundException) { return Task.FromResult<Stream?>(null); }
        catch (DirectoryNotFoundException) { return Task.FromResult<Stream?>(null); }
    }
}

public sealed class AzureArtifactStore(BlobServiceClient service) : ArtifactStore
{
    public BlobClient Package(Guid org, Guid project, Guid id) => service.GetBlobContainerClient("packages")
        .GetBlobClient(PackageKey(org, project, id));
    public BlobClient Job(Guid org, Guid project, Guid operation, string file) =>
        Artifact(JobKey(org, project, operation, file));
    public BlobClient Artifact(string key) => service.GetBlobContainerClient("build-artifacts").GetBlobClient(key);

    public override async Task PutPackageAsync(Guid org, Guid project, Guid id, Stream package, CancellationToken ct) =>
        await Package(org, project, id).UploadAsync(package, overwrite: false, cancellationToken: ct);

    public override Task<Stream> OpenPackageAsync(Guid org, Guid project, Guid id, CancellationToken ct) =>
        Package(org, project, id).OpenReadAsync(new BlobOpenReadOptions(false) { BufferSize = 64 * 1024 }, ct);

    public override async Task DeletePackageAsync(Guid org, Guid project, Guid id, CancellationToken ct) =>
        await Package(org, project, id).DeleteIfExistsAsync(cancellationToken: ct);

    public override async Task StorePublicationResultAsync(Guid org, Guid project, Guid operation, RunnerReply reply, CancellationToken ct)
    {
        try
        {
            await Job(org, project, operation, "result.json").UploadAsync(
                BinaryData.FromObjectAsJson(reply, PortalJson.Options), overwrite: false, cancellationToken: ct);
        }
        catch (RequestFailedException error) when (error.Status is 409 or 412) { }
    }

    public override async Task<Stream?> OpenAsync(Guid org, Guid project, Guid operation, string file, CancellationToken ct)
    {
        try
        {
            return await Job(org, project, operation, file).OpenReadAsync(new BlobOpenReadOptions(true), ct);
        }
        catch (RequestFailedException error) when (error.Status == 404) { return null; }
    }

    public async Task<UserDelegationKey> DelegateAsync(DateTimeOffset expiry, CancellationToken ct) =>
        (await service.GetUserDelegationKeyAsync(DateTimeOffset.UtcNow.AddMinutes(-5), expiry, ct)).Value;

    public Uri Delegate(BlobClient blob, UserDelegationKey key, DateTimeOffset expiry, BlobSasPermissions permissions)
    {
        var sas = new BlobSasBuilder(permissions, expiry)
        {
            BlobContainerName = blob.BlobContainerName,
            BlobName = blob.Name,
            Resource = "b",
            Protocol = SasProtocol.Https
        };
        return new BlobUriBuilder(blob.Uri) { Sas = sas.ToSasQueryParameters(key, service.AccountName) }.ToUri();
    }

    public static TokenCredential ManagedIdentity(IConfiguration config, string setting = "Azure:IdentityClientId") =>
        config[setting] is { Length: > 0 } clientId
            ? new ManagedIdentityCredential(ManagedIdentityId.FromUserAssignedClientId(clientId))
            : new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned);
}
