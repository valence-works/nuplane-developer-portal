using System.Security.Cryptography;
using System.Text.Json;
using CShells.AspNetCore.Extensions;
using CShells.DependencyInjection;
using CShells.Lifecycle;
using Elsa.Expressions.Core.Models;
using Elsa.Expressions.JavaScript.Core.Contracts;
using Elsa.Expressions.JavaScript.Jint;
using Elsa.Expressions.JavaScript.Jint.Options;
using Elsa.Primitives.Models;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("shells.json").AddEnvironmentVariables().AddCommandLine(args);
builder.Services.AddCShellsAspNetCore(shells => shells.WithAssemblies(typeof(JintFeature).Assembly)
    .WithConfigurationProvider(builder.Configuration));
await using var app = builder.Build();
app.MapShells();

var registry = app.Services.GetRequiredService<IShellRegistry>();
var definition = new ExpressionDefinition("JavaScript", "6 * 7", new TypeReference("Any"),
    new Dictionary<string, ExpressionParameterBinding>(), JsonSerializer.SerializeToElement(new {}), ExpressionCapabilityProfiles.BindingPureV1);
var request = new ExpressionEvaluationRequest(definition, new Dictionary<string, JsonElement>(), CancellationToken.None);
var sha256 = Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(typeof(JintFeature).Assembly.Location)));
if (sha256 != "a9ac744538018e3ee81b103665ae335b8b13ecb8c823ec116d79c3b7be208960")
    throw new InvalidOperationException("The loaded Jint feature differs from the published archive.");

foreach (var (name, depth, statements) in new[] { ("default", 64, 10_000_000), ("configured", 42, 0) })
{
    var shell = await registry.GetOrActivateAsync(name);
    await using var scope = shell.BeginScope();
    var options = scope.ServiceProvider.GetRequiredService<IOptions<FeatureOptions>>().Value;
    var evaluator = scope.ServiceProvider.GetRequiredService<IPortableJavaScriptEvaluator>();
    var result = await evaluator.EvaluateAsync(request);
    if (result.GetInt32() != 42 || options.MaxInputDepth != depth || options.MaxStatements != statements ||
        options.ExecutionTimeout != TimeSpan.FromSeconds(5))
        throw new InvalidOperationException($"Unexpected options or evaluation result from shell '{name}'.");
    Console.WriteLine(JsonSerializer.Serialize(new { name, options, result, sha256 }));
}
