using System.Collections.Immutable;
using System.Text;
using System.Text.Json;
using Nuplane.Portal.Persistence;

internal static class TemplateChecks
{
    public static void Run()
    {
        var template = DeploymentTemplates.ById("orchard-core")!;
        var d = template.Definition;
        var a = d.Artifact;
        var volume = d.Requirements.Volume;
        var org = Guid.NewGuid();
        var binding = template.Bind(org, Guid.NewGuid(), "Retained");
        var image = new OciArtifact(d.Id, a.Registry, a.Repository, a.Reference, a.SourceDigest, a.Digest, a.Platform, "Unknown") { Template = binding };
        var launch = new BerthLaunch(Guid.NewGuid(), null, d.Settings.ContainerPort, d.Settings.AppPath, image, d.Name);
        var legacy = binding with { SchemaVersion = null, ContractDigest = null };
        BerthLaunch With(TemplateBinding b) => launch with { Source = image with { Template = b } };
        Require(DeploymentTemplates.ForLaunch(org, launch) == template);
        Require(DeploymentTemplates.ForLaunch(Guid.NewGuid(), launch) is null);
        Require(DeploymentTemplates.ForLaunch(org, launch with { AppPath = "/different" }) is null);
        foreach (var changed in new[] { image with { SourceDigest = a.Digest }, image with { Digest = a.SourceDigest },
            image with { Platform = "linux/arm64" }, image with { Reference = "latest" }, image with { Verification = "Verified" } })
            Require(DeploymentTemplates.ForLaunch(org, launch with { Source = changed }) is null);
        foreach (var changed in new[] { binding with { ContractDigest = a.Digest }, binding with { SchemaVersion = 2 },
            binding with { ContractDigest = null }, binding with { SchemaVersion = null }, binding with { Version = "2" }, binding with { MountPath = "/elsewhere" } })
            Require(DeploymentTemplates.ForLaunch(org, With(changed)) is null);
        var oldJournal = PortalJson.Encode(new BerthRun(With(legacy), image.Image + "@" + a.Digest, "Removed"));
        Require(!oldJournal.Contains("contractDigest") && !oldJournal.Contains("schemaVersion"));
        Require(DeploymentTemplates.ForLaunch(org, PortalJson.Decode<BerthRun>(oldJournal).Launch) == template);
        Require(DeploymentTemplates.ForLaunch(org, With(legacy with { Recipe = "Other" })) is null);

        var essentials = DeploymentTemplates.ById("elsa-essentials-development")!;
        var profile = essentials.Definition;
        Require(profile.Artifact is { Platform: "linux/arm64" } && profile.Artifact.SourceDigest == profile.Artifact.Reference);
        Require(profile.Readiness is { Path: "/health/ready", MediaType: "application/json", Shell: "default" });
        Require(profile.Requirements.Volume is { MountPath: "/app/data", InitializeFromImageUid: 1654 });
        Require(profile.Settings.Environment["ASPNETCORE_ENVIRONMENT"] == "Development");
        Require(!DeploymentTemplates.AcceptsLegacyReview(essentials));
        Require(DeploymentTemplates.Resolve(essentials.Bind(org, Guid.NewGuid(), "New")) == essentials);
        var engine = Guid.NewGuid().ToString("D");
        var development = new TemplatePlacement(Guid.NewGuid(), Guid.NewGuid(), 1, 1, "Development", "Essentials", engine);
        var staging = new TemplatePlacement(Guid.NewGuid(), Guid.NewGuid(), 1, 1, "Staging", "Essentials", engine);
        var scoped = essentials.Bind(org, Guid.NewGuid(), "New", staging);
        Require(scoped.VolumeName != essentials.VolumeName(org) && scoped.VolumeName != essentials.Bind(org, Guid.NewGuid(), "New", development).VolumeName);
        Require(staging.TargetId != development.TargetId && staging.SlotId != staging.Id);
        var pinned = profile.Artifact;
        var scopedLaunch = new BerthLaunch(Guid.NewGuid(), null, profile.Settings.ContainerPort, profile.Settings.AppPath,
            new(profile.Id, pinned.Registry, pinned.Repository, pinned.Reference, pinned.SourceDigest, pinned.Digest,
                pinned.Platform, "Unknown") { Template = scoped }, profile.Name);
        Require(DeploymentTemplates.ForLaunch(org, scopedLaunch) == essentials);
        Require(DeploymentTemplates.ForLaunch(org, scopedLaunch with
        {
            Source = scopedLaunch.Source! with { Template = scoped with { VolumeName = essentials.VolumeName(org) } }
        }) is null);

        // A second definition exercises the schema without adding a provider, deployable app or catalog entry.
        var sample = d with { Id = "fixture", Version = "1", Settings = new(8080, "/app", ImmutableDictionary<string, string>.Empty),
            Dependencies = new(), Readiness = new("/ready", "text/plain", [new(200, "ok", "Healthy")]) };
        var loaded = Read(sample);
        Require(loaded.Bind(org, Guid.NewGuid(), "New") is { Database: null, Recipe: null, ReadinessPath: "/ready" });
        Require(DeploymentTemplates.ById("fixture") is null && !DeploymentTemplates.AcceptsLegacyReview(loaded));
        Require(Read(sample with { Settings = sample.Settings with { ContainerPort = 8081 } }).ContractDigest != loaded.ContractDigest);
        foreach (var invalid in new[] { sample with { SchemaVersion = 2 }, sample with { Artifact = a with { Digest = "latest" } },
            sample with { Settings = sample.Settings with { ContainerPort = -1 } },
            sample with { Requirements = new("NativeLocalDocker", volume with { ClaimFile = "berth.json" }) },
            sample with { Requirements = new("Cloud", volume) }, sample with { Requirements = new("NativeLocalDocker", volume with { ClaimFile = "../shared.json" }) },
            sample with { Dependencies = new(new("SQLite", "unbound", volume.MountPath + "/db")) },
            sample with { Dependencies = new(new("SQLite", volume.Id, volume.MountPath + "/../outside/db")) },
            sample with { Readiness = sample.Readiness with { Responses = [new(200, "ok", "Healthy"), new(200, "ok", "Degraded")] } },
            sample with { Readiness = profile.Readiness },
            sample with { Requirements = profile.Requirements },
            profile with { Readiness = profile.Readiness with { Shell = "other" } },
            profile with { Requirements = profile.Requirements with { Volume = profile.Requirements.Volume with { InitializeFromImageUid = 0 } } },
            sample with { Lifecycle = d.Lifecycle with { Remove = "DeleteVolume" } } })
        {
            try { Read(invalid); } catch (InvalidDataException) { continue; }
            throw new Exception("Invalid deployment template accepted.");
        }
        var json = PortalJson.Encode(sample);
        RejectJson(json.Insert(1, "\"customCommand\":\"override\","));
        RejectJson(json.Replace("\"containerPort\":8080", "\"containerPort\":\"8080\"", StringComparison.Ordinal));
        Console.WriteLine("Deployment template contract, review pins, typed requirements and historical Orchard binding passed.");
    }

    private static void RejectJson(string json)
    {
        try { DeploymentTemplate.Read(Encoding.UTF8.GetBytes(json)); }
        catch (JsonException) { return; }
        throw new Exception("Invalid deployment template JSON was accepted.");
    }

    private static DeploymentTemplate Read(TemplateDefinition d) => DeploymentTemplate.Read(JsonSerializer.SerializeToUtf8Bytes(d, PortalJson.Options));
    private static void Require(bool value)
    {
        if (!value) throw new Exception("Unexpected deployment template behavior.");
    }
}
