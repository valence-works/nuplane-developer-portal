# 0004 · Add monitoring to a running application

2 December 2026. The owner selected one reviewed anonymous HTTP endpoint and approved the [interaction review](../../reviews/connected-monitoring/interaction-review.png). This decision extends [0002](0002-system-identities.md) and [0003](0003-deployment-change-preview.md). The first executable release targets controlled local Docker.

## What the operator approves

Select the saved environment and application, identify its running deployment, choose the HTTP availability monitor release and select a declared route. Review names the affected application, port, path, monitoring image and independently retained history. Workbench and Harbor open the same review URL identity. After approval, both show the same action receipts, a separately timestamped health sample and a single reconcile-and-resume action when recovery is possible.

The environment explicitly records its tenant-scoped Docker engine identity. A placement explicitly references the selected launch. Project-backed images retain their project association. An organization Berth OCI or template launch, and the newly deployed monitor, can realize a placement directly. Existing hosted registrations retain their source and historical receipts. Local monitoring requires a verified local launch.

## Runtime boundary

The [versioned release](../../../src/Persistence/Templates/monitoring/http-history-v1.json) pins the runtime image per platform. Its release fingerprint includes the exact monitor and relay programs. The [resolved plan](../../../src/Persistence/MonitoringDeployment.cs) includes the tenant, environment and source revisions, placement, launch, runtime container identity, immutable image reference, release and endpoint. Canonical serialization determines its fingerprint. Action IDs and prerequisites name the approved work. This release accepts static anonymous GET paths declared by the application. It has no secret inputs.

The monitor runs with Docker networking disabled. A relay in the existing application's network namespace forwards one fixed request over loopback. A private Unix socket carries the HTTP status to the monitor. The application keeps its network attachments. The monitor has a separate retained history volume and can keep recording while the application is down. Its configured `Observes` relationship, action prerequisites and endpoint health are independently represented. This release has no update, replacement or removal operation.

## Approval and recovery

Review persists the immutable selection and pending actions, with zero Docker writes. A time-limited owner-bound ticket and a fresh target inspection precede acceptance. Reconfirming an accepted fingerprint identifies the same execution. The worker claims a database lease, checks current authorization and reviewed revisions and reconciles each action before another provider write. A completed step records its provider identity and completion time. A stopped worker can be replaced. A lost acknowledgement permits reuse only when the resource matches the scoped claim and plan. A changed target, missing receipted object or foreign owner requires review. History survives partial failure and operator recovery.

The [Docker adapter](../../../src/Runner/LocalMonitoring.cs) allocates independent scoped volumes and containers alongside the existing Berth. The authorized Docker daemon and its local artifact directory are trusted. A privileged daemon administrator can alter runtime state. An independently replaced application, target or retained volume needs operator attention. Packboat does not silently rebind or adopt it.

## Reconnect after the same application restarts

The owner approved automatic reconnection in the original review for restarts of the same application container. Replacing the container requires a fresh review. On controlled Docker, stopping and starting an application changed its network namespace even when its container ID stayed the same. The existing relay continued to observe the old namespace. Restarting that relay restored HTTP 200.

Plan version 2 records this permission explicitly. The worker rechecks the approving membership, placement, engine, application ID, image, port, declared path and the scoped resource claims before changing the relay. The adapter stops and starts only the originally receipted relay container. The monitor continues sampling into the same retained history volume. Runner-side intent records allow a worker to reconcile a lost stop or start acknowledgement. A separate receipt identifies the new attachment. A changed application or access boundary suspends reconnection. Version 1 receipts retain their original scope. A replacement has a distinct monitor identity. Reviewing it identifies new storage and a new connection, while the original monitor and history remain available.

## Renew approval and recheck placement during repair

Losing Owner invalidates that membership’s authorization for future deployment and relay writes. Restoring the role lets the original approver reopen the execution, review its application, route, retained history and completed actions, then explicitly approve continued monitoring. The original plan, installation time and provider receipts stay on the execution. A legacy approval without a recorded owner generation requires this confirmation before another write. A completed version 1 deployment keeps its original scope.

A provider action already dispatched can finish. The worker records its observed outcome and checks authority before dispatching the next action. Reconnection separates the stop and start of the owned relay. Each dispatch checks the current approval and placement. Before publishing a successful attachment, the runner inspects the original application again and the worker checks the placement and owner in the database update that commits the receipt. A moved placement keeps its original monitor and history. The execution shows its installation result, the last observation for the original application and the need for review. Monitoring inspects container identity without making an application readiness request. [Controlled Docker qualification](../../../tests/monitoring-authority.mjs)

## Application qualification

[Orchard, PostgreSQL and Uptime Kuma](../../reviews/connected-monitoring/applications/README.md) were exercised with real images, real application traffic and retained data. Kuma 2.5.13 was configured through its dashboard. Automated Packboat deployment uses the bounded HTTP history monitor. The existing Orchard v1 manifest and prior single-container launch records remain readable.

## Approval and recovery review

Reviewed the staged HTTP preview at c07958f, main at 8d5b4cb, and the executable local Docker design in #83 at 45e809d. The owner approves one monitor release and one anonymous GET route on the selected application instance. The review binds organization, placement revisions, Docker target, application container, image, port, path, monitor program and retention policy. Confirmation uses a short-lived owner-bound ticket. Reopening an action receipt is read-only. A changed target or missing previously receipted object needs review.

The worker journals each action and checks its provider identity and claim on reconnect. A failed HTTP connection after monitor startup and a lost acknowledgement after creating the connection are different outcomes. On the first, the owner can retry the connection in the same execution. On the second, the worker can verify and adopt the already-created relay. Both must preserve the monitor and retained history. Encode monitor completion as a prerequisite of the final connection in the reviewed plan.

The scenario reviewed at 45e809d injected failure while allocating the socket volume, before starting the monitor. The recovery test adds a stopped application at the final HTTP connection. It compares the monitor ID, creation and start times, action receipts and a stored sample across a worker restart. It also checks a lost relay acknowledgement and the first successful HTTP sample. [Signed-in recovery journey](../../../tests/connected-monitoring.mjs)

The staged Azure portal and worker use Azure Batch for builds. The executable adapter in the approved design is controlled local Docker. Verify the configured staging capabilities and record separately which behavior ran on that target and which a signed-in staging operator can exercise.

## Uptime Kuma dashboard setup

The owner selected the upstream dashboard to configure the second monitoring component. Packboat pins Uptime Kuma 2.5.13 and the relay programs for Linux AMD64 and ARM64. The reviewed plan includes the exact HTTP check configuration. Kuma runs without Docker networking and with a dedicated SQLite volume. A frontend in its isolated namespace forwards its fixed loopback check to the existing route-scoped relay.

Packboat pauses at **Awaiting Kuma setup**. On the controlled Docker host, an operator with Docker access runs the command shown in the execution. The command opens a temporary loopback-only connection to the pinned Kuma container. The operator sets up Kuma’s own credentials and adds the check in Kuma’s dashboard. If a save response is lost, the operator can reopen the dashboard and inspect the existing check. **Verify Kuma check** resumes the same Packboat execution and records the existing Kuma ID. Packboat checks the dedicated volume and the one exact dashboard configuration, including its deployment marker. It reads through a version-pinned SQLite observer. Only the dashboard creates or edits the check. A foreign or ambiguous configuration requires review.

The [upstream API notes](https://github.com/louislam/uptime-kuma/wiki/Internal-API/6f150dae98532c8b4e2228990505e45cbd5d34e8) describe the dashboard’s write protocol as internal. The [v2 migration notes](https://github.com/louislam/uptime-kuma/wiki/Migration-From-v1-To-v2) describe the configuration backup boundary. The [recovery test](../../../tests/monitoring-kuma.mjs) uses the upstream dashboard’s normal save action and drops its successful response. It restarts the worker, signs in again and verifies the same check ID, original heartbeat, storage and completed action receipts.
