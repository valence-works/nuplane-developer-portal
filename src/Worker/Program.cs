using System.Net.Http.Headers;
using Microsoft.EntityFrameworkCore;
using Nuplane.Portal.Persistence;
using Nuplane.Portal.Worker;

var builder = WebApplication.CreateBuilder(args);
builder.AddPortalInfrastructure(typeof(DispatchOperationHandler).Assembly);
var runner = builder.Configuration["Runner:Endpoint"]
    ?? throw new InvalidOperationException("Set Runner:Endpoint.");
var token = builder.Configuration["Runner:Token"]
    ?? throw new InvalidOperationException("Set Runner:Token.");
builder.Services.AddHttpClient<RunnerClient>(client =>
{
    client.BaseAddress = new Uri(runner);
    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
    client.Timeout = TimeSpan.FromSeconds(12);
});
builder.Services.AddSingleton(new DispatchFailpoint(builder.Environment.IsDevelopment()
    ? builder.Configuration["Testing:PauseDispatchFile"] : null));
builder.Services.AddHostedService<RunnerReconciliation>();

var app = builder.Build();
app.MapGet("/health", (PortalDb db, CancellationToken ct) =>
    db.Database.CanConnectAsync(ct));
app.Run();
