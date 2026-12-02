# A connected Orchard site in Packboat

On 2 December 2026 the controlled Docker qualification ran Orchard Core 3.0.1, PostgreSQL 17.12 and Uptime Kuma 2.5.13. It configured the Blog against PostgreSQL and created the anonymous `GET /health/live` check in Kuma’s dashboard. The Docker host ran Linux ARM64. Orchard’s pinned AMD64 image ran under emulation. [Original observation](observation.json) · [Reproduction](../../../tests/connected-applications.mjs)

| Evidence from the run | Before replacement | After replacement |
| --- | --- | --- |
| Orchard | Site served its unique Blog title | Same Blog reopened on the original site volume |
| PostgreSQL | 16 application tables | 16 tables on the original database volume |
| Uptime Kuma | Heartbeat #1 Up, #2 Down when Orchard stopped | #3 Up on recovery, #4 Up after replacing Kuma. All four original rows were read back from SQLite |

The [observation](observation.json) contains the six Docker container IDs, three retained volume names, pinned image references and the UTC time of each heartbeat. Kuma stores its history in SQLite in this configuration. Kuma 2.5.13 supports SQLite or MariaDB as its own database. PostgreSQL was qualified for Orchard. The upstream dashboard capture shows the 503 outage in the same monitor’s retained history. [Kuma dashboard after replacement](kuma-recovered.jpg) · [Versioned contracts](../connected-monitoring/applications/README.md)

## Signed-in staging review

Packboat release [`44227a78`](https://github.com/valence-works/packboat/commit/44227a7810a96b723f5319d2dc5845c40d2f4bff) serves these views on Azure staging. Both the portal and worker reached Healthy, and the portal received all traffic. An owner reviewed the qualification file in Workbench and saved it in the staging review organization. Fetching the saved record returned the original Docker observation, including all six container IDs, each retained volume and all four heartbeat rows. Inspecting it across the three views issued zero writes. The compact Harbor capture was reopened at 390 pixels and captured after its 17 scene assets decoded. The existing Hello workload retained its serving revision, registration and operation history. Its declared route returned HTTP 200. [Staging receipt](staging.json) · [Qualification on both portal databases](https://github.com/valence-works/packboat/actions/runs/46974092860)

**Harbor** shows the recorded district with PostgreSQL selected. The inspector shows the table count before and after the database container was replaced. [Orchard application inspector and its provider IDs](staging-orchard.jpg)

![Signed-in Harbor with PostgreSQL selected in the three-service district and four timestamped heartbeats](staging-harbor.jpg)

**Workbench** selects Uptime Kuma and shows its storage contract and the same recorded timeline.

![Workbench shows the observed Orchard Blog, PostgreSQL and Uptime Kuma together](staging-workbench.jpg)

**Business map** follows the two dependencies from Uptime Kuma’s HTTP check to Orchard and from Orchard to its PostgreSQL database. The selected monitor keeps its provider IDs across navigation. [Compact Harbor capture](staging-compact.jpg)

![The Business map shows both directed dependencies with Uptime Kuma selected](staging-business-map.jpg)

## Repeat the review

1. Run `npm --prefix src/Web ci`, install Playwright Chromium and run `node tests/connected-applications.mjs` with Docker. The test stops and replaces only the containers it creates. It writes `observation.json` beneath `.artifacts/connected-applications/<run-id>/`.
2. From Workbench Releases open **Connected services → Record a run**. Choose the observation file, check the target and time, and select **Save observation**. This publishes read-only evidence to the selected organization. Saving the same observation again reopens the existing record.
3. Select PostgreSQL in Harbor, then switch to Workbench to inspect its original and replacement container IDs. Select Uptime Kuma and open the Business map to trace the HTTP dependency back to Orchard. All three views show the four upstream heartbeat rows. A saved link preserves the organization, run and selected service. [Architecture review](../../product/decisions/0005-connected-service-observations.md)
