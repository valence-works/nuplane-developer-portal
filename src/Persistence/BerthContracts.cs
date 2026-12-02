namespace Nuplane.Portal.Persistence;

public sealed record BerthLaunch(Guid Id, Guid PublicationId, int ContainerPort, string AppPath)
{
    public bool IsValid() => Id != Guid.Empty && PublicationId != Guid.Empty && ContainerPort is >= 1 and <= 65535 &&
        AppPath is { Length: > 0 and <= 300 } && AppPath.StartsWith('/') && !AppPath.StartsWith("//", StringComparison.Ordinal) &&
        !AppPath.Contains('\\') && !AppPath.Any(char.IsControl);
}

public sealed record BerthRequest(BerthLaunch Launch, string Image);
public sealed record BerthRun(BerthLaunch Launch, string Image, string Status, int? HostPort = null, int? ExitCode = null, string? Error = null, string? ContainerId = null, string? Health = null, string? FinishedAt = null, string? ContainerName = null);
public sealed record BerthState(bool Enabled, bool CanManage, BerthRun? Run, bool CanLaunchHere = false);
public sealed record BerthLaunchRecord(bool IsLatest, BerthRun Run);
public sealed record BerthLog(string Text);
