using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal;

internal static class OrganizationAccess
{
    public static void MapOrganizationAccess(this RouteGroupBuilder api)
    {
        var access = api.MapGroup("/orgs/{org:guid}/access").AddEndpointFilter(RequireOwnerAsync);
        access.MapGet("", ReadAsync);
        access.MapPut("/members/{member:guid}", UpdateMemberAsync);
        access.MapDelete("/members/{member:guid}", RemoveMemberAsync);
        access.MapDelete("/invitations/{invitation:guid}", RevokeInvitationAsync);
        access.MapPost("/invitations/{invitation:guid}/resend", OnboardingEndpoints.ResendAsync);
    }

    internal static async ValueTask<object?> RequireOwnerAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var db = http.RequestServices.GetRequiredService<PortalDb>();
        var org = Guid.Parse((string)http.Request.RouteValues["org"]!);
        var ct = http.RequestAborted;
        var actor = OnboardingEndpoints.MembershipsFor(db, http.User).AsNoTracking().Where(row => row.OrganizationId == org);

        http.Response.Headers.CacheControl = "no-store";
        var current = await actor.SingleOrDefaultAsync(ct);
        if (current is null) return Results.NotFound();
        if (current.Role != MembershipRole.Owner) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (HttpMethods.IsGet(http.Request.Method)) return await next(context);

        return await OnboardingEndpoints.ValidateRequestAsync(context, async invocation =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            // Serialize owner changes within this organization, including the last-owner check.
            await db.Organizations.Where(row => row.Id == org)
                .ExecuteUpdateAsync(set => set.SetProperty(row => row.AccessRevision, row => row.AccessRevision + 1), ct);
            if (!await actor.AnyAsync(row => row.Role == MembershipRole.Owner, ct))
                return Results.StatusCode(StatusCodes.Status403Forbidden);
            var result = await next(invocation);
            if (result is IStatusCodeHttpResult { StatusCode: >= 200 and < 300 }) await tx.CommitAsync(ct);
            return result;
        });
    }

    internal static string? DisplayName(ClaimsPrincipal user) => user.FindFirstValue("preferred_username") is { Length: > 0 and <= 160 } name
        ? name : null;

    internal static bool TryRole(string? value, out MembershipRole role)
    {
        role = value == nameof(MembershipRole.Owner) ? MembershipRole.Owner : MembershipRole.Developer;
        return value is nameof(MembershipRole.Owner) or nameof(MembershipRole.Developer);
    }

    private static async Task<IResult> ReadAsync(Guid org, HttpContext http, PortalDb db, TimeProvider clock, CancellationToken ct)
    {
        var self = await OnboardingEndpoints.MembershipsFor(db, http.User).Where(row => row.OrganizationId == org)
            .Select(row => row.Id).SingleOrDefaultAsync(ct);
        var members = await db.Memberships.AsNoTracking().Where(row => row.OrganizationId == org)
            .OrderBy(row => row.DisplayName ?? row.Email).ThenBy(row => row.Id).ToListAsync(ct);
        var invitations = await PendingInvitations(db, org, clock).OrderByDescending(row => row.CreatedUtc).ToListAsync(ct);
        return Results.Ok(new
        {
            Self = self, Members = members.Select(PublicMember),
            EmailDeliveryEnabled = http.Features.Get<PortalHostServices>()!.Provider.GetRequiredService<InvitationEmail>().Enabled,
            Invitations = invitations.Select(row => new { row.Id, row.Email, Role = row.Role.ToString(), row.EmailSentUtc,
                ExpiresUtc = DateTime.SpecifyKind(row.ExpiresUtc, DateTimeKind.Utc) })
        });
    }

    private static async Task<IResult> UpdateMemberAsync(Guid org, Guid member, MemberChange request, PortalDb db, CancellationToken ct)
    {
        if (!TryRole(request.Role, out var role) || request is not { Revision: not null, CanBuild: not null, CanPublish: not null })
            return Results.BadRequest(new { error = "Choose an organization role and permissions." });
        var target = await FindMemberAsync(db, org, member, ct);
        if (target is null) return Results.NotFound();
        if (target.Revision != request.Revision) return MemberChanged();
        if (role != MembershipRole.Owner && await IsLastOwnerAsync(db, target, ct)) return LastOwner();

        if (target.Role == MembershipRole.Owner && role != MembershipRole.Owner) target.OwnerGeneration++;
        target.Role = role;
        target.CanBuild = role == MembershipRole.Owner || request.CanBuild.Value;
        target.CanPublish = role == MembershipRole.Owner || request.CanPublish.Value;
        target.Revision++;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return MemberChanged(); }
        return Results.Ok(PublicMember(target));
    }

    private static async Task<IResult> RemoveMemberAsync(Guid org, Guid member, int revision, PortalDb db, TimeProvider clock, CancellationToken ct)
    {
        var target = await FindMemberAsync(db, org, member, ct);
        if (target is null) return Results.NotFound();
        if (target.Revision != revision) return MemberChanged();
        if (await IsLastOwnerAsync(db, target, ct)) return LastOwner();

        if (target.Email is { } email)
        {
            // Consume outstanding links for this email along with the membership removal.
            var normalized = email.ToUpperInvariant();
            var now = clock.GetUtcNow().UtcDateTime;
            await PendingInvitations(db, org, clock).Where(row => row.Email.ToUpper() == normalized)
                .ExecuteUpdateAsync(set => set.SetProperty(row => row.RevokedUtc, now), ct);
        }
        db.Memberships.Remove(target);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return MemberChanged(); }
        return Results.Ok(new { Id = member });
    }

    private static async Task<IResult> RevokeInvitationAsync(Guid org, Guid invitation, PortalDb db, TimeProvider clock, CancellationToken ct)
    {
        var target = await PendingInvitations(db, org, clock).SingleOrDefaultAsync(row => row.Id == invitation, ct);
        if (target is null) return Results.NotFound(new { error = "This invitation is no longer pending." });
        target.RevokedUtc = clock.GetUtcNow().UtcDateTime;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "This invitation just changed. Refresh the list and try again." }); }
        return Results.Ok(new { Id = invitation });
    }

    internal static IQueryable<OrganizationInvitation> PendingInvitations(PortalDb db, Guid org, TimeProvider clock) =>
        db.Invitations.Where(row => row.OrganizationId == org && row.RevokedUtc == null && row.RedeemedUtc == null &&
            row.ExpiresUtc > clock.GetUtcNow().UtcDateTime);

    private static Task<Membership?> FindMemberAsync(PortalDb db, Guid org, Guid id, CancellationToken ct) =>
        db.Memberships.SingleOrDefaultAsync(row => row.OrganizationId == org && row.Id == id, ct);

    private static async Task<bool> IsLastOwnerAsync(PortalDb db, Membership target, CancellationToken ct) =>
        target.Role == MembershipRole.Owner && !await db.Memberships.AnyAsync(row => row.OrganizationId == target.OrganizationId &&
            row.Id != target.Id && row.Role == MembershipRole.Owner, ct);

    private static object PublicMember(Membership row) => new { row.Id, row.DisplayName, row.Email, Role = row.Role.ToString(),
        CanBuild = row.Role == MembershipRole.Owner || row.CanBuild, CanPublish = row.Role == MembershipRole.Owner || row.CanPublish, row.Revision };

    private static IResult LastOwner() => Results.Conflict(new { error = "The organization must have at least one owner." });
    private static IResult MemberChanged() => Results.Conflict(new { error = "This membership changed. Refresh the list and try again." });

    private sealed record MemberChange(string? Role, bool? CanBuild, bool? CanPublish, int? Revision);
}
