using System.Text.Json;

namespace Nuplane.Portal.Persistence;

public record DispatchOperation(Guid OrganizationId, Guid ProjectId, Guid OperationId);

public sealed record OperationInput(
    Guid OrganizationId, Guid ProjectId, Guid OperationId, Guid PackageId, OperationKind Kind,
    Guid? ParentId, string NuGetId, string Version, string Sha512,
    string BaseImage, string ShellSettings, string Platform, string? SourceFeed = null,
    int ProjectRevision = 0, PublicationTarget? Destination = null, Guid? DependencyFeedId = null,
    RunnerFeedAccess? FeedAccess = null, AutomaticBuild? Automatic = null,
    ProfilePackage[]? AdditionalPackages = null, Guid[]? AdditionalFeedIds = null, string? ProjectSettingsHash = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    bool PublicationDeferred = false,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    int? PublicationRevision = null)
{
    public ProfilePackage[] DirectPackages() =>
        [new(PackageId, NuGetId, Version, Sha512, SourceFeed), .. AdditionalPackages ?? []];
}

public sealed record ProfilePackage(Guid PackageId, string NuGetId, string Version, string Sha512, string? SourceFeed);

public sealed record AutomaticBuild(Guid BaselineBuildId, Guid BaselinePlanId, int WatchRevision);
public sealed record DependencyChange(string PackageId, string? PreviousVersion, string? ProposedVersion, bool ArchiveChanged);

public sealed record PublicationTarget(Guid RegistryId, string Host, string Repository, bool Managed = false);
public sealed record RunnerFeedAccess(Uri Endpoint, string Grant);

public static partial class PackageIdentity
{
    public const int DependencyArchiveLimit = 64 * 1024 * 1024;
    public static bool IsId(string id) => IdPattern().IsMatch(id);
    public static bool IsVersion(string version) => VersionPattern().IsMatch(version);

    [System.Text.RegularExpressions.GeneratedRegex(@"\A[a-z0-9_][a-z0-9_.-]{0,99}\z")]
    private static partial System.Text.RegularExpressions.Regex IdPattern();
    [System.Text.RegularExpressions.GeneratedRegex(@"\A[0-9][a-z0-9.-]{0,99}\z")]
    private static partial System.Text.RegularExpressions.Regex VersionPattern();
}

public sealed record RunnerReply(string ExecutionId, string State, OperationResult? Result = null, string? Error = null, ExecutionStage? Stage = null);
public sealed record PackageRoute(string Feature, string Method, string Path, string? PackageId = null);
public sealed record OperationResult(JsonElement? Plan = null, string? Image = null, string? Digest = null, string? Destination = null,
    int? ProjectRevision = null, string? AutomaticReviewReason = null, IReadOnlyList<DependencyChange>? DependencyChanges = null, IReadOnlyList<PackageRoute>? DeclaredRoutes = null);

public static class PortalJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
    public static string Encode<T>(T value) => JsonSerializer.Serialize(value, Options);
    public static T Decode<T>(string value) =>
        JsonSerializer.Deserialize<T>(value, Options) ?? throw new InvalidDataException("Missing operation data.");
}

public sealed class ArtifactPaths
{
    public ArtifactPaths(string root)
    {
        Root = Path.GetFullPath(root);
        Directory.CreateDirectory(Root);
    }

    public string Root { get; }
    public string Project(Guid org, Guid project) => Path.Combine(Root, org.ToString("N"), project.ToString("N"));
    public string Upload(Guid org, Guid project, Guid id) => Path.Combine(Project(org, project), "packages", id.ToString("N") + ".nupkg");
    public string Job(Guid org, Guid project, Guid id) => Path.Combine(Project(org, project), "jobs", id.ToString("N"));
}
