using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Aster.Core.Abstractions;
using Aster.Core.Definitions;
using Aster.Core.Extensions;
using Aster.Core.Models.Tenancy;
using Aster.Persistence.SqliteJson;
using CShells.AspNetCore.Configuration;
using CShells.AspNetCore.Extensions;
using CShells.AspNetCore.Features;
using CShells.DependencyInjection;
using CShells.Features;
using CShells.Lifecycle;

if (args is ["--health"])
{
    try { using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
        return (await http.GetAsync("http://127.0.0.1:8080/health/ready")).IsSuccessStatusCode ? 0 : 1; }
    catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return 1; }
}

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("profile/shells.json");
var settings = builder.Configuration.GetRequiredSection("CShells:Shells:Consumer:Configuration:Capability").Get<HostSettings>()!;
builder.Services.AddSingleton(settings);
#if BUSINESS_PILOT
builder.Services.AddSingleton(builder.Configuration.GetRequiredSection(
    "CShells:Shells:Consumer:Configuration:BusinessPortal").Get<PortalSettings>()!);
#endif
builder.Services.AddCShellsAspNetCore(shells => shells.WithAssemblies(typeof(CapabilityFeature).Assembly)
    .WithConfigurationProvider(builder.Configuration).WithWebRouting(options =>
    {
        options.EnablePathRouting = true;
        options.ExcludePaths = ["/health/ready"];
    }));
var app = builder.Build();
app.MapGet("/health/ready", async (IShellRegistry shells, CancellationToken ct) =>
{
    await shells.GetOrActivateAsync("Consumer", ct);
    return Results.Ok();
});
app.MapShells();
await app.RunAsync();
return 0;

public sealed record HostSettings(string Tenant, string Channel);
public sealed record Change(string Value);
[ShellFeature("Capability")]
public sealed class CapabilityFeature : IWebShellFeature
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddAsterCore();
#if BUSINESS_PILOT
        BusinessPortal.RegisterStorage(services);
#else
        services.AddAsterSqliteJson(options => options.ConnectionString = "Data Source=/data/resources.db;Pooling=False");
#endif
        Activation.Register(services);
    }

    public void MapEndpoints(IEndpointRouteBuilder endpoints, IHostEnvironment? environment)
    {
#if BUSINESS_PILOT
        BusinessPortal.Map(endpoints);
#endif
        var group = endpoints.MapGroup("/resources").AddEndpointFilter(async (context, next) =>
        {
            var token = Environment.GetEnvironmentVariable("PROOF_TOKEN");
            var header = context.HttpContext.Request.Headers.Authorization.ToString();
            if (string.IsNullOrEmpty(token) || !CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes("Bearer " + token)), SHA256.HashData(Encoding.UTF8.GetBytes(header))))
                return Results.Unauthorized();
            return await next(context);
        });
        group.MapGet("/package", () =>
        {
            var file = Directory.GetFiles("/app/profile/packages", "aster.core.*.nupkg").Single();
            using var archive = ZipFile.OpenRead(file);
            using var asset = archive.GetEntry("lib/net10.0/Aster.Core.dll")!.Open();
            using var loaded = File.OpenRead(typeof(IResourceManager).Assembly.Location);
            using var package = File.OpenRead(file);
            return new { package = Path.GetFileName(file), sha512 = Convert.ToBase64String(SHA512.HashData(package)),
                packagedAssembly = Convert.ToHexStringLower(SHA256.HashData(asset)), loadedAssembly = Convert.ToHexStringLower(SHA256.HashData(loaded)) };
        });
        group.MapPut("/{id}", async (string id, Change change, HostSettings settings, IResourceManager manager,
            IResourceDefinitionStore definitions, HttpContext http, CancellationToken ct) =>
        {
            var scope = TenantScope.FromTenantId(settings.Tenant);
            if (await definitions.GetDefinitionAsync("Notice", scope, ct) is null)
            {
                var definition = new ResourceDefinitionBuilder().WithDefinitionId("Notice").WithAspect("Message").WithFacet("text", "string", isRequired: true).Build();
                await definitions.RegisterDefinitionAsync(definition with { TenantScope = scope }, scope, ct);
            }
            var aspects = new Dictionary<string, object> { ["Message"] = new { text = change.Value } };
            var prior = await manager.GetLatestVersionAsync(id, scope, ct);
            var resource = prior is null
                ? await manager.CreateAsync("Notice", new() { TenantScope = scope, ResourceId = id, InitialAspects = aspects }, ct)
                : await manager.UpdateAsync(id, new() { TenantScope = scope, BaseVersion = prior.Version, AspectUpdates = aspects }, ct);
            var workflowId = await Activation.Apply(http.RequestServices, id, resource.Version, settings, ct);
            return Results.Ok(new { resource.ResourceId, resource.Version, workflowId });
        });
        group.MapGet("/{id}", async (string id, HostSettings settings, IResourceManager manager, CancellationToken ct) =>
        {
            var scope = TenantScope.FromTenantId(settings.Tenant);
            var active = (await manager.GetActiveVersionsAsync(id, settings.Channel, scope, ct)).SingleOrDefault();
            return active is null ? Results.NotFound() : Results.Ok(new { settings.Tenant, settings.Channel, active.ResourceId, active.Version, active.Aspects });
        });
    }
}
