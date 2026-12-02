# Recovering an approved HTTP binding

An owner approved one monitor and one route. The test stopped the reviewed application after the monitor started and before its final HTTP binding. The same owner signed in again and found the failed execution under **Open monitoring deployments**. Both Workbench and Harbor reopened its recorded steps. [Architecture review](../../../product/decisions/0004-connected-monitoring.md#approval-and-recovery-review) · [Test scenario](../../../../tests/connected-monitoring.mjs) · [Both Linux database runs](https://github.com/valence-works/packboat/actions/runs/46965654885)

## What happened on controlled Docker

These images and receipts come from the SQL Server run against the project-published application and its declared `/demo/hello` endpoint. The portal stored the deployment journal in SQL Server. The monitor recorded its HTTP samples in its own SQLite history volume. [Docker and journal evidence](receipt.json)

| Observation | Deployment | Monitor creates | Relay creates |
| --- | --- | ---: | ---: |
| Application stopped after the monitor started | Failed, four actions confirmed | 1 | 0 |
| New owner session after worker restart | Same failed execution reopened | 1 | 0 |
| Application restarted, relay created, acknowledgement lost | Uncertain | 1 | 1 |
| Second worker restart and reconciliation | Succeeded, with HTTP 200 | 1 | 1 |

Container `dc3294d9cbe3` kept its Docker ID, creation time, start time and zero restarts throughout. Its journal action remained at one attempt. The original history volume still contained sample #1, HTTP 503 at `2026-12-02T20:52:35.721846+00:00`. After recovery the same monitor observed HTTP 200. The connection recorded two attempts. The stopped application prevented the first. The second created the relay. After the acknowledgement was lost, the worker found that relay by its original claim. Docker recorded just one relay creation. [Provider inspections and assertions](../../../../tests/monitoring-binding-proof.mjs)

![Harbor shows four confirmed actions, the failed HTTP connection and a Down sample](harbor-binding-failed.jpg)

![Workbench shows the confirmed actions and subsequent HTTP 200 observation](workbench-recovered.jpg)

![Harbor shows the recovered connection on the original monitor placement](harbor-binding-recovered.jpg)

The SQLite portal run independently recovered the organization Berth’s `/health/live` route. Its machine-readable proof is in the `monitoring-Sqlite` artifact of the same [qualification run](https://github.com/valence-works/packboat/actions/runs/46965654885).

## What ran on Azure staging

Release [`880a3310`](https://github.com/valence-works/packboat/commit/880a331020c89b3213c4f47b4382c5a85d81088d) deployed the portal and worker. Both revisions reached Healthy and the portal received 100% of traffic. A signed-in owner reopened the existing change preview for **Hello service** in **Harbor staging**. The execution list returned 0 unfinished deployments. This environment builds with Azure Batch. With local Docker disabled, the portal explained which target is required. The signed-in check issued zero API writes.

The saved registration, placement, publication, operation history, serving revision and image digest matched their pre-rollout values. Its declared `/demo/hello` endpoint returned HTTP 200. [Staging observations](staging.json)

![Signed-in Workbench shows the staging target requirement](staging-target.jpg)

![Staging Hosted Berth shows the existing application and its declared route](staging-hello.jpg)
