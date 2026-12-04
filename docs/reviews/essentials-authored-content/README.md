# Stock Elsa Essentials authored-content qualification

Packboat placed one logical application into disposable Development, Staging, and Production-labeled environments on a local Docker engine. Each placement went through its own signed-in review and confirmation and used a distinct target, launch slot, and persistent volume. All three reported HTTP readiness from `/health/ready` on stock Elsa Essentials `4.0.0-preview.3221`, using the same pinned OCI index and resolved `linux/arm64` manifest. The receipt records the exact source, image, placement, configuration, launch, readiness, and execution identities. [Placement change](https://github.com/valence-works/packboat/pull/102) · [Stock image producer](https://github.com/elsa-workflows/elsa-foundation/actions/runs/47190464085)

The signed-in run read the published Development version with `GET /design/workflows/versions/{id}` and wrote its name and authored state once as [authored-workflow.json](authored-workflow.json). It sent the same 524 bytes to `POST /design/workflows/definitions/submit` in Staging and Production, then published each local version with `POST /publishing/workflows/{versionId}/publish`. Each target returned its own definition, version, and publication IDs. Both targets returned the same authored state and semantic version `1.0.0`, and all three publications returned the same native executable ID, version, and SHA-256. [Pinned authoring routes](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/essentials/src/Workflows/Design/Api/README.md) · [Pinned native publication model](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/essentials/src/Workflows/Publishing/Core/Models/PublishedWorkflowView.cs)

[Qualification receipt](receipt.json) · [Earlier signed-in Development and Staging placement evidence](../essentials-development/README.md)

| Stage | Observed on 2026-12-04 (UTC) | Result |
| --- | --- | --- |
| Staging | 23:06:09.270 | Published the unchanged payload locally and completed the workflow. |
| Development before Production | 23:06:09.995 | Read the prior Development execution and completed a fresh invocation. |
| Production-labeled placement created | 23:06:09.998 | The distinct environment was observed after the fresh Development invocation completed. |
| Production-labeled execution | 23:06:26.497 | Published the unchanged payload locally and completed the workflow. |
| Development after Production | 23:06:26.938 | Read the original execution again and completed a fresh invocation. |
| Staging after Production | 23:06:28.159 | Read the original Staging execution and completed a fresh invocation. |

Each completed run produced the exact Write Line marker `packboat-essentials-bfb22435-acc6-43e3-8e48-32a6d9269610`. Cross-placement execution lookups returned HTTP 404. The recorded disposable containers and volumes were removed after capturing the evidence.

Run `shasum -a 256 authored-workflow.json` in this directory to verify the retained bytes. The authored payload SHA-256 is `e4319615c764e4a668dd8e215840253264c77ce2ada52dba5f0f00ea097f1444`. The native executable SHA-256 is `18e8fb4a47aaad7567fe7d8b3db873dd693abb051da1720183cd7976fdb1eefe`.

All three placements used the stock Development process configuration. Native release-bundle portability, native Production configuration, and backup, restore, and rollback remain open. [Delivery record #55](https://github.com/valence-works/packboat/issues/55)
