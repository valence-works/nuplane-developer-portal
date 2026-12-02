# A connected Orchard site in Packboat

On 2 December 2026 the controlled Docker qualification ran Orchard Core 3.0.1, PostgreSQL 17.12 and Uptime Kuma 2.5.13. It configured the Blog against PostgreSQL and created the anonymous `GET /health/live` check in Kuma’s dashboard. The Docker host ran Linux ARM64. Orchard’s pinned AMD64 image ran under emulation. [Original observation](observation.json) · [Reproduction](../../../tests/connected-applications.mjs)

| Evidence from the run | Before replacement | After replacement |
| --- | --- | --- |
| Orchard | Site served its unique Blog title | Same Blog reopened on the original site volume |
| PostgreSQL | 16 application tables | 16 tables on the original database volume |
| Uptime Kuma | Heartbeat #1 Up, #2 Down when Orchard stopped | #3 Up on recovery, #4 Up after replacing Kuma. All four original rows were read back from SQLite |

The [observation](observation.json) contains the six Docker container IDs, three retained volume names, pinned image references and the UTC time of each heartbeat. Kuma stores its history in SQLite in this configuration. Kuma 2.5.13 supports SQLite or MariaDB as its own database. PostgreSQL was qualified for Orchard. The upstream dashboard capture shows the 503 outage in the same monitor’s retained history. [Kuma dashboard after replacement](kuma-recovered.jpg) · [Versioned contracts](../connected-monitoring/applications/README.md)

## Repeat the review

1. Run `npm --prefix src/Web ci`, install Playwright Chromium and run `node tests/connected-applications.mjs` with Docker. The test stops and replaces only the containers it creates. It writes `observation.json` beneath `.artifacts/connected-applications/<run-id>/`.
2. From Workbench Releases open **Connected services → Record a run**. Choose the observation file, check the target and time, and select **Save observation**. This publishes read-only evidence to the selected organization. Saving the same observation again reopens the existing record.
3. Select PostgreSQL in Harbor, then switch to Workbench to inspect its original and replacement container IDs. Select Uptime Kuma and open the Business map to trace the HTTP dependency back to Orchard. All three views show the four upstream heartbeat rows. A saved link preserves the organization, run and selected service. [Architecture review](../../product/decisions/0005-connected-service-observations.md)
