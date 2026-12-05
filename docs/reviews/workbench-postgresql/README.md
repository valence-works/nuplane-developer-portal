# Review a Workbench deployment with PostgreSQL

An organization owner starts from a saved application placement on a controlled local Docker target. Use **Review Workbench PostgreSQL** to open the existing placement review. Select shared primary or paired diagnostics, then review the pinned artifact, environment, target and named storage assignments. Each displayed reference carries the assignment, connection, resource and access revisions used for confirmation. The operator can return to the placement or edit the layout before confirming. The receipt carries the approved configuration through the launch record.

The runner owner prepares the target and approved connections ahead of time. A missing, conflicting or unavailable assignment leaves review open with an explanation and no launch. A stale assignment after review requires a fresh review. Read-only members can inspect the template and its supported layouts. Confirmation and background runner checks follow the existing placement authorization and target rules. An owner reopens the launch receipt to verify the exact artifact and HTTP readiness.

The scoped acceptance is to obtain a signed-in review of the exact ARM64 Workbench image, confirm a valid named primary assignment and a valid explicit paired exception, reject missing, conflicting and stale input, then correlate a real workflow execution and scoped EF tooling to the approved PostgreSQL target.

## Pinned inputs

The two embedded shell overlays are the exact nonsecret files from #79's native qualification. Their digests are part of the template contract. The approved Workbench source and producer are pinned in that template. [Architecture gate](https://github.com/valence-works/packboat/issues/79) · [Implementation #78](https://github.com/valence-works/packboat/issues/78)

## Controlled runner configuration

Set `Runner:WorkbenchPostgres:AuthorityFile` on the local runner to the absolute path of a version 1 JSON authority file. The runner owner prepares it for one organization, environment and placement on the enrolled Docker engine. `targets` identifies that scope, placement, engine, target revision, named Docker bridge ID, and the protected Workbench host-settings reference. `stores` identifies the same scope, connection and resource revisions, protected access reference, database name, port, and PostgreSQL container ID and name on that bridge. `assignments` designates one environment default for `primary-persistence` or an explicit placement assignment. `diagnostics-persistence` requires an explicit placement assignment. The paired layout requires two distinct database names on the same approved PostgreSQL server. The review uses the existing placement, target, artifact and launch identities.

The authority files belong to the runner owner. The adjacent `access` directory uses the hyphenless reference UUID and SHA-256 of the opaque revision as the file path, `access/<id>/<revision-sha256>.json`. Keep files private to the runner account. A PostgreSQL access file contains `username` and `password`. A Workbench host-settings file contains the four pinned runtime recovery, hierarchy and identity values. The authority provides separate hashes for those immutable files. The runner verifies them before creating the container. Store values travel only in a private per-attempt Docker env file. The approved receipts contain reference IDs, revisions and a keyed authority fingerprint. Superseding a store or an access revision requires a fresh review.

### Provisioning and canonical identity

The runner authority file is a provisioning adapter for the pinned, controlled Docker target. It receives a scoped snapshot of assignment, connection, resource and access-reference identities from the runner operator. Packboat's deployment review and launch receipt use those IDs and revisions. Before generalizing this path, reconcile provisioned IDs and revisions with Packboat's canonical connected resource and connection records. The same canonical identity must survive assignment and credential changes. Conflicting, inaccessible, deleted and revoked canonical records must prevent admission and preserve recorded history. [Projection gate](https://github.com/valence-works/packboat/issues/79) · [Connection and resource lifecycle](https://github.com/valence-works/packboat/issues/78)

### Disposable bootstrap

The chosen placement is Development. The pinned Workbench process uses its native Production profile. The normal migration policy is `Validate`. The separate runner grant may request `bootstrapEmptyStores` for disposable qualification. The reviewed bridge and its only attached PostgreSQL server must both carry the placement-specific `io.packboat.workbench-qualification=<organization UUID>/<placement UUID>` label. The PostgreSQL server has no published host ports and belongs to that one bridge.

Before review and again before container creation and start, the runner opens a read-only PostgreSQL session over the exact server container's local socket. Each selected database must have the empty schema and no user relations, routines, types, extensions or large objects. An unavailable observation, populated database or mismatched fixture scope refuses bootstrap. Every bootstrap container requires a fresh deployment review before it can be replaced. The runner refuses to restart it. A later approval uses `Validate` and requires the native auxiliary stores to be prepared. The deployment review has no migration control.

Run the bounded signed-in browser proof on a native ARM64 Docker engine with the pinned Elsa CLI payload from the #79 qualification.

```sh
dotnet build Nuplane.Portal.slnx
npm --prefix src/Web ci
npm --prefix src/Web run build
PACKBOAT_WORKBENCH_EF_TOOL=/path/to/elsa-cli-4.0.0-preview.907 \
  node tests/slice.mjs Sqlite --workbench-postgresql
```

## Signed-in implementation evidence

On the independently accepted original head `2bd423a`, the 5 December 2026 run used the pinned Workbench ARM64 platform manifest `sha256:cf4a72a016fb7c86ee9040e4121c2b44d26aca7166af35d2abfc87241a6f586e`. The placement review froze the same OCI identity for shared primary and paired diagnostics. Confirmation used the keyboard. The reviewed shell overlay hash matched the mounted file, and Docker reported a read-only mount. Both launches returned application HTTP readiness. Replacement reused the same Packboat volume identity, and the final launch linked to Development placement `f9089154-e857-433f-9943-7c174e3c0752`. [Desktop review](review-desktop.png) · [320 px review](review-mobile.png) · [Linked placement receipt](launch-receipt.png)

| Layout | Packboat launch | Completed Workbench execution | EF result |
| --- | --- | --- | --- |
| Shared primary | `eeeaec0e-b4e0-4ce5-9976-1109a9ab25a5` | `15kT7JuQc4t` | `Shared` matched all four enrolled primary modules with zero pending migrations. |
| Paired diagnostics | `e2c23572-27ba-463d-b7ec-d02458b84279` | `15kT834fli1` | `Shared` and `Diagnostics` both matched with zero pending migrations. The diagnostics database had both diagnostics module histories. |

Each workflow emitted its expected marker and had one exact execution row in the primary PostgreSQL database. Neither database carried the other layout's migration histories. The same paired container reopened both runs after a Packboat stop and restart. Missing assignments, the conflicting database target, an explicit assignment pointing to an unavailable connection, and a stale access revision were rejected. A modified approval ticket payload was rejected. The database remained empty through those review-only checks. The disposable containers, network and Workbench volume were removed. [Sanitized receipt](receipt.json)

## Guarded bootstrap qualification

The follow-up signed-in run refused bootstrap with an unlabelled bridge, a populated diagnostics database, and a database that became populated after review. All returned HTTP 409. It authorized the paired layout after independent inspection of the two empty databases on the isolated fixture. Workbench execution `15kUBwK59Xb` completed and was read back after a fresh sign-in. PostgreSQL contained one row for that exact execution. Scoped EF validation matched both named stores with zero pending migrations.

After stopping the bootstrap container, Packboat refused its restart with HTTP 409. The revised grant used `Validate` for a fresh shared-primary container with the same manifest and retained placement volume. PostgreSQL was already migrated. Workbench returned HTTP 503 with `shell_activation_failed` because its separate native `IdentityIamSqliteDbContext` still needed migration `20260918220310_Initial`. Qualification of ordinary `Validate` deployments requires a reviewed way to prepare the host's auxiliary SQLite stores before startup. The guarded run cleaned up its disposable resources. The original signed-in runtime and restart receipt remains above. [Guarded bootstrap receipt](bootstrap-receipt.json) · [Pinned native Production migration policy](https://github.com/elsa-workflows/elsa-foundation/blob/57d791bd8a65a5d8045911487cdea2732eb5c2fd/src/apps/Elsa.Workbench/appsettings.Production.json)
