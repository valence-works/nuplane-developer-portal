# Inspect the Orchard outage

Select a heartbeat in **Connected services** to see what the operator knew at that instant. Harbor shows the three facilities, Workbench lists the services, and the Business map shows the directed dependencies. Each view retains the selected run, service and heartbeat in its URL. The assessment comes from the same organization-scoped read in all three views. [Architecture review](../../product/decisions/0006-observed-severity-and-impact.md) · [API contract](../../api/connected-system.md#inspect-an-observed-heartbeat)

| Recorded event on 2 December 2026 (UTC) | Orchard | Evidence and impact |
| --- | --- | --- |
| Original qualification #2 · 21:23:58.436 | Expected stop | The operator stopped Orchard deliberately. Kuma recorded Down. |
| Process-exit drill #5 · 22:04:34.302 | Warning | Orchard was expected to run. Kuma recorded Down. Docker found it exited and a direct request could not reach the Blog. |
| Process-exit drill #6 · 22:04:54.303 | Critical | A second consecutive Down and independent checks corroborated the outage on the same instance. Kuma was reporting and its HTTP dependency was degraded. |
| Process-exit drill #7 · 22:05:14.304 | Recovered | After restarting the same instance, Kuma recorded Up and a direct request confirmed the original Blog title. |

PostgreSQL and its connection to Orchard remain **Unknown** in each assessment. The retained 16 tables were counted across replacement. The monitor checked Orchard’s HTTP route. These observations describe a completed run on controlled Docker.

[Original planned stop](../connected-services/observation.json) · [Recorded drill with exact container IDs, observed times and direct checks](observation.json) · [Evidence-producing scenario](../../../tests/connected-applications.mjs)

To reproduce the drill from the repository root with Docker and the web project's Playwright browser available, run `node tests/connected-applications.mjs --severity`. The command provisions a disposable system, persists local evidence under `.artifacts/connected-applications/<run-id>/` and cleans up its runtime resources. Omit the flag for the original four-heartbeat qualification.
