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
| `UsesImageProject` | `Placement` → `Project` | The placement names its source image project. |
| `UsesPackageFeed` | `Project` → `Feed` | The project has an assigned package feed. |
| `PublishesToRegistry` | `Project` → `Registry` | The project has an assigned destination registry. |

The server applies organization membership and project visibility before projecting the graph. Every endpoint of an issued relationship identifies a visible entity. An unassigned resource or detached placement contributes no relationship. The placement's optional recorded deployment is historical evidence exposed separately to owners. Reading this endpoint does not query running providers. The response carries `Cache-Control: no-store`. [Visibility and relationship assertions](../../tests/connected-system.mjs) · [Client graph tests](../../tests/business-graph.mjs)

## Review adding an HTTP monitor

An organization member can request `GET /api/orgs/{org}/system/deployment-previews/http-monitor/v1`. Supply the saved environment ID as `environment` and an active application **placement ID** as `application`. Omit `monitor` to propose creating a monitor, or pass a different visible placement ID in the same environment to propose reusing that service.

The response identifies the environment, selected placements and blueprint version. Each entry in `steps` has a stable ID, an action (`Create`, `Reuse` or `Update`), a title, an explanation and prerequisite step IDs. The `HttpEndpoint` binding points from the monitor to the application. Each unresolved requirement identifies its kind, affected resource and verification needed. The anonymous check requests an empty list of secret references. The data policy describes dedicated, retained storage for a new monitor and preservation of existing data for a reused monitor.

Harbor and Workbench retain the SHA-256 `fingerprint` in the review URL. It covers the plan, organization and relevant source revisions. Reopening the URL reads current configuration and offers an explicit refresh if that fingerprint differs. Cross-environment, inaccessible or detached placements return 404. Selecting the same placement twice returns 400. The request makes no provider call and grants no execution authority. [Architecture decision](../product/decisions/0003-deployment-change-preview.md) · [Authenticated API contract checks](../../tests/deployment-preview-api.mjs)
