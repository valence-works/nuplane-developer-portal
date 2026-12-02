# 0007 · Reuse a capability across independently released portals

## Architecture review at c2e2de1

[Issue #53](https://github.com/valence-works/packboat/issues/53) proved that a custom CShells host and an Elsa 3.9 host can load the same Aster.Core archive and activate their own resource. It replaced containers with the same images and kept their tenants in one SQLite file. [Issue #54](https://github.com/valence-works/packboat/issues/54) calls for independent settings, storage and upgrades. [Issue #50](https://github.com/valence-works/packboat/issues/50) establishes the existing boundary for reviewed changes. The pilot can reuse the runner's locked image plans without introducing a second deployment system into Packboat.

Build two fictional portals. Beacon Dispatch publishes a driver handover directly through Aster. Linden Suppliers publishes an onboarding checklist through the existing Elsa activity. Each has a separate route, tenant, channel, write credential, release sequence, image repository and durable database. Keep their definitions and page presentation with the samples. Both can use resource ID `notice`. A public synthetic preview reads only its own active record. The existing qualification API exercises editing and activation with one portal's credential and denies it at the other.

Build each release through the existing Packboat runner and compare the reviewed lock, verified image archive, registry digest and loaded Aster.Core assembly. Use the same prototype archive and version across both portals and both application releases. Compare scoped NuGet dependency graphs by package ID and version. Report identical archives separately from matching dependency identities and count source or configuration reuse separately from package reuse. The pilot upgrades each portal's customer-owned release and settings in turn. It does not need a new upstream capability version.

Use distinct SQLite files for the local qualification. The pinned Aster SQLite provider enables WAL. For Azure staging use its SQL Server provider with two dedicated databases and two database-scoped users. Each staging revision reads only its own database. Inject credentials at deployment and keep the lock, sample settings, receipts and screenshots free of secrets. [SQLite WAL constraints](https://sqlite.org/wal.html) · [Azure Container Apps secrets](https://learn.microsoft.com/en-us/azure/container-apps/manage-secrets)

## Verification

Record the initial and upgraded A and B releases. Write different retained records under the same logical ID. Upgrade A and verify its retained record and new settings while B still serves its original release and data. Upgrade B independently and verify both records again. Exercise a post-upgrade write in each portal and verify that the other record does not change. Check anonymous writes and opposite-portal credentials are denied, and verify Elsa enters a finished workflow for its own activations. Capture both actual staging pages and their release evidence. Customer data, commercial identity, cross-version Aster migrations and multi-replica behavior are outside this synthetic qualification.

## Implementation and qualification

[PR #91](https://github.com/valence-works/packboat/pull/91) delivered the shared runner fixture and the two sample configurations. Native Linux AMD64 verified independent SQLite upgrades. Azure staging verified independent SQL Server upgrades and retained records. [Measured dependency reuse and staging screenshots](../../reviews/two-business-portals/README.md) · [Exact build and release receipt](../../reviews/two-business-portals/staging.json)
