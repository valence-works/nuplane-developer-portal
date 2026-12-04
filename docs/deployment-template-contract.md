# Deployment template contract v1

Packboat's organization Berth uses the same embedded release manifest in the Portal and runner. The [Orchard Core CMS profile](../src/Persistence/Templates/orchard-core-3.0.1.json) covers native Linux AMD64. The [Elsa Essentials Development profile](../src/Persistence/Templates/elsa-essentials-development-4.0.0-preview.3221.json) covers native Linux ARM64. Both use the [typed contract](../src/Persistence/DeploymentTemplates.cs). A release must be registered explicitly, selected as current, and qualified against its actual application and storage lifecycle.

## Identity and review

The schema version identifies the supported contract shape. A template ID and release version identify its immutable definition. The contract fingerprint is SHA-256 over the checked-in UTF-8 manifest bytes, including whitespace and its final LF. This fingerprint covers placement, environment, dependencies, storage, readiness, lifecycle and provenance. The two OCI digests identify the upstream manifest/index and the image manifest selected for the native target.

| Declaration | What the existing local adapter executes or checks |
| --- | --- |
| Artifact and placement | Review resolves the declared repository and reference on the actual native Docker platform, verifies the returned index and platform digests, and checks that the runner recognizes the contract. Confirmation pulls the reviewed platform manifest by digest. |
| Settings | The user supplies a display name. The integer container port, root-relative application path and fixed string environment values come from the manifest. A template may identify the environment setting that supplies its setup recipe. Only the assigned loopback host port becomes public to the local user. |
| Requirements and dependencies | The profile requires one organization-owned, local-driver named volume. An optional embedded database names that volume and declares a file underneath its mount. Orchard writes its SQLite database there. The application initializes the file. The runner checks the volume's ownership and identity, and reports conflicts or loss. |
| Readiness | The runner probes the observed loopback HTTP port with a deadline, response size limit, and redirects disabled. Only declared HTTP status, content type and body combinations produce the corresponding application readiness state. Other responses return Unknown. Docker process and image health are separate observations. |
| Provenance | The publisher and upstream release URL identify the source. Verification stays Unknown. Matching hashes establishes artifact identity. |
| Lifecycle | Stop keeps the container. Restart uses that container after rechecking storage. Removal preserves the named volume and claim. A replacement requires a fresh review of the retained identity. |

An authorized organization member can read `GET /api/orgs/{org}/runtime/templates` and `GET /api/orgs/{org}/runtime/templates/{id}`. The version URI `GET /api/orgs/{org}/runtime/templates/{id}/versions/{version}` serves the original manifest bytes for checking a recorded fingerprint, including retired releases kept in the registry. This lookup works while the runner is offline. The current descriptor includes `contract`, `contractDigest`, current target observations and the existing Orchard inspector fields. Reading performs no provisioning. The Marketplace sends the displayed `version` and `contractDigest` with its review. A stale selection or changed target blocks review before a launch or volume is created. The returned, time-limited review binds organization, user, launch inputs, both image digests, template schema and fingerprint, and the proposed or retained volume ID. Organization managers confirm through the existing Berth launch endpoint. The runner checks the admitted contract and volume again before mutation.

## Placement-scoped launch

For a direct application placement, use `/api/orgs/{org}/runtime/placements/{placement}/` for template review, confirmation, history and lifecycle. The signed confirmation binds the placement ID and revision, the environment ID and revision, and the observed Docker engine. Those identities determine the scoped target, launch slot and volume claim. Review is required separately for each placement, even when the placements share a logical service and Docker engine. Linking the running launch to the placement requires the organization owner. Existing organization-level template URLs, launch IDs and retained volume claims keep their original interpretation. [Placement contract and qualification](reviews/essentials-development/placement-contract.md)

## Elsa Essentials Development

The approved stock profile supplies the host's Development setting, local SQLite paths, and its own retained `/app/data` volume. The first use of a fresh claimed volume copies the pinned image directory ownership using Docker's default volume initialization. A network-disabled check with the same image confirms an empty writable directory for UID `1654` before the claim becomes retained. The final container and later replacements mount the volume with `volume-nocopy`.

The profile selects the `default` shell at `/health/ready`. The bounded JSON check requires the expected HTTP status, response status and shell activity to agree. Unexpected responses report Unknown. The runner observes readiness independently of process health. [Development qualification](reviews/essentials-development/contract-preflight.md)

## Records and evolution

The prior Orchard API paths, journal property names, volume labels, volume names and claim files continue to work. A pre-contract ticket or journal has neither schema version nor contract digest. The resolver accepts this shape only for the exact original Orchard 3.0.1 declaration and its matching artifact, storage and launch settings. A partial identity, wrong digest or unrecognized version fails validation. The history API reads the original recorded fields. An unresolvable profile cannot supply a readiness probe or authorize a restart. Confirming a newer contract requires a Portal and runner that agree on its fingerprint.

Publish changed definitions under a new release version and retain earlier manifest bytes and registry entries while deployments and reviews refer to them. Changing the OCI pin alone does not upgrade existing containers or migrate data. The profile has no provider for externally managed databases, secrets, multi-container networking, dependency orchestration, backups or migrations. A connected-service example needs a separately reviewed binding and failure/recovery proof before introducing those capabilities.

The regression checks exercise schema validation, review/signature inputs, historical bindings, target disagreement, upstream OCI pins, actual Docker volume ownership, native platform gating and container/data lifecycle. The [Orchard operator guide](orchard-core-template.md) describes the setup and platform-specific qualification commands.
