using System.Security.Cryptography;
using System.Text;
using Nuplane.Portal.Persistence;
using Nuplane.Portal.Runner;

var builder = WebApplication.CreateBuilder(args);
if (!builder.Environment.IsDevelopment())
    throw new InvalidOperationException("The shared-Docker runner is for local development.");
var token = builder.Configuration["Runner:Token"] ?? throw new InvalidOperationException("Set Runner:Token.");
var storage = new ArtifactPaths(builder.Configuration["Portal:Artifacts"]
    ?? throw new InvalidOperationException("Set Portal:Artifacts."));
var registry = builder.Configuration["Runner:Registry"]
    ?? throw new InvalidOperationException("Set Runner:Registry to a test registry host and port.");
builder.Services.AddSingleton(storage);
builder.Services.AddSingleton(new ImageOperations(storage, registry));
builder.Services.AddSingleton<JobJournal>();
builder.Services.AddHostedService<JobExecutor>();

var app = builder.Build();
app.MapGet("/health", () => Results.Ok());

var jobs = app.MapGroup("/jobs/{org:guid}/{project:guid}/{operation:guid}");
var expectedCredential = SHA256.HashData(Encoding.UTF8.GetBytes("Bearer " + token));
jobs.AddEndpointFilter((context, next) =>
{
    var provided = context.HttpContext.Request.Headers.Authorization.ToString();
    return CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(provided)), expectedCredential)
        ? next(context) : ValueTask.FromResult<object?>(Results.Unauthorized());
});
jobs.MapPut("/", async (Guid org, Guid project, Guid operation, OperationInput input, JobJournal journal, CancellationToken ct) =>
{
    if (input.OrganizationId != org || input.ProjectId != project || input.OperationId != operation ||
        input.PackageId == Guid.Empty || !Enum.IsDefined(input.Kind) ||
        (input.Kind == OperationKind.Plan) != (input.ParentId is null) ||
        input.Platform is not ("linux/amd64" or "linux/arm64") ||
        !System.Text.RegularExpressions.Regex.IsMatch(input.NuGetId, @"\A[a-z0-9_][a-z0-9_.-]{0,99}\z") ||
        !System.Text.RegularExpressions.Regex.IsMatch(input.Version, @"\A[0-9][a-z0-9.-]{0,99}\z"))
        return Results.BadRequest();

    try { return Results.Ok(await journal.AcceptAsync(input, ct)); }
    catch (InvalidOperationException) { return Results.Conflict(); }
});
jobs.MapGet("/", async (Guid org, Guid project, Guid operation, JobJournal journal, CancellationToken ct) =>
    await journal.ReadAsync(journal.DirectoryFor(org, project, operation), operation, ct) is { } result
        ? Results.Ok(result) : Results.NotFound());

app.Run();
