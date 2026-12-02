# 0005 · Inspect a recorded connected system

## Architecture review at 7d74903

An operator needs to answer three questions about an Orchard site. Which database held the site? What did its HTTP monitor actually see when the application stopped? Did the same data survive replacing the containers? [Issue #51](https://github.com/valence-works/packboat/issues/51) · [Application qualification](../../reviews/connected-monitoring/applications/README.md)

[Decision 0002](0002-system-identities.md) separates organization-owned configuration from observations. [Decision 0004](0004-connected-monitoring.md) authorizes an anonymous HTTP binding on a controlled Docker target. Its journal belongs to the Packboat HTTP monitor. The existing [Docker and browser qualification](../../../tests/connected-applications.mjs) exercises Orchard, PostgreSQL and Uptime Kuma together. Kuma writes the heartbeat rows and stores them in SQLite. Its dashboard configures the check. The original qualification receipt has image digests, a table count and heartbeat IDs. It lacks observation times, before/after container identities and evidence a Packboat member can reopen.

## Delivery boundary

Keep the existing three-service run as the observer. Capture one immutable, versioned record per successful qualification, including the actual run ID, Docker target platform, image references, original and replacement container IDs, retained volumes, application table count and timestamped Kuma heartbeats. Each of the two dependencies carries its evidenced configuration. The Orchard Blog and its PostgreSQL tables are checked after replacement. The monitor’s HTTP observation applies to its one route. Kuma 2.5.13 supports SQLite or MariaDB as its own database. PostgreSQL was qualified for Orchard only.

An authenticated organization owner can record this bounded evidence in that organization. Members can read it. Replaying an identical record is idempotent and a conflicting reuse of the ID is rejected. Reads have no runtime side effects. Keep these records distinct from configured service placements, approval receipts, live health and the actual staging infrastructure. Do not copy a checked-in demonstration into every tenant or give a recorded container a runtime action. The existing database and membership policies support SQLite and SQL Server. Normal operator reads use one organization-scoped API. No new cloud resources or secrets are needed.

## Operator journey

From Harbor, Workbench or the Business map, open **Connected services**. Choose a recorded run and select Orchard, PostgreSQL or Uptime Kuma. Harbor places the three services in the district, Workbench lists their support and storage contracts, and the Business map shows who uses and observes whom. All three use the same run and service identity; switching views or reopening a link preserves inspection. Show the observation time, target and upstream source. A missing run, empty organization, denied request or unavailable server must never substitute another run or suggest the services are online. [Product direction](../vision.md)

Run the original applications on controlled Docker, including an actual stop, recovery and replacement. In staging, publish the sanitized result to the review organization and reopen the same record in all three signed-in surfaces. Compare IDs and observation values to the original receipt and take implementation screenshots. The staging portal displays where and when the evidence was collected. Live polling and dependency impact are separate work in [#52](https://github.com/valence-works/packboat/issues/52).
