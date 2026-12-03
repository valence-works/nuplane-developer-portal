# Inspect the same resource across operations views

An operator starts in the Business map with access to one organization. Select a service, choose an environment, and identify the configured placement and any recorded deployment. Open Workbench Releases or Harbor to continue in that context. The same inspector stays available alongside the existing content. Use Back, Forward or a saved link to reopen the selection. [Approved design handoff](https://github.com/valence-works/packboat/issues/64#issuecomment-7379337540)

## First slice

The existing map selector and dependency diagram remain the entry point. Keep the inspector beside the existing surface on wide screens and put it ahead of that surface in a single column on narrow screens. This keeps the selected environment in view while operators switch tools. Existing Build Plan and project links still lead to their established destinations.

Use the existing typed nodes and relationships. A logical service survives an environment change. If a placement was selected, follow the server-reported parent service into the new environment. The target placement, project and historical deployment are resolved from that environment's data. An unassigned environment shows the same service with no placement. A saved placement link must resolve that exact placement. Unknown environments, missing resources, authorization denial and unsuccessful reads have explicit states. The operator can retry a read, change the environment or clear the selection. Existing recorded-run links retain the run, service and heartbeat under the recorded-observations contract.

The browser journey covers keyboard selection and focus, two configured environments, an unassigned environment, exact placement links, a cross-organization link, read failures, browser history and narrow reflow. Navigation submits no writes. Inventory, environment comparison, C4 views, activity expansion and independent designer and QA acceptance remain tracked by [#64](https://github.com/valence-works/packboat/issues/64) and [#67](https://github.com/valence-works/packboat/issues/67). [Identity decision](../../product/decisions/0002-system-identities.md) · [Recorded severity](../../product/decisions/0006-observed-severity-and-impact.md)

## Signed-in implementation evidence

The local Chromium run used the actual Packboat portal, Keycloak and SQLite. An owner configured **Inventory service** in Staging and Production with different image projects. A developer selected the service on the map in Staging, changed to Production in Workbench Releases, and opened Harbor in the same context. The same logical ID remained selected while the placement and project changed together. The Production fixture is synthetic.

| Existing surface | Evidence |
| --- | --- |
| Business map | [Staging placement and shared inspector](business-map.jpg) |
| Workbench Releases | [Production placement with its own image project](workbench.jpg) |
| Harbor | [Same Production placement alongside Harbor](harbor.jpg) |
| Compact Harbor | [320px viewport, selected resource and environment](compact-harbor.jpg) |

The browser exercised Back, Forward, reload and keyboard activation. A graph node moves focus to the inspector heading. Switching through the shared inspector links moves focus into the destination workspace. It retained the service in an unassigned environment and withheld another project's context from a mismatched link. A failed read displayed its error and recovered on retry. An organization outsider could not inspect the copied link. The recorded journey opens the newest run by default, then explicitly selects the older Orchard run, PostgreSQL and heartbeat #2. Both runs number the expected stop #2. The browser checks the older run ID and exact observation time across Harbor, Workbench and Business Map, including reload and Back. Returning to Harbor restores the selected Inventory placement. Observing and switching views generated zero API writes.

Reproduce with `npm --prefix src/Web run test:e2e -- Sqlite --operations-inspector` after the build prerequisites in the [root README](../../../README.md#exercise-the-first-slice). This evidence is the implementation author's verification. Independent product QA and designer acceptance remain pending with #64 open. [Browser scenario](../../../tests/operations-inspector.mjs) · [Draft implementation PR](https://github.com/valence-works/packboat/pull/97)
