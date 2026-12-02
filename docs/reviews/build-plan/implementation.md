# Composing and verifying an image

The implemented editor opens on selected packages. The package title and description lead each row, followed by its source, selected version and latest listed release for that source and filter. New searches show stable releases. Switching the filter affects discovery and the latest-version comparison. An existing prerelease remains pinned in the draft and the reviewed manifest.

| Point in the journey | Running application evidence |
| --- | --- |
| Choose an older release | [Original staging search result](before-search.png) · [Desktop discovery](actual-discovery.png) · [Phone discovery](actual-discovery-mobile.png). The controlled source lists Hello 0.1.3. The developer has 0.1.2 in the draft and deliberately chooses 0.1.0. |
| Inspect the selection | [Original staging editor](before-1440.png) · [Implemented Packages view](actual-packages.png). Stable-only discovery retains the existing Acme.Decisions 1.0.0-preview selection. The two packages came from separately authorized sources. |
| Configure the application | [Original phone editor](before-390.png) · [Implemented Configuration view](actual-configuration-mobile.png). The developer configures the Hello endpoint in the demo shell. |
| Review and build | [Resolved Build Manifest](actual-manifest.png) · [Verified build record](actual-build.png). The developer explicitly builds the reviewed inputs. The build succeeds before Publish candidate becomes available. |

The screenshots come from signed-in Playwright journeys in the real portal against controlled NuGet feeds and a disposable Docker registry. They use sample users, project names and local destinations. The earlier screenshots came from staging.

## Qualification

The browser journey covers stable-only and prerelease searches, numeric NuGet version ordering, browsing beyond 200 releases, deliberate replacement with an older release, detecting an existing selection, source switching, cancellation of a removal, digest conflicts, identical archives from different sources, and a partial feed outage followed by retry. It also checks shell-specific configuration, reload, browser Back, correcting invalid JSON and preserving the draft following failed resolution. [Browser journey](../../../tests/profile-composition.mjs) · [Controlled feeds, manifest assertions and image verification](../../../tests/slice.mjs)

The build resolved both selected roots and Acme.FeedOnly 1.0.0 as a dependency. Verification started the host offline. The test then separately published to the local registry, pulled the exact digest, ran a container and checked the response from `/demo/hello` against the greeting entered in the editor.

Both SQLite and SQL Server produced successful image builds from the older stable Hello pin and the retained preview. The browser exercised discovery at 1440 and 390 px and checked a long ID at 320 px. During failure recovery, an intentionally corrupt dependency archive prevented resolution. Reopening the failed review restored both pins and the configured greeting. The next explicit review and build succeeded with the corrected feed. [SQLite operation and digest receipt](sqlite-receipt.json) · [SQL Server operation and digest receipt](sqlserver-receipt.json)

Availability comes from fresh, authorized search metadata. An archive without an associated feed cannot supply a latest release. Feeds without search still support deliberate exact-ID version lookup. The manifest uses the existing base image, platform, destination, shell settings and recorded dependency changes. General package infrastructure requirements and arbitrary historical plan comparisons remain outside the current contracts.
