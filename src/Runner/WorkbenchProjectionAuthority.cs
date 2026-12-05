using System.Collections.Immutable;
using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Nuplane.Portal.Persistence;

namespace Nuplane.Portal.Runner;

/// <summary>The local engine owner provisions these grants outside the portal. Only the runner opens access files.</summary>
internal sealed class WorkbenchProjectionAuthority(IConfiguration configuration)
{
    private static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        AllowDuplicateProperties = false,
        PropertyNameCaseInsensitive = false
    };
    private const string Feature = "CShells__Shells__default__Features__";
    private static readonly string[] HostSettings =
    [
        Feature + "WorkflowsRuntimeEntityFrameworkCore__RecoveryContinuationSigningKey",
        Feature + "WorkflowsRuntimeEntityFrameworkCore__HierarchyCursorSigningKey",
        Feature + "FoundationIdentityAspNetCoreIdentityEntityFrameworkCore__SeedAdminPassword",
        Feature + "FoundationIdentityOpenIddict__SigningKey"
    ];

    private sealed record Scope(Guid Organization, Guid Environment);
    private sealed record Access(ProjectionSecretReference Reference, string Sha256);
    private sealed record EngineGrant(Scope Scope, Guid Placement, string Engine, int Revision, string NetworkId, bool BootstrapEmptyStores, Access HostSettings);
    private sealed record Store(Scope Scope, ProjectionConnection Identity, string Host, string ContainerId, int Port, string Database, string AccessSha256);
    private sealed record Assignment(Scope Scope, Guid? Placement, string Slot, Guid Id, int Revision, Guid ConnectionId);
    private sealed record Authority(int SchemaVersion, EngineGrant[] Targets, Store[] Stores, Assignment[] Assignments);
    private sealed record PgLogin(string Username, string Password);
    internal sealed record Inputs(ProjectionReview Review, string NetworkId, string[] Environment);

    public async Task<ProjectionReview> ReviewAsync(Guid org, Guid slot, ProjectionReviewRequest request, CancellationToken ct) =>
        (await ResolveAsync(org, slot, request, materialize: false, ct)).Review;

    public async Task<Inputs> MaterializeAsync(Guid org, Guid slot, TemplateBinding binding, CancellationToken ct)
    {
        var request = new ProjectionReviewRequest(binding.EnvironmentProjection!.Layout, binding.Placement!);
        var resolved = await ResolveAsync(org, slot, request, materialize: true, ct);
        if (resolved.Review.Projection != binding.EnvironmentProjection || resolved.Review.Target != binding.ProjectionTarget)
            throw new InvalidOperationException("The reviewed PostgreSQL assignment or access revision changed. Review the deployment again.");
        return resolved;
    }

    private async Task<Inputs> ResolveAsync(Guid org, Guid slot, ProjectionReviewRequest request, bool materialize, CancellationToken ct)
    {
        if (org == Guid.Empty || request.Placement is not { } placement || !placement.IsValid() || placement.SlotId != slot ||
            !WorkbenchProjection.Supports(request.Layout) || DeploymentTemplates.ById(WorkbenchProjection.Id) is not { } template)
            return Missing("unsupported");
        if (configuration["Runner:WorkbenchPostgres:AuthorityFile"] is not { Length: > 0 } path || !Path.IsPathFullyQualified(path))
            return Missing("unavailable");

        try
        {
            var authority = Read<Authority>(path);
            if (authority.SchemaVersion != 1) return Missing("unsupported");
            var scope = new Scope(org, placement.EnvironmentId);
            var targets = authority.Targets.Where(x => x.Scope == scope && x.Placement == placement.Id).ToArray();
            if (targets.Length != 1) return Missing(targets.Length == 0 ? "unresolved" : "conflicting");
            var target = targets[0];
            if (target.Engine != placement.Engine || target.Revision <= 0 || !DockerId(target.NetworkId) ||
                !ValidAccess(target.HostSettings.Reference, target.HostSettings.Sha256))
                return Missing("refused");

            var scopeAssignments = authority.Assignments.Where(x => x.Scope == scope && (x.Placement is null || x.Placement == placement.Id)).ToArray();
            if (scopeAssignments.Any(x => x.Slot is not (WorkbenchProjection.PrimarySlot or WorkbenchProjection.DiagnosticsSlot) ||
                x.Placement is null && x.Slot == WorkbenchProjection.DiagnosticsSlot))
                return Missing("conflicting");

            var slots = request.Layout == WorkbenchProjection.Shared ? new[] { WorkbenchProjection.PrimarySlot } :
                [WorkbenchProjection.PrimarySlot, WorkbenchProjection.DiagnosticsSlot];
            var projected = ImmutableArray.CreateBuilder<ProjectionAssignment>(slots.Length);
            var stores = new List<Store>(slots.Length);
            foreach (var name in slots)
            {
                var explicitAssignments = scopeAssignments.Where(x => x.Slot == name && x.Placement == placement.Id).ToArray();
                var applicable = explicitAssignments.Length > 0 ? explicitAssignments : scopeAssignments.Where(x => x.Slot == name && x.Placement is null).ToArray();
                if (applicable.Length != 1) return Missing(applicable.Length == 0 ? "unresolved" : "conflicting");
                var assignment = applicable[0];
                var candidates = authority.Stores.Where(x => x.Scope == scope && x.Identity.Id == assignment.ConnectionId).ToArray();
                if (candidates.Length != 1) return Missing(candidates.Length == 0 ? "refused" : "conflicting");
                var store = candidates[0];
                if (!ValidAccess(store.Identity.SecretReference, store.AccessSha256) || !DockerId(store.ContainerId) ||
                    !Token(store.Host) || !Token(store.Database) || store.Port is < 1 or > 65535)
                    return Missing("refused");
                var selection = new ProjectionSelection(assignment.Placement is null ? "environment-default" : "explicit", assignment.Id, assignment.Revision);
                projected.Add(new(name, selection, store.Identity));
                stores.Add(store);
            }

            // The qualified two-store layout uses one PostgreSQL server and two distinct database names.
            if (stores is [var primary, var diagnostics] && (primary.ContainerId != diagnostics.ContainerId ||
                primary.Host != diagnostics.Host || primary.Port != diagnostics.Port || primary.Database == diagnostics.Database))
                return Missing("conflicting");

            var declaration = template.Definition.EnvironmentProjection!;
            var projection = new EnvironmentProjection(WorkbenchProjection.Id, 1, request.Layout, template.ContractDigest,
                declaration.OverlaySha256[request.Layout], projected.MoveToImmutable());
            var authorityBytes = JsonSerializer.SerializeToUtf8Bytes(new
            {
                target.Scope, target.Placement, target.Engine, target.Revision, target.NetworkId, target.BootstrapEmptyStores,
                HostSettings = target.HostSettings,
                Stores = stores
            });
            // The keyed fingerprint binds access integrity without exposing a verifier for the file contents.
            var authorityKey = Encoding.UTF8.GetBytes(configuration["Runner:Token"]!);
            var targetFingerprint = "sha256:" + Convert.ToHexStringLower(HMACSHA256.HashData(authorityKey, authorityBytes));
            var reviewedTarget = new ProjectionTarget(target.Revision, targetFingerprint);
            if (!WorkbenchProjection.Matches(template, projection, reviewedTarget)) return Missing("refused");

            var engine = await LocalMonitoring.TargetAsync(org, ct);
            if (engine.Id != placement.Engine || engine.Platform != template.Definition.Artifact.Platform)
                return Missing("refused");
            var network = await LocalBerths.DockerAsync(["network", "inspect", "--format", "{{.Id}} {{.Driver}}{{range $id, $member := .Containers}} {{$id}}/{{$member.Name}}{{end}}", target.NetworkId], ct);
            var members = network.Out.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (!network.Success || members is not [var id, "bridge", ..] || id != target.NetworkId ||
                stores.Any(store => !members.Contains(store.ContainerId + "/" + store.Host, StringComparer.Ordinal)))
                return Missing("unavailable");

            var directory = Path.GetDirectoryName(path)!;
            var hostPath = FileFor(directory, target.HostSettings.Reference);
            var storePaths = stores.Select(store => FileFor(directory, store.Identity.SecretReference)).ToArray();
            var hostBytes = ReadAccess(hostPath, target.HostSettings.Sha256);
            var storeBytes = stores.Select((store, index) => ReadAccess(storePaths[index], store.AccessSha256)).ToArray();
            var review = new ProjectionReview("resolved", projection, reviewedTarget);
            if (!materialize) return new(review, target.NetworkId, []);

            var settings = Decode<Dictionary<string, string>>(hostBytes);
            if (settings.Count != HostSettings.Length || HostSettings.Any(name => !settings.TryGetValue(name, out var value) || !SafeValue(value)))
                return Missing("refused");
            var policy = target.BootstrapEmptyStores ? "AutoMigrate" : "Validate";
            var environment = settings.Select(x => x.Key + "=" + x.Value).ToList();
            environment.Add("Elsa__Persistence__EntityFramework__Migrate__Policy=" + policy);
            for (var index = 0; index < stores.Count; index++)
            {
                var store = stores[index];
                var login = Decode<PgLogin>(storeBytes[index]);
                if (!SafeValue(login.Username) || !SafeValue(login.Password)) return Missing("refused");
                var connection = new DbConnectionStringBuilder
                {
                    ["Host"] = store.Host, ["Port"] = store.Port, ["Database"] = store.Database,
                    ["Username"] = login.Username, ["Password"] = login.Password
                };
                environment.Add((index == 0 ? "ConnectionStrings__Shared=" : "ConnectionStrings__Diagnostics=") + connection.ConnectionString);
            }

            return new(review, target.NetworkId, environment.ToArray());
        }
        catch (Exception error) when (error is JsonException or IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            // Access files and deserializer diagnostics may contain provider values.
            return Missing("unavailable");
        }
    }

    private static Inputs Missing(string reason) => new(new(reason), "", []);
    private static bool DockerId(string? value) => value is { Length: 64 } && value.All(c => char.IsAsciiHexDigitLower(c));
    private static bool Token(string? value) => value is { Length: > 0 and <= 63 } && Regex.IsMatch(value, @"\A[a-z0-9][a-z0-9_-]*\z");
    private static bool SafeValue(string? value) => value is { Length: > 0 and <= 8192 } && !value.Any(char.IsControl);
    private static bool ValidAccess(ProjectionSecretReference? reference, string hash) =>
        reference is { Id: var id, Revision: { Length: > 0 and <= 128 } revision } && id != Guid.Empty &&
        !revision.Any(char.IsControl) && ContainerRegistryReleases.IsDigest(hash);

    private static string FileFor(string directory, ProjectionSecretReference reference) =>
        Path.Combine(directory, "access", reference.Id.ToString("N"), WorkbenchProjection.Sha256(Encoding.UTF8.GetBytes(reference.Revision))[7..] + ".json");

    private static bool RegularPrivateFile(string path)
    {
        var file = new FileInfo(path);
        if (!file.Exists || file.Length is < 1 or > 262144 || file.LinkTarget is not null) return false;
        return OperatingSystem.IsWindows() || (File.GetUnixFileMode(path) &
            (UnixFileMode.GroupRead | UnixFileMode.GroupWrite | UnixFileMode.GroupExecute |
             UnixFileMode.OtherRead | UnixFileMode.OtherWrite | UnixFileMode.OtherExecute)) == 0;
    }

    private static T Read<T>(string file) => Decode<T>(File.ReadAllBytes(file));

    private static byte[] ReadAccess(string file, string sha256)
    {
        if (!RegularPrivateFile(file)) throw new InvalidDataException("The approved access revision is unavailable.");
        var bytes = File.ReadAllBytes(file);
        if (WorkbenchProjection.Sha256(bytes) != sha256) throw new InvalidDataException("The approved access revision changed.");
        return bytes;
    }

    private static T Decode<T>(byte[] bytes) =>
        JsonSerializer.Deserialize<T>(bytes, Strict) ?? throw new InvalidDataException("An approved projection file is unavailable.");
}
