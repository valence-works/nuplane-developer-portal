# 0003 · Reviewing a connected deployment change

**Scope.** The first increment of [#50](https://github.com/valence-works/packboat/issues/50) lets a workspace member review adding HTTP monitoring to an application in a saved environment. This record selects an implementation for the requested preview. Execution and recovery are open work.

## Architecture review at b2cca6a

- The organization already owns service and environment identities. An active placement names an environment, logical service, source project, revision and optionally a successful historical deployment. Project visibility limits which placements a member can inspect. Neither a placement nor a hosted receipt proves the address a monitor can reach. [Placement API](../../../src/Portal/ConnectedSystemEndpoints.cs) · [Typed map](../../api/connected-system.md)
- The versioned Orchard template pins one application artifact, a local volume and a readiness contract. Its retained volume belongs to that workload. A monitoring change needs a separate data policy and a typed reference from the monitor to the target application's HTTP endpoint. Catalog and runtime qualification of a monitoring application belongs to [#51](https://github.com/valence-works/packboat/issues/51). [Template contract](../../deployment-template-contract.md)
- Hosted approval binds an immutable publication to a specific provider target and observed revision. Its receipt and retry logic cover a single action. A future executor needs a reviewed plan fingerprint, target revalidation, per-step idempotency keys and durable results before it can resume confirmed operations. [Hosted approval](../../../src/Portal/HostedBerthEndpoints.cs) · [Recovery checks](../../../tests/hosted-berth.mjs)
- Resolve a versioned HTTP monitoring proposal on the server from authorized saved placements. Return a deterministic fingerprint, dependency-ordered create/reuse/update actions, the typed HTTP binding, retained data policy and unresolved requirements. The anonymous HTTP check requests zero credentials. A future authenticated check would carry a scoped secret reference. This preview reads configuration only, performs no URL probe and has no provider or execution dependency.
- Harbor and Workbench present the same response. The URL identifies the environment, target, optional existing monitor placement and reviewed fingerprint. Reopening resolves current configuration. A changed fingerprint requires a fresh review. The proposed monitor and connection stay outside the saved resource map and Harbor layout.

## Operator journey

| Moment | Workbench | Harbor |
| --- | --- | --- |
| Start | Open the monitoring change from deployment work. Choose an environment and existing application. | Open construction preview from the harbor. Use the same choices and application identity. |
| Review | Read what will be reused, what needs creation, which configuration would change, and what remains unresolved. Inspect technical details on demand. | See the proposed monitoring facility and connection distinguished from existing infrastructure. The inspector exposes the same ordered actions and limitations. |
| Revisit | Switch surface or reopen the link with the same selections. A changed source prompts another review. | Returning to normal Harbor dismisses the proposal. |

Success means a member can explain the change and its data impact from either surface before any provisioning. Missing placements lead back to environment configuration where permitted. Unavailable or inaccessible selections get an explicit recovery path. Keyboard selection, a compact layout and a text equivalent for the construction study are part of the review. No apply action is offered in this increment.
