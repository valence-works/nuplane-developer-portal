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

## Signed-in staging review

Open the [Critical heartbeat in Harbor](https://nuplane-staging-portal.wittycoast-135561b3.westeurope.azurecontainerapps.io/?view=harbor-connected-services&organization=69ba51e9-d39d-4fec-97df-5a446edf79bc&project=bb8228fe-cdf8-416d-b42c-5ac81b096ea2&observation=cadd4fc6-9538-4dd7-b4bf-905bf9b62fb4&service=orchard&heartbeat=6) while signed in to Contoso Staging. Switch to **Workbench** or **Business map** to follow the same selected event. Select **heartbeat #7** to inspect recovery. Each screenshot below comes from the running Azure staging portal.

The portal ran [`7e6922df`](https://github.com/valence-works/packboat/commit/7e6922dfa9d3c65abd77a32387ee448f8b0e8577) and served 100% of staging traffic. One owner saved the new controlled-Docker record. The original planned-stop record and existing Hello deployment were verified before and after the rollout. Hello returned HTTP 200 on its previous revision. The worker kept its existing revision. The inspection issued zero API writes. [Staging receipt](staging.json) · [Software PR #88](https://github.com/valence-works/packboat/pull/88) · [Two-provider qualification](https://github.com/valence-works/packboat/actions/runs/46983730596)

### Harbor

Heartbeat #6 marks Orchard Critical, Kuma Reporting and PostgreSQL Unknown. Select each facility for its evidence.

![Harbor showing the Critical Orchard heartbeat, the three facilities and the evidence for the affected HTTP dependency](staging-harbor.jpg)

### Workbench

The service inventory gives the same assessment and shows the retained evidence alongside each service.

![Workbench showing Critical for Orchard, Reporting for Kuma and Unknown for PostgreSQL at heartbeat six](staging-workbench.jpg)

### Business map

Follow the two arrows. Kuma’s HTTP check of Orchard was degraded. The Orchard database connection has no check at this instant.

![Business map showing the degraded HTTP check and unknown database dependency alongside the same Critical event](staging-business-map.jpg)

Compare the [original planned stop](staging-expected-stop.jpg), [first failure](staging-warning.jpg), [verified Blog recovery](staging-recovered.jpg) and [compact Harbor](staging-compact.jpg).
