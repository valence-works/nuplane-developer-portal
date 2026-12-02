namespace Nuplane.Portal;

internal static partial class ConnectedServiceRunEndpoints
{
    private sealed record Finding(string Severity, string Detail);
    private sealed record ServiceImpact(Finding Orchard, Finding Postgres, Finding Kuma);
    private sealed record RelationshipImpact(Finding Http, Finding Database);
    private sealed record ImpactEvent(int HeartbeatId, string ObservedUtc, string? CheckedUtc, string Label, string Status,
        string Severity, string Reason, string Intent, string Freshness, string Readiness, ServiceImpact Services, RelationshipImpact Relationships);

    private static object Impact(Observation run)
    {
        var events = run.Heartbeats.Select(QualificationEvent).ToList();
        if (run.Incident is { } incident)
        {
            var window = TimeSpan.FromSeconds(incident.IntervalSeconds * 2);
            for (var i = 0; i < incident.Samples.Length; i++)
                events.Add(DrillEvent(incident.Samples[i], i == 0 ? null : incident.Samples[i - 1], window));
        }
        return new { run.RunId, run.CompletedUtc, Events = events };
    }

    private static ImpactEvent QualificationEvent(Heartbeat heartbeat)
    {
        var stopped = heartbeat.Phase == "outage";
        var label = heartbeat.Phase switch
        {
            "initial" => "Initial observation",
            "outage" => "Planned stop",
            "recovered" => "Application reopened",
            _ => "Monitor reopened"
        };
        var finding = stopped
            ? new Finding("Expected stop", "Orchard was deliberately stopped for the qualification. Kuma recorded Down.")
            : new Finding("Available", "Kuma received a response from the Orchard liveness route.");
        var http = stopped ? new Finding("Expected stop", "The planned stop interrupted the HTTP check of /health/live.") : AvailableHttp;
        return Event(heartbeat.Id, heartbeat.ObservedUtc, null, label, heartbeat.Status, finding,
            stopped ? "Planned qualification stop." : "Orchard was expected to run.",
            "Kuma recorded this heartbeat. There is no separate process or Blog check for this sample.",
            "Unknown. The liveness check does not verify the Blog title.", http);
    }

    private static readonly Finding AvailableHttp = new("Available", "Kuma's HTTP check of /health/live returned Up.");
    private static readonly Finding DegradedHttp = new("Degraded", "Kuma's HTTP check of /health/live returned Down.");

    private static ImpactEvent DrillEvent(DrillSample sample, DrillSample? previous, TimeSpan window)
    {
        var observed = Timestamp(sample.ObservedUtc);
        var checkedAt = Timestamp(sample.CheckedUtc);
        var fresh = checkedAt - observed <= window;
        var previousObserved = previous == null ? (DateTimeOffset?)null : Timestamp(previous.ObservedUtc);
        var previousChecked = previous == null ? (DateTimeOffset?)null : Timestamp(previous.CheckedUtc);
        var immediatelyFollows = previous != null && (long)previous.Id + 1 == sample.Id;
        var consecutive = previous is { Status: "Down" } && immediatelyFollows && observed - previousObserved <= window;
        var priorExit = previous != null && previousChecked <= observed && previousChecked - previousObserved <= window && VerifiedExit(previous);

        var freshness = fresh ? "The direct check was within 40 seconds of this heartbeat."
            : "Stale direct check: more than 40 seconds after this heartbeat.";
        if (previous != null && !immediatelyFollows)
            freshness += $" The gap between heartbeat IDs #{previous.Id} and #{sample.Id} breaks the sequence.";
        else if (previous != null && observed - previousObserved > window)
            freshness += $" The gap since heartbeat #{previous.Id} exceeded 40 seconds.";
        else if (sample.Status == "Down" && previousChecked > observed)
            freshness += " The preceding direct check was recorded after this heartbeat.";

        Finding finding;
        string readiness;
        if (sample.Status == "Up")
        {
            var recovered = fresh && sample.ContainerState == "running" && sample.Blog == "TitleVerified";
            finding = recovered ? new("Recovered", "The liveness route responded, and a direct request verified the Blog title on the same running Orchard instance.")
                : new("Available", "The liveness route responded. Its response alone does not establish Blog readiness.");
        }
        else if (consecutive && fresh && priorExit && VerifiedExit(sample))
            finding = new("Critical", "Two consecutive Down heartbeats and fresh checks of the same exited instance corroborated the Orchard outage.");
        else
            finding = new("Warning", "Kuma recorded Down while Orchard was expected to run. This sample does not establish a sustained outage.");

        if (!fresh) readiness = "Unknown. The direct Blog check was outside the observation window.";
        else if (sample.Blog == "Unreachable") readiness = "The direct request could not reach the Blog.";
        else if (sample.ContainerState == "running") readiness = "The direct request verified the Blog title on the running Orchard instance.";
        else readiness = "Unknown. The Blog title and exited-container observations disagree.";

        var label = sample.Status == "Up" ? "Recovery check" : previous == null ? "First drill failure" : "Second drill failure";
        return Event(sample.Id, sample.ObservedUtc, sample.CheckedUtc, label, sample.Status, finding,
            "Orchard was expected to run during the controlled process-exit drill.", freshness, readiness,
            sample.Status == "Up" ? AvailableHttp : DegradedHttp);
    }

    private static DateTimeOffset Timestamp(string value)
    {
        if (Instant(value, out var time)) return time;
        throw new InvalidDataException("Invalid timestamp in a stored connected-service observation.");
    }

    private static bool VerifiedExit(DrillSample sample) => sample.ContainerState == "exited" && sample.Blog == "Unreachable";

    private static ImpactEvent Event(int id, string observed, string? checkedUtc, string label, string status, Finding orchard,
        string intent, string freshness, string readiness, Finding http) =>
        new(id, observed, checkedUtc, label, status, orchard.Severity, orchard.Detail, intent, freshness, readiness,
            new(orchard, new("Unknown", "PostgreSQL was not checked at this instant. Table counts bracket the replacement."),
                new("Reporting", "Kuma wrote this heartbeat to its history.")),
            new(http, new("Unknown", "Orchard uses PostgreSQL. This heartbeat contains no observation of that connection.")));
}
