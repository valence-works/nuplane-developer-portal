# Attribute an endpoint observation to an environment placement

**Architect approved the bounded endpoint projection.** Source and existing evidence reviewed at `0ed520fd6befac1e1ecfd3dd02a726cc3121c854`. The operator starts at a configured environment, follows an observed HTTP relationship to its application placement, and opens the exact monitoring execution for the source and time of the observation. [#64](https://github.com/valence-works/packboat/issues/64) · [Approved v5 design](https://packboat-environment-design-study.sfmskywalker.chatgpt.site/) · [Merged layered map](https://github.com/valence-works/packboat/pull/99)

## Decision requested

Approve a server-owned, read-only projection of **one currently bound HTTP monitor relationship** in the selected environment. Reuse the existing approval and placement identities. Require the runner to attest that the sample belongs to the reviewed binding that was active when it was collected. The first implementation can qualify the existing v2 HTTP history monitor on controlled Docker. It can identify a degraded HTTP path and link to the affected application placement, with whole-service and whole-environment runtime observation still unavailable.

This needs a narrow read contract and a source provenance check. The approved monitoring plan already supplies the authoritative association. An additional placement mapping, user-managed link, or import of historical qualifications would duplicate that identity. The existing execution inspector can continue showing its retained evidence while the projection is under review.

## Current authority

| Evidence source | What it can establish today |
| --- | --- |
| Organization system inventory | An authorized `HasPlacement` and `AssignedToEnvironment` link establish the logical service and environment. The monitor placement's `MonitoringExecutionId` and the execution's application ID establish the configured `Observes` edge when both placements are visible. The edge survives changes to the deployment being observed. |
| Approved monitoring execution | The immutable plan includes organization, environment, both application and monitor placement identities, reviewed revisions, runner target, launch, runtime revision, image digest, port and path. `CurrentPlacement` compares the active placement and its environment, service and project revisions against that plan. Completed actions and reconnections retain their evidence. |
| Runner endpoint read | HTTP history reads the latest retained sample and reports its source time, HTTP status and freshness. The history monitor marks a sample stale after 45 seconds. Kuma has a separate 60-second threshold and checked provider identity. The execution read can retain a sample when the application, placement or check changes. The sample envelope carries no identity for the relay attachment that produced the row. |
| Local Berth and hosted deployment | A local launch ID identifies the reviewed launch. The runner distinguishes an intentional local stop from an exit. The ordinary Berth read can reconcile and save its journal, so the map needs the existing observation-only path or a reviewed equivalent. A hosted operation identifies the authorized historical receipt. Hosted Berth's separate owner-only provider observation describes the current configured target at its own timestamp. |
| #51/#52 connected-service runs | The immutable organization run and run-local heartbeat have a source timestamp, direct findings and dependency findings. Their schema supplies no environment, placement, deployment or execution ID. Keep their assessment and the approved historical smoke and fire in **Recorded observations**. |

[System identities decision](../../product/decisions/0002-system-identities.md) · [System graph read](../../../src/Portal/ConnectedSystemEndpoints.cs) · [Monitoring plan and current placement](../../../src/Persistence/MonitoringDeployment.cs) · [Execution read](../../../src/Portal/MonitoringEndpoints.cs) · [Runner sampling](../../../src/Runner/LocalMonitoring.cs) · [Local Berth observation](../../../src/Runner/LocalBerths.cs) · [Hosted target read](../../../src/Portal/HostedBerthEndpoints.cs) · [Archived severity decision](../../product/decisions/0006-observed-severity-and-impact.md)

## Why the current sample is insufficient

The two successful Linux AMD64 post-merge lanes at `0ed520f` retain the following controlled results. The HTTP monitor received a recent 503 while the execution and connect action were both **Failed**. The execution read reported no connection-change flag on those samples. Recovery kept the same execution and retained sample. Also, the first recovered Up sample precedes the database's connect completion timestamp in both lanes. The receipt commit time cannot identify the first sample on the recovered binding.

| Portal database | Failed binding sample | Recovered sample | Connect receipt completed |
| --- | --- | --- | --- |
| SQLite | 01:39:37.211254 UTC · HTTP 503 | 01:39:57.215538 UTC · HTTP 200 | 01:40:02.2174345 UTC |
| SQL Server | 01:39:46.516060 UTC · HTTP 503 | 01:40:06.520300 UTC · HTTP 200 | 01:40:14.1067978 UTC |

The authority and placement receipts exercise reassignment while the original container stays running. Both relay repair boundaries finished in **NeedsReview** with zero replacement probes. These are execution and race proofs. They do not yet qualify a map projection. [Exact-main First slice run](https://github.com/valence-works/packboat/actions/runs/47243681078) · [Binding recovery test](../../../tests/connected-monitoring.mjs) · [Placement race test](../../../tests/monitoring-authority.mjs)

## Proposed boundary

1. Resolve the visible application and monitor placements through the existing organization system read. Require the issued edge, the same authorized environment, the reviewed execution and current deployment association. Preserve existing project and owner visibility. Recheck the relevant authority and revisions before presenting a provider reply as current when a placement, approval, launch or execution can change during the read.
2. Require a completed binding and provider evidence for the exact target, launch, runtime revision and observed endpoint. The runner must establish that an eligible sample was recorded while that binding was in force. An attachment receipt or generation and a source sample watermark are candidate inputs. Prefer proving the boundary from an existing runner receipt and sample when the source can do so reliably. Changes to the embedded monitor or relay affect the component fingerprint, so any required producer change needs a versioned contract that preserves existing approved executions and retained history. Until attributable evidence exists, keep the current assessment unknown and allow the execution inspector to show retained records.
3. Return only the authorized relationship, assessments, effective sample time, source label and exact execution reference the existing inspector can reopen. Use the existing source freshness rules. Keep the read scoped to the selected environment and bound it to supported observations. The first proof needs one relationship. A fleet-wide read and a separate durable observation stream need their own evidence of value.
4. Emit an HTTP dependency assessment separately from direct application state. An attributable fresh response can show **HTTP responding**. An attributable fresh Down can show **Degraded HTTP dependency** with static text and optional smoke anchored to that relationship. A fresh Down alone cannot establish direct Critical. A missing source stays **Unavailable**. A configured source with no currently attributable sample stays **Unknown**. **Stale** retains its actual sample time and has no current alarm. **Expected stop** requires an explicit lifecycle observation of the exact bound runtime. Reserve direct fire for a separately reviewed, corroborated direct failure with supported operating intent.

The operator keeps the existing environment, placement selection and shared inspector. Any environment-level attention marker points to the exact affected relationship and states the evidence scope. Motion is supplemental to static text and follows pause and OS reduced motion. Project destinations and provider actions remain in their existing workflows. [Read-only map review](README.md) · [Monitoring approval and reconnect policy](../../product/decisions/0004-connected-monitoring.md)

## Bounded evidence after approval

Use the existing controlled Docker fixture, including its deliberate failed binding and same-instance recovery, when the shared runtime window is free. Reopen the environment, visible placement and exact execution as an authorized member. Prove one real attributed HTTP response and one degraded HTTP relationship after a completed binding. Hold a provider reply across reassignment or reconnection to verify that an old sample cannot illuminate the replacement. Verify the setup-time 503, stale sample, unavailable source and exact intentional stop stay distinct. Keep any unsupported direct health unknown and confirm that the archived Orchard drill remains unchanged.

Use one separate environment with no qualifying observation to exercise isolation, along with a denied or hidden placement. Record source time, execution ID, affected graph edge, selected placement and screenshots at desktop and 320px. Verify keyboard scope, bookmark return, pause, OS reduced motion and zero inspection writes. Run both provider lanes on the reviewed head. This evidence qualifies the bounded #64 read. [#67 has its own architecture evidence gate](https://github.com/valence-works/packboat/issues/67).


## Implementation review

The versioned **HTTP history monitor 2.0.0** records an identifier returned by the relay with each response. This identifies the relay process that served it, including a response received late after a reconnect. The runner reads the current identifier through the exact verified container's private tmpfs before and after the sample read. A socket failure before the relay responds leaves the row's binding empty. The execution can still show that sample in its retained history. Existing approved monitor releases and their storage keep their original fingerprints and behavior.

The new organization-scoped read accepts the selected environment and monitor placement. It resolves both visible placements, the exact approved execution and the completed monitor and relay receipts, then rechecks the placement, execution and approval after the asynchronous runner read. The layered map shows the result on its selected HTTP relationship and links to the existing execution review. The dependency label, source and UTC time stay visible with animation paused. Direct runtime health and environment health have their own evidence boundary.

## Signed-in controlled evidence

A signed-in developer opened the **Monitoring staging** application placement and verified the responding endpoint. The fixture suspended the reviewed process inside the running application container. The bound relay recorded HTTP 503 on that relationship. Resuming the same process produced a new HTTP 200. The map and execution link used the same placement and environment throughout.

| View | Result |
| --- | --- |
| [Desktop responding](placement-observation/responding.jpg) | The exact application placement and HTTP 200, with the source and UTC time |
| [Desktop degraded](placement-observation/degraded.jpg) | The 503 marks the HTTP dependency in the observation and the map's Observes relationship |
| [320px degraded with reduced motion](placement-observation/compact.jpg) | Static labels and source time remain visible, and the inspector stacks below the graph |

The [observation receipt](placement-observation/observation.json) records the attributable 200 and 503, recovery, unavailable source, a sample aging in flight, stale evidence, the expected stop and the reconnect boundary. The test suspends sampling through the relay restart so the old generation remains in the history. The read stays unknown until the new relay supplies a sample. A separate held successful reply ends in 404 when the monitor placement is detached before the response reaches the Portal. The existing reassignment fixture also checks the projected state after moving the application.

The [signed-in test](../../../tests/placement-observation-browser.mjs) verifies keyboard entry to the exact execution, return to its bookmark, pause across reload, OS reduced motion, tenant and environment scope, reflow and zero inspection writes. Run `node tests/slice.mjs Sqlite --monitoring` from a built checkout, or use the existing full First slice matrix for both database providers.
