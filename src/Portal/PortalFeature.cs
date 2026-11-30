using System.Security.Claims;
using CShells.AspNetCore.Features;
using CShells.Features;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using MinimalEndpoints;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

[ShellFeature("Portal")]
public sealed class PortalFeature : IWebShellFeature
{
    internal const string IssuerClaim = "nuplane:issuer";

    public void ConfigureServices(IServiceCollection services) { }

    public void MapEndpoints(IEndpointRouteBuilder endpoints, IHostEnvironment? environment)
    {
        var api = endpoints.MapGroup("").RequireAuthorization();
        api.MapEndpointGroup().MapEndpointsFrom(typeof(PortalFeature).Assembly);
        api.MapGet("/projects", ProjectsAsync);
        api.MapOnboarding();
        api.MapWorkspace();

        var project = api.MapGroup("/orgs/{org:guid}/projects/{project:guid}");
        project.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var orgId = Guid.Parse((string)http.Request.RouteValues["org"]!);
            var projectId = Guid.Parse((string)http.Request.RouteValues["project"]!);
            var db = http.RequestServices.GetRequiredService<PortalDb>();
            var model = await VisibleProjects(db, http.User)
                .SingleOrDefaultAsync(p => p.OrganizationId == orgId && p.Id == projectId, http.RequestAborted);
            if (model is null) return Results.NotFound();
            if (!HttpMethods.IsGet(http.Request.Method) &&
                !await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
                return Results.BadRequest(new { error = "Invalid request verification token." });
            http.Items[typeof(ImageProject)] = model;
            return await next(context);
        });
        project.MapPost("/packages", BuildEndpoints.UploadAsync);
        project.MapGet("/packages", BuildEndpoints.PackagesAsync);
        project.MapGet("/feed", BuildEndpoints.Feed);
        project.MapGet("/feed/versions", BuildEndpoints.FeedVersionsAsync);
        project.MapPost("/packages/from-feed", BuildEndpoints.ImportAsync);
        project.MapPost("/plans/{package:guid}", BuildEndpoints.PlanAsync);
        project.MapPost("/builds/{plan:guid}", BuildEndpoints.BuildAsync);
        project.MapPost("/publications/{build:guid}", BuildEndpoints.PublishAsync);
        project.MapGet("/operations/live", OperationProgress.Watch);
        project.MapGet("/operations/{id:guid}", BuildEndpoints.GetAsync);
        project.MapGet("/operations/{id:guid}/logs", BuildEndpoints.LogsAsync);
        project.MapGet("/operations/{id:guid}/inputs", BuildEndpoints.InputsAsync);
    }

    internal static IQueryable<ImageProject> VisibleProjects(PortalDb db, ClaimsPrincipal user)
    {
        var issuer = user.FindFirstValue(IssuerClaim);
        var subject = user.FindFirstValue("sub");
        return db.Projects.AsNoTracking().Where(project => db.Memberships.Any(member =>
            member.OrganizationId == project.OrganizationId && member.Issuer == issuer && member.Subject == subject));
    }

    private static async Task<IResult> ProjectsAsync(PortalDb db, ClaimsPrincipal user, CancellationToken ct) =>
        Results.Ok(await (from project in VisibleProjects(db, user)
            join org in db.Organizations on project.OrganizationId equals org.Id
            select new { project.Id, project.OrganizationId, Organization = org.Name, project.Name, project.Revision }).ToListAsync(ct));
}

public sealed record PortalSession(string Name, string CsrfToken, bool CanProvisionOrganizations);

[Get("session")]
public sealed class SessionEndpoint(IAntiforgery antiforgery) : ApiEndpointWithoutRequest<PortalSession>
{
    public override async Task<PortalSession> HandleAsync(CancellationToken ct)
    {
        var token = antiforgery.GetAndStoreTokens(HttpContext).RequestToken!;
        var user = HttpContext.User;
        var host = HttpContext.Features.Get<PortalHostServices>()!.Provider;
        var canProvision = await host.GetRequiredService<IAuthorizationService>().AuthorizeAsync(user, OnboardingEndpoints.OperatorPolicy);
        return new PortalSession(user.FindFirstValue("preferred_username") ?? "Developer", token, canProvision.Succeeded);
    }
}
