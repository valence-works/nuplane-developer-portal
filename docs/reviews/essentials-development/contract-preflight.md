# Stock Elsa Essentials · Development contract preflight

**Status.** The owner approved the bounded JSON readiness check and fresh-volume initialization for UID `1654`. The pinned image passed local signed-in Packboat qualification in one disposable Development placement. The implementation is based on Packboat main `0ed520fd6befac1e1ecfd3dd02a726cc3121c854`. [Approved scope](https://github.com/valence-works/packboat/issues/55#issuecomment-7403969047) · [Runtime evidence](README.md)

## Exact candidate

| Input | Reviewed value |
| --- | --- |
| Image and published preview | `docker.io/elsaworkflows/elsa-essentials-host`, `4.0.0-preview.3221` |
| OCI index | `sha256:652998012d4bc3031c919b15b992a384d2c9d5749bbf2e11e81c413f243f9158` |
| Native platform and manifest | `linux/arm64`, `sha256:0d956dacb587801f42293eb9274ddc377e3cbf47d58a8035ad48b31b39054b40` |
| Source and producer | `fefd8d8089cd97a017ffaf44d22137ab04bd6e71`, Docker Images run `47190464085` |
| Image configuration | UID `1654`, `/app` work directory, `dotnet Elsa.Foundation.Host.dll`, port `8080/tcp` |
| Target | One disposable Packboat Development placement for one logical service, with a separate Packboat organization Berth launch reviewed using the exact template release and runtime platform |

The ARM64 producer verified the curated image and stock workflow. The publish job succeeded at the same commit. Packboat independently reviewed and launched the pinned artifact in Development. [ARM64 producer qualification](https://github.com/elsa-workflows/elsa-foundation/actions/runs/47190464085/job/144557737766) · [Publication](https://github.com/elsa-workflows/elsa-foundation/actions/runs/47190464085/job/144559889276)

## Candidate profile inputs

| Existing template field | Proposed Development value |
| --- | --- |
| ID and release | `elsa-essentials-development`, `4.0.0-preview.3221` |
| Artifact reference | Pinned index above and the exact ARM64 manifest resolved by the existing OCI review |
| Settings | Container port `8080`, app path `/`, and `ASPNETCORE_ENVIRONMENT=Development` |
| Retained data | Fresh organization-owned local named volume mounted at `/app/data` |
| Native module connection | `ConnectionStrings__Elsa` with `Data Source=/app/data/elsa-essentials.db` |
| Native identity connection | `CShells__Shells__default__Features__FoundationIdentityOpenIddict__ConnectionString` with `Data Source=/app/data/identity.db` |
| Native workflow execution data | Stock `/app/data/elsa-kernel.db` from the exact authored shell |
| Health | Native `/health/ready`, with shell readiness recorded separately from workflow completion and output |
| Lifecycle | Retain the claimed volume across same-container restart and removal under the existing template lifecycle. Use a fresh review for replacement. |

The two SQLite path settings are nonsecret and follow the pinned upstream guide for a retained `/app/data` mount. The stock Development image contains its fixture identity settings. This preflight verified their presence without recording their values. ASP.NET Data Protection keys may live outside the volume, so an existing session should not be assumed to survive container replacement. Sign in again when collecting post-replacement evidence. [Curated profile guide](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/docker/profiles/essentials-curated/README.md) · [Stock shell](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/docker/profiles/essentials-curated/shells.json) · [Foundation image](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/server/apps/Elsa.Foundation.Host/Dockerfile#L175-L193)

## Approved contract decisions

| Gap in the current template | Recommended boundary and acceptance |
| --- | --- |
| **Readiness.** The v1 manifest accepts `text/plain` with an exact response body. Foundation returns `application/json` including a dynamic `shells` array with generation and activation details. The image’s own `/health/live` check verifies process liveness. | Approve a bounded native JSON readiness variant for this profile. Evaluate the expected HTTP status and JSON status together with the configured `default` shell’s active flag. Keep the existing timeout, body bound and redirect policy. Treat malformed, unexpected or unreachable responses as Unknown. Qualify against both ready and warming-up responses and retain the current Orchard text behavior. |
| **Fresh volume.** The pinned image sets ownership of `/app/data` for UID `1654`. The current runner creates a claimed volume and uses `volume-nocopy`, with no initialization step for the mounted directory. A writable mount for UID `1654` is unverified with this launch path. | Approve scoped first-use initialization from the exact image directory for a fresh Essentials claim. Verify writable data as UID `1654` and that the target starts empty before the first workflow. If Docker cannot preserve the directory ownership through that mechanism, return the precise result for review of a separate initializer. Retained claims keep the existing mount path and recorded identity. |

The alternative is to keep the current template contract and qualify only a direct OCI launch. That path does not supply the reviewed retained storage or native settings and would leave the approved Development milestone incomplete. Readiness from an external ad hoc probe would also leave the template unable to describe its own health. [Template validation](../../../src/Persistence/DeploymentTemplates.cs#L69) · [Runner readiness](../../../src/Runner/TemplateReadiness.cs#L9) · [Runner mount](../../../src/Runner/LocalBerths.cs#L110) · [Claim initialization](../../../src/Runner/TemplateVolumes.cs#L47) · [Foundation readiness](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/essentials/src/Foundation/Hosting/FoundationHealthEndpoints.cs#L42-L66)

## Qualification receipt after approval

1. Open the profile through Packboat and review the exact template version and fingerprint, source index, ARM64 manifest, Development settings and new retained volume. Confirm through the existing Berth flow and bind that launch and runner target to a newly created Development placement using the saved service identity.
2. Record the UTC timestamp, shell and generation for `/health/ready`. Publish a synthetic Write Line workflow using the stock smoke’s authored route and activity version. Run the published artifact and require a completed execution and the exact unique marker in its output. Retain the workflow version, published artifact, execution ID and marker in the sanitized receipt. [Pinned smoke journey](https://github.com/elsa-workflows/elsa-foundation/blob/fefd8d8089cd97a017ffaf44d22137ab04bd6e71/tools/docker-profiles/smoke.py#L179-L247)
3. Reopen state from the reviewed volume after restart. Record the approved configuration reference, placement and launch IDs, runner target, digest, readiness, workflow result and named volume identity. Capture the signed-in Packboat review and placement. Verify the exact implementation head through CI and independent technical and QA review.

#55 remains open for disposable Staging and Production-labeled promotion, backup, restore and rollback.
