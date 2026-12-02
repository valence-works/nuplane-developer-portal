# 0006 · Explain severity at an observed instant

## Architecture review at 0e9e869

An operator has opened the Orchard system and wants to know what failed, which dependency was affected and whether the Blog recovered. The [existing receipt](../../reviews/connected-services/observation.json) records Kuma heartbeat #2 Down at 21:23:58.436 UTC. The [producer](../../../tests/connected-applications.mjs) deliberately stopped Orchard for that phase. A later Up proves that the selected liveness route responded. The database table counts bracket the replacement. They supply no database sample at the time of the outage. [Recorded-system decision](0005-connected-service-observations.md) · [Issue #52](https://github.com/valence-works/packboat/issues/52)

The [product epic](https://github.com/valence-works/packboat/issues/15) gives the backend authority over severity, readiness and freshness. A client-side color rule or a wall-clock lookup on each page would let three views disagree and turn archived events into current alarms. Keep one read-only, organization-scoped projection beside the immutable run. A heartbeat ID identifies an event within a run. Reuse the existing three routes, authorization, store and review flow. The projection fetches no running providers. Existing v1 records remain valid and retain their original bytes.

## Rules for the Orchard qualification

| Recorded evidence | Assessment at that time |
| --- | --- |
| The v1 qualification stops Orchard as planned and Kuma records Down | Expected stop. The HTTP check was unavailable. Kuma was still reporting. |
| First Down during a controlled process-exit drill with Orchard expected to run | Warning for Orchard. The Kuma → Orchard HTTP dependency is degraded. |
| Two consecutive Down rows within two configured intervals, with the original instance observed exited and an independent Blog request unable to reach it | Critical for the recorded Orchard outage. The scope is this application and this interval. |
| Fresh Up, same instance running, direct GET of the Blog confirms the original title | Recovered. Report the independently observed Blog readiness. |
| An Up with only the liveness probe, missing database observation, or supporting evidence outside its time window | Report only the observed fact. Readiness or dependency health without a contemporaneous check is unknown. A gap breaks evidence of consecutive failure. |

Kuma’s own heartbeat proves it was reporting. Its failed check identifies the affected HTTP path. The Orchard → PostgreSQL dependency is configured, but the monitor did not check PostgreSQL. Never propagate application severity upstream to the database. An archived run has a completion time and provides no current health. Recent evidence for this 20-second check means the corroboration is within two intervals of the selected sample. Include exact UTC times and identify stale corroboration.

## Operator journey and verification

In **Connected services**, select a heartbeat by keyboard or pointer. The incident assessment names the event, timestamp, severity, operating intent, direct-readiness evidence and the two dependency effects. Harbor facilities, Workbench services and Business map edges use that same assessment. Moving between surfaces or reopening a link keeps the run, heartbeat and service. Earlier bookmarks start at the latest sample. An invalid event needs an explicit new selection. Keep the existing empty, authorization and unavailable states. No new visual vocabulary or runtime controls are required.

Keep the v1 planned stop intact. Extend the producer with a distinct version 2 controlled process-exit drill on the disposable Orchard application after its retained data has been verified. Capture real sequential Kuma rows and direct Docker and Blog checks on the same instance. Label this as a test of a service expected to run. The signed-in staging review must use the original v1 record and a newly recorded v2 run, identify their source as controlled Docker, and compare the same server evidence across all three views.

## Implementation and qualification

[PR #88](https://github.com/valence-works/packboat/pull/88) implemented the read projection and selected-event navigation. The deployed portal was verified against the original v1 record and the v2 process-exit drill. Heartbeat #6 met the two-sample threshold. Heartbeat #7 included independent Blog readiness evidence. [Staging screenshots and release receipt](../../reviews/orchard-severity/README.md#signed-in-staging-review) · [Temporal boundary and authorization checks](../../../tests/connected-service-runs.mjs)
