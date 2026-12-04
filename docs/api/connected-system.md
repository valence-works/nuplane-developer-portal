# Connected system read contract

`GET /api/orgs/{organizationId}/system` returns the organization's visible services, environments, placements, projects, assigned resources and directed `relationships`. A dependency map can render those relationships directly. Use incoming relationships to find consumers and outgoing relationships to inspect a selected resource's configured dependencies. [Endpoint implementation](../../src/Portal/ConnectedSystemEndpoints.cs)

Every relationship has a string `kind` and two typed references. Each reference has a case-sensitive `kind` and a durable resource UUID. Resolve both ends against the collections in this same response. The organization ID together with the relationship kind and both typed references identifies a connection across reads, independent of display names, scene layout and array order.

```json
{
  "kind": "UsesPackageFeed",
  "source": { "kind": "Project", "id": "14b6afc0-b487-48c1-8aba-58970f62c877" },
  "target": { "kind": "Feed", "id": "dbb0252e-6b59-43bc-af52-f31d9f41aba6" }
}
```

| Relationship kind | Source → target | Configuration evidence |
| --- | --- | --- |
| `HasPlacement` | `Service` → `Placement` | The active placement names the logical service. |
| `AssignedToEnvironment` | `Placement` → `Environment` | The placement names its environment. |
| `Observes` | `Placement` → `Placement` | The deployed monitoring placement references the application in its approved execution. |
| `UsesImageProject` | `Placement` → `Project` | The placement names its source image project. |
| `UsesPackageFeed` | `Project` → `Feed` | The project has an assigned package feed. |
| `PublishesToRegistry` | `Project` → `Registry` | The project has an assigned destination registry. |

The server applies organization membership and project visibility before projecting the graph. Every endpoint of an issued relationship identifies a visible entity. An unassigned resource or detached placement contributes no relationship. The placement's optional recorded deployment is historical evidence exposed separately to owners. Reading this endpoint does not query running providers. The response carries `Cache-Control: no-store`. [Visibility and relationship assertions](../../tests/connected-system.mjs) · [Client graph tests](../../tests/business-graph.mjs)

## Review adding an HTTP monitor

An organization member can request `GET /api/orgs/{org}/system/deployment-previews/http-monitor/v1`. Supply the saved environment ID as `environment` and an active application **placement ID** as `application`. Omit `monitor` to propose creating a monitor, or pass a different visible placement ID in the same environment to propose reusing that service.

The response identifies the environment, selected placements and blueprint version. Each entry in `steps` has a stable ID, an action (`Create`, `Reuse` or `Update`), a title, an explanation and prerequisite step IDs. The `HttpEndpoint` binding points from the monitor to the application. Each unresolved requirement identifies its kind, affected resource and verification needed. The anonymous check requests an empty list of secret references. The data policy describes dedicated, retained storage for a new monitor and preservation of existing data for a reused monitor.

Harbor and Workbench retain the SHA-256 `fingerprint` in the review URL. It covers the plan, organization and relevant source revisions. Reopening the URL reads current configuration and offers an explicit refresh if that fingerprint differs. Cross-environment, inaccessible or detached placements return 404. Selecting the same placement twice returns 400. The request makes no provider call and grants no execution authority. [Architecture decision](../product/decisions/0003-deployment-change-preview.md) · [Authenticated API contract checks](../../tests/deployment-preview-api.mjs)

## Deploy monitoring on controlled Docker

A placement can refer directly to an authorized organization Berth launch. Its `projectId` is then null. `GET /system/direct-source` offers the running source from the current organization. A placement PUT supplies its launch and target explicitly. Project-backed placements can bind an existing local launch after selection. Both use the same tenant-scoped environment target.

All paths below are relative to `/api/orgs/{organizationId}/system/monitoring`. Reads require membership. Writes require an owner and the usual CSRF token.

| Request | Result |
| --- | --- |
| `GET /options?application={placement}` | Current local engine, running launch, qualified releases in `templates` and declared HTTP routes. |
| `PUT /placements/{placement}/binding` | Bind the selected launch and target with expected placement and environment revisions. |
| `POST /reviews` | Resolve the selected environment, application, target, launch, release and path. Persist an immutable plan and return its ID, SHA-256 fingerprint and expiring review ticket. |
| `GET /executions/open` | Read approved, unfinished executions in the organization. The result includes the application, environment, route and execution ID from each approved plan. This read uses the journal even when the runner is offline. |
| `GET /executions/{id}` | Read the exact plan, action receipts, dependencies, execution state and separately timestamped endpoint health. The response includes `canResume` for the approving owner when the execution is failed, uncertain, or ready to verify a dashboard check. |
| `POST /executions/{id}/approval-review` | Recheck the existing plan and issue a fresh ticket to its original approver after Owner is restored. The execution advertises this action with `canRenew`. |
| `POST /executions/{id}/approve` | Confirm a current fingerprint and owner ticket. A duplicate confirmation of an accepted plan returns the same ID. Renewing records `reapprovedUtc` and preserves the original approval and action receipts. |
| `POST /executions/{id}/resume` | Ask the worker to reconcile a failed or uncertain execution. It rechecks owner permission, reviewed source revisions and scoped provider identities before writing. |

An application can stop after its monitor starts. History continues recording unavailable samples. Once the same reviewed application is running, resuming the connection can complete without restarting the monitor. The plan retains the monitor receipt and volume and ties its endpoint relay to the reviewed launch, image, port and path. [Recovery scenario](../../tests/connected-monitoring.mjs)

Version 2 reviews explicitly authorize the original relay to reconnect to the same application container after restart. Each successful reconnection has a timestamped receipt. `connectionState` reports whether the approved binding is current. Replacing the application suspends the old binding and requires a separate review of the new container. The new review identifies its own monitor and dedicated history volume. Earlier executions and retained samples remain available. Historical version 1 approvals carry their original permissions. [Restart and replacement checks](../../tests/monitoring-reconnection.mjs)

The Uptime Kuma plan includes a versioned `dashboardCheck` and a read-only `check` action. After the runner starts the isolated Kuma instance and scoped relay, the execution waits at `AwaitingSetup`. The approving owner saves the reviewed check in Kuma and resumes verification. The worker compares the observed configuration and records the existing Kuma ID with the provider container ID. A missing, foreign or ambiguous configuration receives its own review state. [Dashboard workflow](../product/decisions/0004-connected-monitoring.md#uptime-kuma-dashboard-setup)

## Publish and inspect a connected-service run

`/api/orgs/{org}/system/connected-service-runs` stores the bounded v1 controlled-Docker qualification. Its two relationships are Kuma’s anonymous HTTP check of Orchard and Orchard’s use of PostgreSQL. [Example payload produced by Docker](../reviews/connected-services/observation.json) · [Architecture and provenance](../product/decisions/0005-connected-service-observations.md)

| Request | Who can use it | Result |
| --- | --- | --- |
| `GET` collection | Organization member | Summaries ordered by completion time, then run ID. An empty organization returns an empty list. |
| `GET /{runId}` | Organization member | Full immutable observation, including the times actually recorded by Kuma and the original and replacement container IDs. |
| `POST` collection | Organization owner with CSRF token | A validated new record returns 201. Repeating the same payload returns 200. Conflicting reuse of the ID returns 409. |

The producer’s v1 format accepts the qualified images, provider IDs, specific route, retained volumes, table counts and four ordered heartbeat phases. Validation rejects unknown fields and oversized data. The organization is part of the persisted key. Opening a record does not contact the Docker target. [Validation and persistence](../../src/Portal/ConnectedServiceRunEndpoints.cs) · [Permission and replay checks](../../tests/connected-service-runs.mjs)

## Read an attributed HTTP relationship

`GET /api/orgs/{org}/system/monitoring/environments/{environment}/observations/{monitor}` reads the exact monitoring placement and its application in the authorized environment. The response identifies the environment, application placement, monitor placement, and monitoring execution. Its state is **Responding**, **Degraded**, **ExpectedStop**, **Stale**, **Unknown**, or **Unavailable**. A supported observation includes its UTC source time, with an HTTP status when an attributed sample exists. Access to the organization and both placed resources is required.

An HTTP history monitor 2.0.0 records the relay process's generation on each sampled response. The runner verifies the same active binding around the sample read, and the portal rechecks placement and approval after the runner replies. Connection failures before a relay responds lack provenance. A previous generation's samples remain in the execution's retained history. A planned stop is reported from the exact local application lifecycle. An HTTP assessment describes that directed relationship. [Architecture and review](../reviews/layered-environment-map/placement-observation-review.md)

## Inspect an observed heartbeat

Members can read `GET /api/orgs/{org}/system/connected-service-runs/{runId}/impact`. It returns the run ID, completion time and ordered events. Each event identifies its Kuma heartbeat, observed time, optional independent check time, operating intent, freshness, Blog readiness and reason for the severity. The three service findings and the directed HTTP and database findings each carry a severity and an explanation. Selection uses the heartbeat ID within the run. The server derives every event from the immutable receipt at read time.

Version 2 of the owner submission adds a bounded `incident` with the expected running state, a 20-second interval and three independent checks of the replacement Orchard container. Two consecutive Down heartbeats with fresh process and Blog evidence establish Critical for this drill. A late check or a missing heartbeat breaks that evidence chain. A fresh direct title check on the running instance establishes Blog recovery. Existing v1 records still return the original payload and identify the deliberate stop. The same membership, owner, replay and size rules apply to both formats. [Example run](../reviews/orchard-severity/observation.json) · [Decision and qualification rules](../product/decisions/0006-observed-severity-and-impact.md)
