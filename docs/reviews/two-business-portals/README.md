# Two independently configured business portals

**Beacon Dispatch** publishes a driver handover with the standalone CShells host and direct Aster activation. **Linden Suppliers** publishes an onboarding checklist through the Elsa 3.9 activation activity. Both use the same prototype Aster.Core archive. The pilot leaves each application's release settings and activation integration with the corresponding sample. [Architecture review](../../product/decisions/0007-two-business-portals.md)

Run `python3 tests/cross-host/qualify-portals.py` from the repository root with .NET 10, Python, Docker Buildx and the feeds required by [the cross-host qualification](../../cross-host-capability.md). The script builds two versions of each portal using Packboat's isolated runner and checks that every plan contains the same Aster.Core archive. It compares the package ID and version pairs each host would load, reopens each portal on its own database, and checks its old record under the new configuration while the other stays on its current release. The script removes its temporary containers and images at the end. Use `--export <directory>` to retain the verified image archives and the build receipt.

The synthetic read-only pages show the active handover or checklist. The qualification's protected content API submits updates. Local runs use two SQLite files. Staging uses two Azure SQL databases with separate users and the same pinned upstream Aster.Core source. [Per-release settings](../../../tests/cross-host/pilot/portals.json)

## Reuse measured on Linux AMD64

| Measurement | Beacon Dispatch | Linden Suppliers |
| --- | ---: | ---: |
| Published NuGet dependency identities | 29 | 83 |
| Matching package IDs and versions in the other portal | 29 | 29 |
| Exclusive package IDs and versions | 0 | 54 |
| Locked application releases qualified | 2 | 2 |

The 29 shared identities include Aster.Core, both Aster persistence adapters and CShells. The 54 additional Linden identities include Elsa and its Aster adapter. The dependency count excludes the .NET runtime and the applications' own assemblies. It measures matching package IDs and versions. All four Aster.Core plan entries also matched byte for byte, and each live process loaded the assembly from that exact archive. [Full package sets, archive and assembly hashes](staging.json) · [Native AMD64 qualification](https://github.com/valence-works/packboat/actions/runs/46989740925)

## Azure staging releases

Both pilot applications ran images built from the same Git tree as [`97b41065`](https://github.com/valence-works/packboat/commit/97b4106569ef450c76430c9e8cef6da627dac654). Each ran on its own Container App, database and repository-scoped read identity. Each release had a separate locked Packboat runner plan and a pinned published image digest. The Azure startup probe activates the CShells host at `/health/ready`. The readiness probe then checks the customer page and its database. The review captured the actual HTTPS pages after Azure marked the expected revisions healthy. [Beacon Dispatch](https://packboat-pilot-beacon.wittycoast-135561b3.westeurope.azurecontainerapps.io/dispatch/portal) · [Linden Suppliers](https://packboat-pilot-linden.wittycoast-135561b3.westeurope.azurecontainerapps.io/suppliers/portal)

| Step | Beacon Dispatch | Linden Suppliers |
| --- | --- | --- |
| Initial deployment | Release 1 opened the first driver handover | Release 1 opened the first onboarding checklist after a finished Elsa workflow |
| Upgrade Beacon | Release 2 reopened its first handover under the new dispatch desk, then published version 2 | Release 1 continued to serve its first checklist on the same Azure revision |
| Upgrade Linden | Release 2 continued to serve handover version 2 on the same Azure revision | Release 2 reopened checklist version 1 under the new desk, then published version 2 through a second finished Elsa workflow |

Beacon rejected Linden’s write credential with HTTP 401. Linden rejected Beacon’s credential with the same status. Both rejected anonymous writes, and the active publications matched before and after the checks. The same logical ID `notice` served different content from two databases. The new pilot images were published beside the Packboat control plane. Its portal and worker retained their existing revisions. [Staging receipt with release, configuration and activation evidence](staging.json) · [Packboat regression suites](https://github.com/valence-works/packboat/actions/runs/46989740856)

### Beacon after upgrade

![Beacon Dispatch release 2 displaying version 2 of its handover and the regional dispatch desk](beacon-upgraded.jpg)

### Linden after upgrade

![Linden Suppliers release 2 displaying version 2 of its onboarding checklist and the partner readiness desk](linden-upgraded.jpg)

Compare [Beacon release 1](beacon-initial.jpg), [Linden release 1](linden-initial.jpg), [Beacon release 2 with its retained version 1](beacon-retained.jpg), [Linden while Beacon upgraded](linden-during-beacon-upgrade.jpg) and [Linden release 2 with its retained version 1](linden-retained.jpg).
