namespace Nuplane.Portal.Persistence;

// Curated, upstream-tested identity. A template is never a grant on another tag or repository.
public static class OrchardTemplate
{
    public const string Id = "orchard-core";
    public const string Name = "Orchard Core CMS";
    public const string Version = "3.0.1";
    public const string Platform = "linux/amd64";
    public const string SourceDigest = "sha256:2085462dbeb1f77dc7e4425f3ed711c1328395ee1cde1ef32fc71ce7ed2931cf";
    public const string Digest = "sha256:e07ef83b08db727bcfb024b9ed5a1f3650c0146835498a29206fa5a0c89756d2";
    public const string MountPath = "/app/App_Data";
    public const string Database = "SQLite";
    public const string DatabasePath = MountPath + "/Sites/Default/OrchardCore.db";
    public const string Recipe = "Blog";
    public const string ReadinessPath = "/health/live";
    public static readonly OciSource Source = new(Id, Name, "docker.io", "orchardproject/orchardcore-cms-linux");
    public static string VolumeName(Guid org) => $"packboat-{org:N}-orchard-data";
    public static OrchardBinding Bind(Guid org, Guid volumeId, string storageState) =>
        new(Id, Version, VolumeName(org), volumeId, MountPath, storageState, Database, DatabasePath, Recipe, ReadinessPath);

    public static bool MatchesArtifact(OciArtifact image) => image.SourceId == Id && image.Registry == Source.Registry && image.Repository == Source.Namespace &&
        image.Reference == Version && image.SourceDigest == SourceDigest && image.Digest == Digest && image.Platform == Platform && image.Verification == "Unknown";
    public static bool Matches(Guid org, BerthLaunch launch) => launch.ContainerPort == 80 && launch.AppPath == "/" &&
        launch.Source is { Ticket: null, Template: { } binding } image && MatchesArtifact(image) && binding.VolumeId != Guid.Empty &&
        binding.StorageState is "New" or "Retained" && binding == Bind(org, binding.VolumeId, binding.StorageState);
}

public sealed record OrchardBinding(string Id, string Version, string VolumeName, Guid VolumeId, string MountPath, string StorageState,
    string Database, string DatabasePath, string Recipe, string ReadinessPath);
public sealed record OrchardStorage(string State, Guid? VolumeId);
public sealed record OrchardTarget(string Platform, OrchardStorage Storage);
