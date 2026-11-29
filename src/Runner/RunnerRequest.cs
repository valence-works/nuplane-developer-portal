using System.Text.RegularExpressions;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

internal static partial class RunnerRequest
{
    public static bool IsValid(OperationInput input) =>
        input.OrganizationId != Guid.Empty && input.ProjectId != Guid.Empty && input.OperationId != Guid.Empty &&
        input.PackageId != Guid.Empty && Enum.IsDefined(input.Kind) && input.ParentId != Guid.Empty &&
        (input.Kind == OperationKind.Plan) == (input.ParentId is null) &&
        input.Platform is "linux/amd64" or "linux/arm64" &&
        input.NuGetId is { } packageId && PackageIdPattern().IsMatch(packageId) &&
        input.Version is { } version && VersionPattern().IsMatch(version);

    [GeneratedRegex(@"\A[a-z0-9_][a-z0-9_.-]{0,99}\z")]
    private static partial Regex PackageIdPattern();

    [GeneratedRegex(@"\A[0-9][a-z0-9.-]{0,99}\z")]
    private static partial Regex VersionPattern();
}
