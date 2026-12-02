using Aster.Core.Abstractions;
using Aster.Core.Models.Tenancy;

internal static class Activation
{
    public static void Register(IServiceCollection services) { }
    public static async Task<string?> Apply(IServiceProvider services, string id, int version, HostSettings settings, CancellationToken ct)
    {
        await services.GetRequiredService<IResourceManager>().ActivateAsync(id, version, settings.Channel,
            TenantScope.FromTenantId(settings.Tenant), false, ct);
        return null;
    }
}
