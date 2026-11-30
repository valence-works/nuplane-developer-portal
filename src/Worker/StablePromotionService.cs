using System.Net;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Worker;

internal sealed class StablePromotionService(IServiceScopeFactory scopes, TimeProvider clock, ILogger<StablePromotionService> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await PromotePendingAsync(stoppingToken); }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Could not read the stable promotion queue ({ErrorType}). Retrying.", error.GetType().Name);
            }
        }
    }

    private async Task PromotePendingAsync(CancellationToken ct)
    {
        await using var scan = scopes.CreateAsyncScope();
        var db = scan.ServiceProvider.GetRequiredService<PortalDb>();
        var pending = await db.StablePromotions.AsNoTracking().Where(row => row.CompletedUtc == null)
            .OrderBy(row => row.RequestedUtc).ToListAsync(ct);
        foreach (var promotion in pending)
        {
            await using var scope = scopes.CreateAsyncScope();
            var writeDb = scope.ServiceProvider.GetRequiredService<PortalDb>();
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(30));
            try
            {
                var registries = scope.ServiceProvider.GetRequiredService<ContainerRegistryReleases>();
                await PromoteAsync(writeDb, registries, promotion, timeout.Token);
            }
            catch (Exception error) when (!ct.IsCancellationRequested && error is
                (InvalidDataException or System.Text.Json.JsonException or System.Security.Cryptography.CryptographicException or
                HttpRequestException { StatusCode: >= HttpStatusCode.BadRequest and < HttpStatusCode.InternalServerError and
                    not (HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests) }))
            {
                logger.LogWarning("Stable promotion {PromotionId} was refused ({ErrorType}).", promotion.Id, error.GetType().Name);
                await CompleteAsync(writeDb, promotion.Id, "The registry refused the promotion. Check the registry connection and candidate digest.", ct);
            }
            catch (Exception error) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning("Stable promotion {PromotionId} is waiting to retry ({ErrorType}).", promotion.Id, error.GetType().Name);
            }
        }
    }

    private async Task PromoteAsync(PortalDb db, ContainerRegistryReleases registries, StablePromotion promotion, CancellationToken ct)
    {
        var destination = await registries.ResolvePromotionAsync(promotion, ct);
        var registry = await registries.ConnectAsync(promotion.OrganizationId, destination, write: true, ct);
        if (promotion.WriteStartedUtc is null)
        {
            // Establish the expected tag before recording that a write may be attempted.
            if ((await registry.ReadAsync("stable", ct))?.Digest != promotion.PreviousDigest)
            {
                await Pending(db, promotion.Id).Where(row => row.WriteStartedUtc == null).ExecuteUpdateAsync(set => set
                    .SetProperty(row => row.CompletedUtc, clock.GetUtcNow().UtcDateTime)
                    .SetProperty(row => row.Error, "Stable changed. Review the current digest and try again."), ct);
                return;
            }
            await Pending(db, promotion.Id).Where(row => row.WriteStartedUtc == null)
                .ExecuteUpdateAsync(set => set.SetProperty(row => row.WriteStartedUtc, clock.GetUtcNow().UtcDateTime), ct);
        }

        // Serialize any retries from overlapping worker revisions through the same row.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (await Pending(db, promotion.Id).ExecuteUpdateAsync(set =>
                set.SetProperty(row => row.WriteStartedUtc, row => row.WriteStartedUtc), ct) == 0) return;

        var current = (await registry.ReadAsync("stable", ct))?.Digest;
        if (current != promotion.Digest)
        {
            var project = await db.Projects.AsNoTracking().SingleAsync(row =>
                row.OrganizationId == promotion.OrganizationId && row.Id == promotion.ProjectId, ct);
            if (await registries.ResolveAsync(project, ct) != destination)
                await CompleteAsync(db, promotion.Id, "The project destination changed. Review the candidate again.", ct);
            else if (current != promotion.PreviousDigest)
                await CompleteAsync(db, promotion.Id, "Stable changed. Review the current digest and try again.", ct);
            else if (await registry.ReadAsync(promotion.Digest, ct) is not { } manifest)
                await CompleteAsync(db, promotion.Id, "The candidate digest is no longer available in the registry.", ct);
            else if ((await registry.ReadAsync("stable", ct))?.Digest != promotion.PreviousDigest)
                await CompleteAsync(db, promotion.Id, "Stable changed. Review the current digest and try again.", ct);
            else
            {
                await registry.WriteStableAsync(manifest, ct);
                if ((await registry.ReadAsync("stable", ct))?.Digest != promotion.Digest)
                    throw new HttpRequestException("The registry has not confirmed the tag move.");
                await CompleteAsync(db, promotion.Id, null, ct);
            }
        }
        else await CompleteAsync(db, promotion.Id, null, ct);
        await transaction.CommitAsync(ct);
    }

    private Task<int> CompleteAsync(PortalDb db, Guid id, string? error, CancellationToken ct) =>
        Pending(db, id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.CompletedUtc, clock.GetUtcNow().UtcDateTime)
            .SetProperty(row => row.Error, error), ct);

    private static IQueryable<StablePromotion> Pending(PortalDb db, Guid id) =>
        db.StablePromotions.Where(row => row.Id == id && row.CompletedUtc == null);
}
