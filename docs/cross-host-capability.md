# Aster.Core in two independent hosts

The [cross-host qualification](../tests/cross-host/qualify.py) builds one Aster.Core NuGet prototype and runs it in two separate Linux images. The custom host calls Aster directly. The workflow host runs the `ActivateResourceVersion` activity through Elsa 3.9.0. Both use the upstream Aster SQLite provider.

## Reproduce

From the repository root on a local Linux Docker engine (`linux/amd64` or `linux/arm64`), run:

```sh
python3 tests/cross-host/qualify.py
```

The test requires Python 3, Git, the .NET 10 SDK, Docker with Buildx and public network access for the pinned upstream source, base images and NuGet dependencies. It packs the three upstream libraries in temporary storage, with the prototype packages selected from its file feed. It builds each consumer separately, pushes both base images to its loopback registry and invokes Packboat’s `--execute-job` plan and build commands. Each plan checks the submitted archive hash. Each build uses its reviewed lock, verifies the image with networking disabled and saves a verified image archive. The test removes its private registry, test containers, image tags, data and temporary files on completion. The [single Linux CI job](../.github/workflows/cross-host-capability.yml) runs independently of the portal database matrix.

## Observed receipt · 2 December 2026

The public NuGet flat-container index for `Aster.Core` returned HTTP 404. The fixture built `0.1.0-packboat.6e26c7f` from the exact upstream commit below, then used those same package bytes for both hosts. The SHA-512 is Base64, matching Packboat’s plan format. A fresh qualification rebuilds the prototype from the pinned source. Its archive, DLL and image hashes can differ from this receipt. Within a run, both consumers must use the exact same archive and load identical DLL bytes. [Pinned Aster source](https://github.com/valence-works/aster/tree/6e26c7fe4f956c90045ed8c8f8e9e49eda94a722)

| Evidence from the Linux ARM64 run | Value |
| --- | --- |
| Source commit embedded in the package | `6e26c7fe4f956c90045ed8c8f8e9e49eda94a722` |
| Aster.Core archive SHA-512 in both plan locks and in both images | `WlaZ+3Y2vIjfNam9TmGLbtlbsbyYqe9y8nHPiVXRDR1uvswfW1LnvTHOP6gzGFIGcoBP1qbJzxiBkHqusSzoTw==` |
| Loaded Aster.Core DLL SHA-256 in both processes, matched to `lib/net10.0/Aster.Core.dll` in the archive | `6277f76478177d8e32797827c7e3513b81595004aba0b00083f72a22bbe45ec9` |
| Custom host verified local image ID | `sha256:db036b6973a9970933c92675470d8ac8b70e5b08d663567e0494cc11d455a618` |
| Workflow host verified local image ID | `sha256:0d6d79a55fa22257fb6cdb522a4008cacdc296ffa1d456b62c6b38f00e7c6f8d` |
| Finished Elsa workflow instance for the second activation | `630996039837fab9` |

The custom host’s published dependency graph contained zero Elsa packages. The workflow host included `Elsa` and `Elsa.Workflows.Runtime` 3.9.0 and the separately packed `Aster.Elsa` adapter. Each image enabled its CShells feature from the locked shell settings. Both consumers register Aster in their host. The fixture validates host-integrated assemblies against the baked package. Adding a bare Core package to an arbitrary host still requires an activation integration.

Both hosts used the same physical SQLite file and the same logical resource ID, `notice`. The `pilot` tenant activated versions 1 and 2 on `live`. The `workflow` tenant activated its own versions 1 and 2 on `published` through two finished Elsa workflows. The second host initially read 404 for the first host’s resource. Each host rejected anonymous and other-host tokens before writing. These tokens exercise a host-owned HTTP policy. They carry no Packboat or customer identity.

After both original containers were removed, replacements read their own configured values at version 2. SQLite held two version rows for each tenant. Provider initialization upgraded a pre-tenant definitions table and preserved the existing row and its payload under the default tenant. This covers the Aster SQLite schema transition exercised by this fixture. Commercial identity, broader database migrations, live package replacement, Elsa 4 and [two independent business portals](https://github.com/valence-works/packboat/issues/54) each require separate qualification.

The local run took 77 seconds, including the public source checkout, fresh NuGet package cache, two image builds and two container replacements. Docker base layers were already present. The [fresh Linux AMD64 job](https://github.com/valence-works/packboat/actions/runs/46939805625) completed the same qualification in 71 seconds. Its log records both independent images, their matching package and loaded assembly hashes, and the completed Elsa workflow.
