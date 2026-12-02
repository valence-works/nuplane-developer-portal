using System.Text.Encodings.Web;
using System.Text.Json;
using Aster.Core.Abstractions;
using Aster.Core.Models.Tenancy;
using Aster.Persistence.SqliteJson;
using Aster.Persistence.SqlServerJson;

public sealed record PortalSettings(string Title, string Section, string Heading, string Guidance,
    string Desk, string Activation, string Theme, string Release);

internal static class BusinessPortal
{
    internal static void RegisterStorage(IServiceCollection services)
    {
        var connection = Environment.GetEnvironmentVariable("PILOT_SQL_CONNECTION");
        if (string.IsNullOrWhiteSpace(connection))
            services.AddAsterSqliteJson(options => options.ConnectionString = "Data Source=/data/resources.db;Pooling=False");
        else
            services.AddAsterSqlServerJson(options => options.ConnectionString = connection);
    }

    internal static void Map(IEndpointRouteBuilder endpoints) =>
        endpoints.MapGet("/portal", async (PortalSettings portal, HostSettings settings, IResourceManager manager,
            HttpContext http, CancellationToken ct) =>
        {
            var active = (await manager.GetActiveVersionsAsync("notice", settings.Channel,
                TenantScope.FromTenantId(settings.Tenant), ct)).SingleOrDefault();
            var value = active is null ? "An approved record will appear here."
                : JsonSerializer.SerializeToNode(active.Aspects)?["Message"]?["text"]?.GetValue<string>()
                    ?? throw new InvalidDataException("The active resource is missing its message.");
            http.Response.Headers.CacheControl = "no-store";
            return Results.Content(Render(portal, active?.Version, value), "text/html; charset=utf-8");
        });

    private static string Render(PortalSettings portal, int? version, string value)
    {
        var theme = portal.Theme == "beacon" ? "beacon" : "linden";
        var state = version is int current ? $"Version {current}" : "Awaiting publication";
        var html = HtmlEncoder.Default;
        return $$"""
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>{{html.Encode(portal.Title)}}</title>
          <style>
            :root { font: 16px system-ui, sans-serif; color: #172e2d; background: #e9eee7; }
            body { margin: 0; --accent: #205a55; --paper: #fcfcf7; --label: #4a665d; --line: #becac1; }
            .linden { --accent: #754125; --paper: #fffaf0; --label: #71553f; --line: #d3b99f; color: #3b2b20; background: #f0e2d0; }
            header { padding: 1.3rem max(5vw, 1rem); background: var(--accent); color: white; display: flex; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
            header strong { font-family: Georgia, serif; font-size: 1.35rem; }
            main { max-width: 62rem; margin: auto; padding: clamp(2rem, 6vw, 5rem) max(5vw, 1rem); }
            h1 { font: 600 clamp(2.4rem, 7vw, 4.25rem)/1 Georgia, serif; margin: .25rem 0 1rem; text-wrap: balance; }
            p { margin: 0; line-height: 1.6; }
            .section { letter-spacing: .12em; text-transform: uppercase; font-size: .75rem; font-weight: 750; color: var(--label); }
            article { margin-top: 2rem; background: var(--paper); border: 1px solid var(--line); border-left: .35rem solid var(--accent); padding: clamp(1.25rem, 4vw, 2rem); }
            article h2 { margin: .5rem 0 .75rem; font: 600 1.75rem/1.1 Georgia, serif; }
            .record { font-size: 1.125rem; overflow-wrap: anywhere; }
            dl { display: flex; flex-wrap: wrap; gap: 1rem 2.5rem; border-top: 1px solid var(--line); padding-top: 1rem; margin: 1.5rem 0 0; }
            dt { color: var(--label); font-size: .82rem; margin-bottom: .2rem; }
            dd { margin: 0; font-weight: 650; }
          </style>
        </head>
        <body class="{{theme}}">
          <header><strong>{{html.Encode(portal.Title)}}</strong><span>Staging pilot · {{html.Encode(portal.Release)}}</span></header>
          <main>
            <p class="section">{{html.Encode(portal.Section)}}</p>
            <h1>{{html.Encode(portal.Heading)}}</h1>
            <p>{{html.Encode(portal.Guidance)}}</p>
            <article aria-labelledby="publication">
              <p class="section">{{html.Encode(state)}}</p>
              <h2 id="publication">Active publication</h2>
              <p class="record">{{html.Encode(value)}}</p>
              <dl><div><dt>Responsible desk</dt><dd>{{html.Encode(portal.Desk)}}</dd></div>
                  <div><dt>Publication method</dt><dd>{{html.Encode(portal.Activation)}}</dd></div></dl>
            </article>
          </main>
        </body>
        </html>
        """;
    }
}
