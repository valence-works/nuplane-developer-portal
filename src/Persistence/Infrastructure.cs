using JasperFx.CodeGeneration.Model;
using JasperFx.Resources;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Wolverine;
using Wolverine.EntityFrameworkCore;
using Wolverine.Sqlite;
using Wolverine.SqlServer;

namespace Nuplane.Portal.Persistence;

public static class Infrastructure
{
    public static void AddPortalInfrastructure(this IHostApplicationBuilder host, System.Reflection.Assembly? workerHandlers = null)
    {
        var config = host.Configuration;
        var connection = config.GetConnectionString("Portal")
            ?? throw new InvalidOperationException("Set ConnectionStrings:Portal.");
        var provider = config["Portal:Database"] ?? "Sqlite";
        if (provider == "Sqlite")
        {
            host.Services.AddDbContext<SqlitePortalDb>(x => x.UseSqlite(connection), optionsLifetime: ServiceLifetime.Singleton);
            host.Services.AddScoped<PortalDb>(sp => sp.GetRequiredService<SqlitePortalDb>());
        }
        else if (provider == "SqlServer")
        {
            host.Services.AddDbContext<SqlServerPortalDb>(x => x.UseSqlServer(connection), optionsLifetime: ServiceLifetime.Singleton);
            host.Services.AddScoped<PortalDb>(sp => sp.GetRequiredService<SqlServerPortalDb>());
        }
        else throw new InvalidOperationException("Portal:Database must be Sqlite or SqlServer.");

        host.Services.AddSingleton(new ArtifactPaths(config["Portal:Artifacts"]
            ?? throw new InvalidOperationException("Set Portal:Artifacts.")));

        host.UseWolverine(options =>
        {
            if (workerHandlers is not null)
            {
                options.Discovery.IncludeAssembly(workerHandlers);
                // The runner client is a typed HttpClient created by IHttpClientFactory.
                options.ServiceLocationPolicy = ServiceLocationPolicy.AllowedButWarn;
            }
            const string queue = "portal-builds";
            if (provider == "Sqlite")
            {
                options.UseSqlitePersistenceAndTransport(connection).AutoProvision();
                if (workerHandlers is not null) options.ListenToSqliteQueue(queue).UseDurableInbox();
                else options.PublishMessage<DispatchOperation>().ToSqliteQueue(queue).UseDurableOutbox();
            }
            else
            {
                options.UseSqlServerPersistenceAndTransport(connection).AutoProvision();
                if (workerHandlers is not null) options.ListenToSqlServerQueue(queue).UseDurableInbox();
                else options.PublishMessage<DispatchOperation>().ToSqlServerQueue(queue).UseDurableOutbox();
            }
            options.UseEntityFrameworkCoreTransactions();
            if (host.Environment.IsDevelopment())
            {
                options.Durability.NodeReassignmentPollingTime = TimeSpan.FromSeconds(2);
                options.Durability.HealthCheckPollingTime = TimeSpan.FromSeconds(2);
                options.Durability.StaleNodeTimeout = TimeSpan.FromSeconds(10);
            }
        });
        host.Services.AddResourceSetupOnStartup();
    }

    public static async Task InitializePortalDatabaseAsync(this IHost host, string issuer, bool seed)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PortalDb>();
        await db.Database.MigrateAsync();
        if (seed) await Seed.InitializeAsync(db, issuer);
    }
}
