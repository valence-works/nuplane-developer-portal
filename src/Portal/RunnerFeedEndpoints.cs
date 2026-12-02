using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class RunnerFeedEndpoints
{
    internal static void MapRunnerFeed(this WebApplication portal)
    {
        var feed = portal.MapGroup(PlanFeedGrants.Route + "/{org:guid}/{project:guid}/{operation:guid}")
            .AddEndpointFilter(AuthorizeAsync);
        feed.MapGet("/{id}/index.json", VersionsAsync);
        feed.MapGet("/{id}/{version}/{file}", DownloadAsync);
    }

    private static async ValueTask<object?> AuthorizeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        http.Response.Headers.CacheControl = "no-store";
        if (!http.Request.Headers.TryGetValue(PlanFeedGrants.HeaderName, out var grants) || grants.Count != 1 ||
            grants[0] is not { Length: >= 66 and <= 80 } grant)
            return Results.Unauthorized();

        var org = Guid.Parse((string)http.Request.RouteValues["org"]!);
        var project = Guid.Parse((string)http.Request.RouteValues["project"]!);
        var operation = Guid.Parse((string)http.Request.RouteValues["operation"]!);
        var services = http.RequestServices;
        var db = services.GetRequiredService<PortalDb>();
        var ct = http.RequestAborted;
        var plan = await db.Operations.AsNoTracking().SingleOrDefaultAsync(row => row.OrganizationId == org &&
            row.ProjectId == project && row.Id == operation && row.Kind == OperationKind.Plan &&
            row.Status != OperationStatus.Succeeded && row.Status != OperationStatus.Failed, ct);
        if (plan is null) return Results.Unauthorized();
        var input = PortalJson.Decode<OperationInput>(plan.InputJson);
        if (input.OrganizationId != org || input.ProjectId != project || input.OperationId != operation ||
            !services.GetRequiredService<PlanFeedGrants>().Allows(input, grant))
            return Results.Unauthorized();

        var ids = new[] { input.DependencyFeedId!.Value }.Concat(input.AdditionalFeedIds ?? []).Distinct().ToArray();
        var resources = await db.Resources.AsNoTracking().Where(row => row.OrganizationId == org && ids.Contains(row.Id) && row.Kind == ResourceKind.Feed)
            .ToDictionaryAsync(row => row.Id, ct);
        if (resources.Count != ids.Length) return Results.StatusCode(502);
        http.Items[typeof(WorkspaceResource[])] = ids.Select(id => resources[id]).ToArray();
        return await next(context);
    }

    private static async Task<IResult> VersionsAsync(string id, HttpContext http, ConfiguredFeed feed, CancellationToken ct)
    {
        if (!PackageIdentity.IsId(id)) return Results.BadRequest();
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(30));
        try
        {
            var versions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var resource in Resources(http))
                versions.UnionWith(await feed.ReadVersionsAsync(id, resource, deadline.Token) ?? []);
            return versions.Count > 0 ? Results.Ok(new { Versions = versions }) : Results.NotFound();
        }
        catch (Exception error) when (IsFeedFailure(error, ct)) { return Results.StatusCode(502); }
    }

    private static async Task<IResult> DownloadAsync(string id, string version, string file, HttpContext http, ConfiguredFeed feed, CancellationToken ct)
    {
        if (!PackageIdentity.IsId(id) || !PackageIdentity.IsVersion(version) || file != $"{id}.{version}.nupkg")
            return Results.BadRequest();

        var stream = new FileStream(Path.Combine(Path.GetTempPath(), $"nuplane-feed-{Guid.NewGuid():N}"),
            FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 65536, FileOptions.Asynchronous | FileOptions.DeleteOnClose);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(45));
        try
        {
            foreach (var resource in Resources(http))
            {
                if (!await feed.CopyPackageAsync(id, version, resource, stream, PackageIdentity.DependencyArchiveLimit, deadline.Token)) continue;
                stream.Position = 0;
                http.Response.Headers["X-Nuplane-Package-Source"] = resource.Address;
                return Results.Stream(stream, "application/octet-stream");
            }
            await stream.DisposeAsync();
            return Results.NotFound();
        }
        catch (Exception error) when (IsFeedFailure(error, ct))
        {
            await stream.DisposeAsync();
            return Results.StatusCode(502);
        }
        catch
        {
            await stream.DisposeAsync();
            throw;
        }
    }

    private static WorkspaceResource[] Resources(HttpContext http) => (WorkspaceResource[])http.Items[typeof(WorkspaceResource[])]!;

    internal static bool IsFeedFailure(Exception error, CancellationToken ct) =>
        error is HttpRequestException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException or CryptographicException ||
        (error is OperationCanceledException && !ct.IsCancellationRequested);
}
