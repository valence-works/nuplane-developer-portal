# A real HTTP monitor for an Orchard site

The [reproducible browser and Docker qualification](../../../../tests/connected-applications.mjs) ran Orchard Core CMS 3.0.1, PostgreSQL 17.12 and Uptime Kuma 2.5.13 on a controlled Linux ARM64 Docker engine. Orchard's pinned AMD64 image ran under emulation. The [receipt](receipt.json) identifies the artifacts, database result and heartbeat IDs.

| Contract exercised | Evidence |
| --- | --- |
| Orchard → PostgreSQL | The Blog setup ran with the Postgres provider and explicit connection string. The application returned the unique site title and PostgreSQL reported 16 application tables. Replacing both containers with their original volumes reopened the same site. The historical Orchard v1 SQLite release keeps its original pins and behavior. |
| Kuma → Orchard | The upstream dashboard created an anonymous HTTP check for a loopback relay. The monitor used Docker network mode `none`. The relay accessed the application's approved `GET /health/live` via its existing network namespace. The original application retained its network attachments. Only HTTP status crossed the binding. |
| Monitor history | The same monitor recorded up, down while Orchard was stopped, up after replacement, then a later heartbeat after replacing Kuma. The retained SQLite database still had the earlier three heartbeat IDs. [Up](monitor-up.png) · [Down](monitor-down.png) · [Recovered](monitor-recovered.png) |

Kuma setup and check creation used its own user interface. An automated Packboat handler for Kuma remains unqualified. This Kuma release supports SQLite and MariaDB for its own data. PostgreSQL was qualified for Orchard. The probe does not establish database integrity or backup recovery. [Pinned Kuma setup implementation](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/setup-database.js)

Run `npm --prefix src/Web ci`, install Playwright Chromium, then run `node tests/connected-applications.mjs` with a local Docker engine. On ARM64 the upstream Orchard binary needs AMD64 emulation. The harness cleans up its own containers and volumes, retains screenshots and a sanitized receipt under `.artifacts/connected-applications/`, and does not print credentials.
