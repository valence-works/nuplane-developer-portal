using Microsoft.EntityFrameworkCore;

namespace Nuplane.Portal.Persistence;

public static class DeploymentPublication
{
    // Both approval and the durable worker enforce the scoped successful build/publication chain.
    public static async Task<string?> FindAsync(PortalDb db, ImageProject project, ReleaseDestination destination, Guid id, CancellationToken ct)
    {
        var scoped = db.Operations.AsNoTracking().Where(row => row.OrganizationId == project.OrganizationId &&
            row.ProjectId == project.Id && row.Status == OperationStatus.Succeeded);
        var publication = await (from publish in scoped join build in scoped on publish.ParentId equals (Guid?)build.Id
            where publish.Id == id && publish.Kind == OperationKind.Publish && build.Kind == OperationKind.Build &&
                publish.PackageId == build.PackageId && publish.CompletedUtc != null
            select new { publish.InputJson, publish.ResultJson }).SingleOrDefaultAsync(ct);
        if (publication?.ResultJson is null) return null;
        var frozen = PortalJson.Decode<OperationInput>(publication.InputJson).Destination;
        var result = PortalJson.Decode<OperationResult>(publication.ResultJson);
        return frozen?.RegistryId == destination.RegistryId && frozen?.Host == destination.Host && frozen.Repository == destination.Repository &&
            ContainerRegistryReleases.IsDigest(result.Digest) && result.Image == $"{destination.Image}@{result.Digest}" ? result.Image : null;
    }
}
