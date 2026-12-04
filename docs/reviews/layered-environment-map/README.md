# Follow a configured environment into its evidence

An operator starts in Environments or the existing Business Map and wants to find a resource, explain what it connects to, and inspect evidence of its deployment. The optional layered view uses three addressable levels in the same shell. **Environments** chooses scope, **Resources** follows the existing graph and shared inspector, and **Deployment evidence** opens the selected service placement's exact authorized receipt or monitoring execution. A plain Business Map bookmark opens the existing view. The resource drawing and the readable relationship list describe the same directed bindings. [Approved design study](https://packboat-environment-design-study.sfmskywalker.chatgpt.site/) · [Delivery sequence](https://github.com/valence-works/packboat/issues/64#issuecomment-7391403107)

Switching environments preserves a selected logical service, including when it has no placement in the new scope. An addressable missing selection stays unavailable until the operator changes it. Selection links focus the resource inspector, layer links focus the new heading, and both diagram and text reflow at narrow widths. A failed configuration read can be retried through the existing read path.

## Architecture review at d30cf458

Use the authorized inventory and typed relationships from decision 0002. An authorized placement can carry an exact hosted operation receipt or local launch, or the monitoring execution that observes its approved application binding. A hosted operation completion supplies a receipt. The current Hosted Berth observation concerns a separate provider read. The monitoring execution supplies an endpoint sample and timestamp when supported. It has no addressable sample history. Whole-service and environment runtime observation remain unavailable in this graph. [Configured relationships](../../product/decisions/0002-system-identities.md) · [Monitoring evidence](../../product/decisions/0004-connected-monitoring.md)

The #51/#52 records have an organization, run and run-local service identity. They have no explicit environment, placement, deployment or execution association. Keep **Recorded observations** as an organization-scoped link to the existing Connected services view, with the selected environment and resource carried for return navigation. The archived map uses the server's selected heartbeat assessment, exact UTC time, source, operating intent and supporting-evidence freshness. Show a recorded direct failure at its affected service and a degraded HTTP path as dependency impact. Text identifies both when effects are static. A manual toggle and operating-system reduced motion pause animation. The manual preference stays in the browser. Only a separate, reviewed provenance contract could attribute an archived result to a configured placement. [Recorded-system boundary](../../product/decisions/0005-connected-service-observations.md) · [Observed severity](../../product/decisions/0006-observed-severity-and-impact.md)

Acceptance uses real configured database records and the controlled Orchard drill. The browser checks the environment and resource deep links, missing placement, exact receipt, a recorded Critical Orchard and Degraded HTTP path, the planned stop, unknown PostgreSQL, recovery, timestamps, motion controls, focus, Back and Forward, 320px reflow and zero inspection writes. The shared configuration editor and #67 C4 evidence retain their separate scope.


## Signed-in implementation evidence

The developer used an isolated SQLite workspace and the existing organization system API. Both qualification records replay the original captured Docker evidence through Packboat's authorized archive. The screenshots display that past run and its server-selected assessment. The browser test issued zero inspection writes.

| View | Observation |
| --- | --- |
| [Environment layer](environments.jpg) | Configured scope and placement counts with unavailable runtime observation |
| [Desktop resource layer](resources.jpg) | Directed configured bindings, readable relationships and the shared inspector |
| [Tablet resource layer at 768px](tablet.jpg) | The same selection on a narrower viewport |
| [Missing placement at 320px](compact-missing.jpg) | The logical service remains selected with its missing placement stated |
| [Recorded Orchard outage](recorded-critical.jpg) | Heartbeat #6 localizes Critical to Orchard. Smoke and a separate label mark the degraded HTTP dependency |
| [Recorded outage at 320px](compact-recorded.jpg) | The historical assessment and static status labels remain readable with reduced motion |

The [focused browser test](../../../tests/layered-environment-map.mjs) verifies keyboard focus, typed relationships, scope changes, bookmarks and browser history, permission boundaries, expected stop, recovery, paused effects and OS reduced motion. The existing [server impact tests](../../../tests/connected-service-runs.mjs) check stale corroboration, heartbeat gaps and the direct-failure threshold. The full database lanes additionally inspect the exact authorized hosted receipt generated by their controlled fixture.

From a built checkout, run `node tests/slice.mjs Sqlite --layered-map`. The test also runs inside the existing First slice database matrix.
