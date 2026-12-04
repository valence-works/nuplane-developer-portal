# Stock Elsa Essentials in Development

A signed-in owner reviewed the template and confirmed the launch from Marketplace. Packboat resolved the pinned upstream index to Linux ARM64 and recorded a healthy `default` shell. The owner attached the launch to the disposable Development placement and signed in to the stock Elsa host. The stock Write Line workflow completed without incidents and emitted the exact synthetic marker in the receipt. [Review screenshot](essentials-reviewed.jpg) · [Running Berth screenshot](essentials-running.jpg) · [Exact receipt](receipt.json)

The owner removed the stopped container and confirmed a replacement using the retained volume. The second launch used the same image and volume IDs, and Packboat kept the same Development placement at revision 2. A fresh signed-in session read the original workflow version and completed execution through the replacement. The volume contained the workflow and kernel SQLite files. The flow used cookie sign-in and did not exercise the separate OpenIddict token store. [Development placement after replacement](essentials-development-placement.jpg)

## What ran

| Evidence | Observed result |
| --- | --- |
| Host | `4.0.0-preview.3221`, source `fefd8d8089cd97a017ffaf44d22137ab04bd6e71`, native `linux/arm64` |
| ARM64 manifest | `sha256:0d956dacb587801f42293eb9274ddc377e3cbf47d58a8035ad48b31b39054b40` for both launches |
| Readiness | `default` active at `2026-12-04T12:50:44.414Z` and `2026-12-04T12:50:58.108Z` |
| Write Line | Version `15iN24Nmr8x`, artifact `artifact-0f8f30b69bcc`, execution `99210720777AC7CA9D80F026CEFC6C97AE4D417130AEB61B22332C49E49CD7B1` |
| Output | `packboat-essentials-91b048ec-7f64-4ff9-9da4-a45a5ded330f` |
| Retained data | Volume `d31e046f-8a0d-4d9d-9022-d1b9b841de07`, mounted as UID `1654`, same completed execution after replacement |

The stale contract check returned HTTP 409 before launch. The unsigned Elsa catalog request returned HTTP 401. The native volume probe verified empty-directory ownership with the stock image and write access after the same volume was mounted with `volume-nocopy`. [Contract preflight](contract-preflight.md) · [Pinned upstream producer](https://github.com/elsa-workflows/elsa-foundation/actions/runs/47190464085)

## Controlled warming-up and recovery

A separate signed-in Development run exercised the pinned stock ARM64 replacement on the retained test volume. After stopping and removing the first fixture container, the witness temporarily held the disposable SQLite path `/app/data/elsa-essentials.db` unavailable inside that same volume. The reviewed image and process settings stayed the same. The native endpoint returned HTTP 503 with `default` inactive at `21:27:04.323Z`. Packboat showed the HTTP probe as `Degraded` while Docker still reported `starting`. After the witness restored the original database path, the same replacement container returned HTTP 200 and Packboat reported `Healthy` at `21:27:10.079Z`. The owner reopened the prior workflow version and completed execution using a fresh Elsa sign-in. [Signed-in warming-up capture](essentials-warming-up.jpg) · [Timestamped native and Packboat receipt](warming-up-receipt.json)

## Exercise the same witness

Use the SQLite First slice fixture with the native ARM64 Docker target. The [witness](../../../tests/essentials-development.mjs) accepts the fixture's owner session, Portal URL, Docker helper, polling helper, cleanup registries and evidence directory. Run it immediately after owner provisioning in an isolated copy of the First slice harness and stop the fixture after it completes. Pass the pinned upstream synthetic Development identity value through `ELSA_ESSENTIALS_SMOKE_PASSWORD` in the fixture process environment. The volume cleanup matches the organization, template and claimed volume ID before removal.

The local run passed solution and web builds, OCI and template contract checks, and signed-in review, execution, placement and replacement. #55 remains open for independent disposable Staging and Production-labeled promotion and backup, restore and rollback. [Promotion and recovery scope](https://github.com/valence-works/packboat/issues/55)
