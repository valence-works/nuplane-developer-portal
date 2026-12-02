namespace Nuplane.Portal.Persistence;

public enum CloudOperationKind { Registry, Deployment }
public enum CloudOperationStatus { PreviewQueued, ReadyToApply, ApplyQueued, DeployQueued, Succeeded, Failed, Discarded }

public sealed class CloudOperation
{
    public Guid Id { get; init; }
    public Guid OrganizationId { get; init; }
    public Guid ConnectionId { get; init; }
    public required string ScopeHash { get; init; }
    public CloudOperationKind Kind { get; init; }
    public CloudOperationStatus Status { get; set; }
    public required string Target { get; init; }
    public string? ActiveTarget { get; set; }
    public required string Input { get; init; }
    public required string Actor { get; init; }
    public DateTime RequestedUtc { get; init; }
    public DateTime? CompletedUtc { get; set; }
    public Guid? LeaseId { get; set; }
    public DateTime? LeaseUntilUtc { get; set; }
    public string? Plan { get; set; }
    public string? Result { get; set; }
    public string? Error { get; set; }
}

public sealed record RegistryProvisionInput(string Name, string RegistryName);
public sealed record CloudPreview(IReadOnlyDictionary<string, int> Changes);
public sealed record RegistryProvisionResult(string Host, string ResourceId);
public sealed record DeploymentInput(Guid ProjectId, Guid PublicationId, Guid RegistryId, string Image, string Digest, string? PreviousVersion = null, string? PreviousRevision = null);
public sealed record DeploymentResult(string Revision, string Image);
