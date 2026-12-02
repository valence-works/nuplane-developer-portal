# A Blueprint for tracing a package capability

**Owner decision requested.** Does a read-only view that answers “which shell, reviewed build and image expose this endpoint?” warrant a separate Blueprint prototype? The walkthrough and diagram below are the review material. Scheduling an editor or defining writable graph semantics requires a further owner decision. [Blueprint discovery issue](https://github.com/valence-works/packboat/issues/25)

## The operating example

The local SQLite/Docker walkthrough used the `Acme.Hello` 0.1.0 package. Its `Hello` CShells feature maps `/hello`. The project’s reviewed shell settings enabled that feature in shell `demo` with route prefix `demo`. The published image served **“Hello from the Nuplane developer portal.”** at `/demo/hello`. That capability relationship is evidenced by the sample source, settings and HTTP response. Other packages would need trusted feature metadata before a Blueprint could draw the same edge automatically. [Package implementation](../../src/HelloFeature/HelloFeature.cs) · [Shell settings](../../src/Persistence/Seed.cs) · [HTTP and Docker proof](../../tests/slice.mjs)

The recorded manifest resolved six packages, including the versioned and SHA-512-pinned root. It targeted `linux/arm64` and `net10.0`, locked a CShells host digest and included a shell-settings SHA-256. These are execution inputs. Harbor coordinates have a different lifecycle. [Manifest shown in the authenticated Release Workshop](blueprint-return-manifest.webp)

| Retained identity | Value from one isolated run |
| --- | --- |
| Project and uploaded package | `40ed3a59-880a-4c1d-ba2a-c8c0e7b35e11` · `0c88c25a-5d2f-4f03-9618-4ea0e6173d58` |
| Plan → build → publication | `49b8701c-09db-46cd-945a-71dc0a52d641` → `9106c662-1461-446d-8d7a-607fb565c32d` → `5fbe0908-d8be-42e0-b50a-543b38da20e5` |
| Published digest | `sha256:5d6a10b5992e0f354c1ce42731d2c240195fd9a09aff455e1070a7cadd262f02` |
| First reviewed launch | `4cf91c59-12a6-48b9-ae48-7d0953414d62`, container port `8080`, app path `/demo/hello?probe=review` |

### Proposed logical view

```mermaid
flowchart LR
  P["Acme.Hello 0.1.0"] -->|provides| F["Hello feature"]
  S["demo shell settings"] -->|enables| F
  P -->|locked package| M["Reviewed Build Manifest"]
  S -->|settings hash| M
  M -->|parent plan ID| B["Build"]
  B -->|parent build ID| I["Published image digest"]
  I -->|reviewed publication ID| R["Berth launch"]
  F -->|maps route| H["GET /demo/hello"]
  R -->|observed endpoint| H
```

Open the selected Workshop’s manifest to inspect the locked inputs. Follow the build’s parent ID to that plan, or its publication to the immutable image. The proposed Blueprint would show those same logical relationships and provide **Open source manifest** with the existing organization, project and operation IDs. The browser proof reopened the exact Workshop manifest, followed the build back to its source plan, selected that plan in Harbor and returned to the same Workbench operation with zero writes. Selecting a graph node would reuse that route. Repositioning it would change only graph presentation. [Read-only return proof](../../tests/blueprint-discovery.mjs) · [Workshop build and explicit publish commands](../../tests/workshop-build.mjs)

## Four catalog paths

| Kind | What the selection represents | Review and current evidence |
| --- | --- | --- |
| Composable ingredient | A versioned package or host capability such as `Acme.Hello` | Select a compatible package, resolve exact versions, inspect the manifest, then explicitly build and publish. Marketplace sample cards remain illustrative until backed by such a contract. |
| Deployable application | A runnable image or reviewed application template | Resolve the approved registry reference to a platform digest and review ports, configuration and target. The organization OCI flow accepts a ready image. The Orchard template adds its SQLite volume and setup requirements. [Generic OCI](https://github.com/valence-works/packboat/issues/33) · [Orchard template](https://github.com/valence-works/packboat/issues/34) |
| Infrastructure | A supported provider resource or self-hosted service | A managed registry has an organization resource ID, provider plan, authorization, explicit apply and operation history. A self-hosted database scenario would need a container, storage and backup policy. Record the provisioned or externally registered origin. [Registry facility](https://github.com/valence-works/packboat/issues/23) |
| Blueprint | A versioned composition of existing component identities and required bindings | A future WordPress–database–media composition would need compatible versions, a concrete connection, controlled secret references and distinct storage lifecycles. Review dependencies and the resulting plan before any component action. This remains a discovery example. |

For a deployable catalog entry, review the upstream identity, version/digest/platform, license and provenance, target constraints, settings and secret references, dependencies, storage, endpoints, readiness, backup and upgrade requirements. The owner can compare this read-only navigation with the existing manifest before deciding whether graph editing would improve a second real task.
