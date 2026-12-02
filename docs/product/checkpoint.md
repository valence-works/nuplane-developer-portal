# Implementation checkpoint

## Image profile composition · 2 December 2026

Supply Depot and Workbench share the profile editor. Search authorized sources, select exact package versions, enable features per shell, and review one immutable plan. The project keeps its reviewed profile across one-off package builds. The runner hashes every direct archive and exports the resolved inputs for offline builds. [Profile editor](../../src/Web/src/builds/ProfileEditor.tsx) · [Plan inputs](../../src/Runner/ImageOperations.cs) · [Authenticated browser scenario](../../tests/profile-composition.mjs)

## Workbench package library · 2 December 2026

Each stored version shows its NuGet title and description in [PR #62](https://github.com/valence-works/packboat/pull/62), integrated with `7079166`. Expand **Technical details** for the exact package ID, source and SHA-512 checksum. Previously registered versions recover display metadata from their stored archive on first library access. A signed-in local browser exercised uploaded and feed packages, title fallback, metadata recovery and plan selection on SQLite and SQL Server. [Package library screenshot](../reviews/handcrafted-portal/package-library.png) · [Browser regression](../../tests/slice.mjs)

## Business map and service configuration · implementation review

- **Baseline and scope.** [Identity API #57](https://github.com/valence-works/packboat/pull/57) is on `main`. [Map and owner configuration #58](https://github.com/valence-works/packboat/pull/58) implements [#45](https://github.com/valence-works/packboat/issues/45).
- **Verified behavior.** The signed-in SQLite browser journey read server-issued typed relationships, navigated from a service and its environment to an exact project, showed a recorded deployment to its owner, and retained selection across views and reload. The same flow checked cross-organization denial and a 320px layout. The owner created and renamed identities, recovered a stale revision, saved a placement and explicitly detached it. [Screenshots](../reviews/handcrafted-portal/README.md#connected-harbor-business-map) · [API](../api/connected-system.md) · [Browser checks](../../tests/business-map.mjs)
- **Owner review and next step.** Compare the service placement screenshot with the project dependency screenshot. One records what an owner assigned to an environment. The other shows where a project gets packages and publishes images. The remaining milestone proof is the live connected-services journey, including failure and recovery.

## Connected Harbor reconciliation · 2 December 2026

| Review field | Evidence |
| --- | --- |
| Baseline and active work | `main` at [`c5f6a31`](https://github.com/valence-works/packboat/commit/c5f6a31e9862f3086c762b4ed9825b1097c7f099). The collaboration and compatibility audit is in [PR #56](https://github.com/valence-works/packboat/pull/56) (`codex/packboat-discovery-review`). [Milestone](https://github.com/valence-works/packboat/milestone/2) |
| Approved scope | Persist environments and logical services, show explicit configured relationships, then introduce reusable contracts. Independent hosts share a small composition boundary. [Roadmap and acceptance](roadmap.md) · [Decisions](decisions/README.md) |
| Delivered and verified at baseline | The first milestone, external OCI, Orchard local storage, registry facility, initial topology and hosted publication trace are evidenced in the roadmap. #43 is merged. SQLite and SQL Server passed on the resulting commit. An authorized staging project built `Acme.Hello 0.1.1`, deployed digest `sha256:c9fb606af7b0…`, opened `/demo/hello` with HTTP 200 and followed the publication to its reviewed manifest. A fresh signed-in browser reopened the same operation. [Main CI](https://github.com/valence-works/packboat/actions/runs/46879431317) · [Epic delivery record](https://github.com/valence-works/packboat/issues/15) · [Implementation screenshots](../reviews/handcrafted-portal/README.md) |
| Changes since the earlier brief | The roadmap retains the first milestone and adds explicit independent-product boundaries, compatibility discovery and a two-host proof before a two-portal pilot. A source audit found an independent Aster core and an Elsa adapter with a 3.x compatibility range. [Host audit](decisions/0001-independent-hosts.md) |
| Remaining and in progress | Durable identities [#44](https://github.com/valence-works/packboat/issues/44), conventional map [#45](https://github.com/valence-works/packboat/issues/45) and reusable template [#46](https://github.com/valence-works/packboat/issues/46) are implementation workstreams. Protected distribution and resource adoption are separate proofs. Historical layout, controlled topology and a passing provider fixture do not establish these outcomes. |
| Open decisions | The commercial pilot requires a compatible host pair and explicit customer boundaries. Review new provider ownership, writable application design and future catalog formats when a concrete use case requires them. |
| Recommended next slice | Verify a service in two environments and follow a real assigned dependency in the conventional map. Show a fresh session, scoped reads, stale configuration handling and round trips to both existing views. |

**Owner review.** Follow the roadmap's hosted PR to the API, read the [two perspectives in the Blueprint study](../discovery/logical-blueprint.md), then review the differences between a recorded placement and a live observation in decision 0002. For the next review, use [the repository review loop](README.md) and the precise head of the implementation PR.
