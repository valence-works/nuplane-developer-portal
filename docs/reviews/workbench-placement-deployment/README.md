# Workbench placement deployment

From **Environments**, open an application's placement and choose **Review Essentials deployment**. Workbench keeps the destination in the heading and groups the approved facts by destination, artifact, storage and bindings, and readiness. Verify the digest and the new or retained volume, then choose **Confirm deployment to Staging**. Source and template details expose the full source index and contract digests.

The receipt shows application HTTP readiness and Docker container health separately. **Link deployment to placement** remains a separate confirmation. The receipt links the exact launch ID to its record and keeps the selected placement in the URL. The optional Harbor and the existing Marketplace entry still use their original deployment paths. [Placement contract and runtime qualification](../essentials-development/placement-contract.md)

## Signed-in implementation evidence

| Screen | Desktop at 1440px | Mobile at 320px |
| --- | --- | --- |
| Approved facts and confirmation | [Desktop review](review-desktop.jpg) | [Mobile review](review-mobile.jpg) |
| Linked deployment receipt | [Desktop receipt](receipt-desktop.jpg) | [Mobile receipt](receipt-mobile.jpg) |

The controlled SQLite fixture used disposable native Linux ARM64 Docker targets and the pinned stock Elsa Essentials image. It exercised the existing legacy Development deployment, an owner cancelling before confirmation, a read-only member, a stale assessment and renewed review, keyboard confirmation, and a failed placement link followed by a successful retry. The browser opened the exact launch record, preserved it through reload and returned to the deployment overview with Back. The **View logs** shortcut moved keyboard focus to the selected **Logs** tab. Review and receipt fit at 320px without horizontal scrolling. The stock workflow completed in the separate Staging placement and remained available after its container was replaced.

The ordered three-environment authored-content proof is recorded separately in the [#55 delivery record](https://github.com/valence-works/packboat/issues/55#issuecomment-7426821167). The screenshots above show the Workbench workflow on the controlled fixture.
