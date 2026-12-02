using Microsoft.Data.SqlClient;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class CloudEndpoints
{
    public static void MapCloudRegistries(this RouteGroupBuilder workspace)
    {
        var cloud = workspace.MapGroup("/registry-provisioning").AddEndpointFilter(NoStoreAsync);
        cloud.MapGet("", ReadRegistriesAsync);
        cloud.MapPost("", RequestRegistryAsync);
        cloud.MapPost("/{id:guid}/apply", ApplyRegistryAsync);
        cloud.MapPost("/{id:guid}/discard", DiscardRegistryAsync);
    }

    public static void MapDeployments(this RouteGroupBuilder project)
    {
        var deployments = project.MapGroup("/deployments").AddEndpointFilter(NoStoreAsync);
        deployments.MapGet("", ReadDeploymentsAsync);
        deployments.MapPost("", RequestDeploymentAsync);
    }

    private static async Task<IResult> ReadRegistriesAsync(Guid org, Guid? resource, PortalDb db, CloudConnections connections, CancellationToken ct)
    {
        var allowed = connections.ForOrganization(org).ToDictionary(connection => connection.Id);
        var query = Operations(db, org, CloudOperationKind.Registry);
        if (resource is not null) query = query.Where(job => job.Id == resource);
        var operations = await query.Take(50).ToListAsync(ct);
        var readyIds = operations.Where(job => job.Status == CloudOperationStatus.Succeeded).Select(job => job.Id).ToArray();
        var resources = await db.Resources.AsNoTracking().Where(row => row.OrganizationId == org && readyIds.Contains(row.Id))
            .ToListAsync(ct);
        return Results.Ok(new
        {
            Connections = allowed.Values.Select(connection => new
            {
                connection.Id, connection.Name, connection.Provider, connection.Scope.Account, connection.Scope.Group,
                connection.Scope.Region, App = connection.Scope.DeploymentTarget?.Name
            }),
            Operations = operations.Select(job =>
            {
                var input = PortalJson.Decode<RegistryProvisionInput>(job.Input);
                var target = allowed.GetValueOrDefault(job.ConnectionId)?.Scope.RegistryTarget(input.RegistryName);
                var changed = allowed.GetValueOrDefault(job.ConnectionId)?.ScopeHash != job.ScopeHash;
                return new
                {
                    job.Id, job.ConnectionId, job.Target, Status = job.Status.ToString(), job.Error, job.Actor,
                    Input = input, ScopeChanged = changed, Description = changed ? null : target?.Description, Host = changed ? null : target?.Host,
                    Preview = job.Status == CloudOperationStatus.ReadyToApply && job.Result is not null ? PortalJson.Decode<CloudPreview>(job.Result) : null,
                    Resource = resources.Find(row => row.Id == job.Id) is { } resource ? WorkspaceEndpoints.PublicResource(resource) : null
                };
            })
        });
    }

    private static async Task<IResult> RequestRegistryAsync(Guid org, RegistryRequest request, HttpContext http, CloudConnections connections,
        PortalDb db, TimeProvider clock, CancellationToken ct)
    {
        var connection = connections.Find(org, request.ConnectionId);
        if (connection is null) return Results.NotFound();
        var name = request.Name?.Trim();
        var registry = request.RegistryName?.Trim();
        if (name is not { Length: > 0 and <= 100 } || registry is null || connection.Scope.RegistryTarget(registry) is not { } target)
            return Results.BadRequest(new { error = $"Enter a display name. {connection.Scope.RegistryNameHint}" });
        if (await db.Resources.AnyAsync(row => row.OrganizationId == org && row.Kind == ResourceKind.Registry &&
            (row.NameKey == name.ToUpperInvariant() || row.Address == target.Host), ct))
            return Conflict("This registry name or address is already registered.");
        return await QueueAsync(db, connection, CloudOperationKind.Registry, CloudOperationStatus.PreviewQueued, target.Id,
            new RegistryProvisionInput(name, registry), http, clock, ct);
    }

    private static Task<IResult> ApplyRegistryAsync(Guid org, Guid id, CloudConnections connections, PortalDb db, CancellationToken ct) =>
        ReviewAsync(org, id, true, connections, db, ct);

    private static Task<IResult> DiscardRegistryAsync(Guid org, Guid id, CloudConnections connections, PortalDb db, CancellationToken ct) =>
        ReviewAsync(org, id, false, connections, db, ct);

    private static async Task<IResult> ReviewAsync(Guid org, Guid id, bool apply, CloudConnections connections, PortalDb db, CancellationToken ct)
    {
        var queries = db.CloudOperations.Where(row => row.OrganizationId == org && row.Id == id && row.Kind == CloudOperationKind.Registry);
        var job = await queries.AsNoTracking().SingleOrDefaultAsync(ct);
        if (job is null) return Results.NotFound();
        if (apply && connections.Find(org, job.ConnectionId)?.ScopeHash != job.ScopeHash)
            return Conflict("The cloud connection changed. Discard this preview and request a new one.");
        var status = apply ? CloudOperationStatus.ApplyQueued : CloudOperationStatus.Discarded;
        var updated = await queries.Where(row => row.Status == CloudOperationStatus.ReadyToApply).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.Status, status)
            .SetProperty(row => row.ActiveTarget, row => apply ? row.ActiveTarget : null)
            .SetProperty(row => row.Plan, row => apply ? row.Plan : null)
            .SetProperty(row => row.CompletedUtc, row => apply ? null : DateTime.UtcNow), ct);
        return updated == 0 ? Conflict("This preview is no longer awaiting review.") : Results.Accepted(value: new { Id = id });
    }

    private static async Task<IResult> ReadDeploymentsAsync(HttpContext http, PortalDb db, CloudConnections connections, CancellationToken ct)
    {
        if (!IsOwner(http)) return Results.StatusCode(StatusCodes.Status403Forbidden);
        var project = BuildEndpoints.Project(http);
        var connection = await DeploymentConnectionAsync(project, connections, db, ct);
        var operations = await Operations(db, project.OrganizationId, CloudOperationKind.Deployment).ToListAsync(ct);
        return Results.Ok(new
        {
            Target = connection?.Scope.DeploymentTarget is { } target ? new
            {
                connection.Id, connection.Name, App = target.Name, target.Container, target.Group, connection.Scope.Account, connection.Provider
            } : null,
            Operations = operations.Select(row => new { Row = row, Input = PortalJson.Decode<DeploymentInput>(row.Input) })
                .Where(item => item.Input.ProjectId == project.Id).Take(25).Select(item => new
                {
                    item.Row.Id, item.Row.Target, item.Row.Actor, item.Row.Error, Status = item.Row.Status.ToString(), item.Input.Image,
                    Revision = item.Row.Result is not null ? PortalJson.Decode<DeploymentResult>(item.Row.Result).Revision : null
                })
        });
    }

    private static async Task<IResult> RequestDeploymentAsync(DeployRequest request, HttpContext http, PortalDb db,
        CloudConnections connections, ContainerRegistryReleases registries, TimeProvider clock, CancellationToken ct)
    {
        if (!IsOwner(http)) return Results.StatusCode(StatusCodes.Status403Forbidden);
        var project = BuildEndpoints.Project(http);
        var connection = await DeploymentConnectionAsync(project, connections, db, ct);
        if (connection?.Scope.DeploymentTarget is not { } target || connection.Id != request.ConnectionId ||
            await registries.ResolveAsync(project, ct) is not { RegistryId: { } registry } destination)
            return Conflict("Select a registry with an authorized Container App connection.");

        var operations = db.Operations.AsNoTracking().Where(row => row.OrganizationId == project.OrganizationId &&
            row.ProjectId == project.Id && row.Status == OperationStatus.Succeeded);
        var publication = await (from publish in operations join build in operations on publish.ParentId equals (Guid?)build.Id
            where publish.Id == request.PublicationId && publish.Kind == OperationKind.Publish && build.Kind == OperationKind.Build
            select publish).SingleOrDefaultAsync(ct);
        if (publication?.ResultJson is not { } result) return Results.NotFound();
        var published = PortalJson.Decode<OperationResult>(result);
        var frozen = PortalJson.Decode<OperationInput>(publication.InputJson).Destination;
        if (frozen is null || frozen.RegistryId != registry || frozen.Host != destination.Host || frozen.Repository != destination.Repository ||
            !ContainerRegistryReleases.IsDigest(published.Digest) || published.Image != $"{destination.Image}@{published.Digest}" ||
            published.Image != request.Image)
            return Conflict("The publication no longer matches the project's reviewed registry and digest.");

        var input = new DeploymentInput(project.Id, publication.Id, registry, published.Image!, published.Digest!);
        return await QueueAsync(db, connection, CloudOperationKind.Deployment, CloudOperationStatus.DeployQueued,
            target.Id, input, http, clock, ct);
    }

    private static async Task<CloudConnection?> DeploymentConnectionAsync(ImageProject project, CloudConnections connections, PortalDb db, CancellationToken ct)
    {
        var connectionId = await db.Resources.AsNoTracking().Where(row => row.OrganizationId == project.OrganizationId &&
            row.Id == project.RegistryId && row.Kind == ResourceKind.Registry).Select(row => row.CloudConnectionId).SingleOrDefaultAsync(ct);
        return connectionId is { } id ? connections.Find(project.OrganizationId, id) : null;
    }

    private static async Task<IResult> QueueAsync<T>(PortalDb db, CloudConnection connection, CloudOperationKind kind,
        CloudOperationStatus status, string target, T input, HttpContext http, TimeProvider clock, CancellationToken ct)
    {
        var operation = new CloudOperation
        {
            Id = Guid.NewGuid(), OrganizationId = connection.OrganizationId, ConnectionId = connection.Id, ScopeHash = connection.ScopeHash,
            Kind = kind, Status = status, Target = target, ActiveTarget = target.ToLowerInvariant(), Input = PortalJson.Encode(input),
            Actor = OrganizationAccess.DisplayName(http.User) ?? "Organization owner", RequestedUtc = clock.GetUtcNow().UtcDateTime
        };
        db.CloudOperations.Add(operation);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException error) when (error.InnerException is
            SqlException { Number: 2601 or 2627 } or SqliteException { SqliteExtendedErrorCode: 2067 })
        {
            return Conflict("A request for this resource is already active.");
        }
        return Results.Accepted(value: new { operation.Id });
    }

    private static IQueryable<CloudOperation> Operations(PortalDb db, Guid org, CloudOperationKind kind) =>
        db.CloudOperations.AsNoTracking().Where(row => row.OrganizationId == org && row.Kind == kind).OrderByDescending(row => row.RequestedUtc);

    private static ValueTask<object?> NoStoreAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        context.HttpContext.Response.Headers.CacheControl = "no-store";
        return next(context);
    }

    private static bool IsOwner(HttpContext http) => ((Membership)http.Items[typeof(Membership)]!).Role == MembershipRole.Owner;
    private static IResult Conflict(string message) => Results.Conflict(new { error = message });
    private sealed record RegistryRequest(Guid ConnectionId, string? Name, string? RegistryName);
    private sealed record DeployRequest(Guid ConnectionId, Guid PublicationId, string? Image);
}
