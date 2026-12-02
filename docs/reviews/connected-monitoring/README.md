# Add monitoring to a running application

In the **Business map**, select the application placement in its environment, then **Add monitoring to this application**. Workbench and Harbor also let you select the environment and application from **Preview monitoring**. Identify the running deployment if prompted, choose the monitoring release and the HTTP endpoint, then select **Review deployment**. Read the application access, retained history and restart policy before choosing **Approve deployment**.

After an interruption, open **Open monitoring deployments** in Workbench or Harbor. Select the execution to see what finished. The approving owner can choose **Reconcile and resume**. After completion, **Inspect connected system** opens the same monitor placement in the Business map.

## Follow one execution

These signed-in captures from [8a084a5](https://github.com/valence-works/packboat/commit/8a084a52bf03a1ccc54d85eb5365e61cbd765e88) follow a version 2 deployment against an authorized OCI registry application on controlled Linux ARM64 Docker. The route was anonymous `GET /v2/` on port 5000. The [deployment receipt](execution/receipt.json) lists the application and monitor IDs, exact artifacts, plan fingerprint, five completed actions and separate reconnection receipt. The [failure and recovery record](execution/binding-recovery.json) includes the first retained sample, volume identities and Docker create events from the same execution.

| Operator decision | Rendered evidence |
| --- | --- |
| Review the route, application, retention and restart policy before approval. Both views opened the same execution and created zero Docker resources. | [Workbench](execution/review.jpg) · [Harbor](execution/harbor.jpg) |
| Track the approved actions. See which step blocks dependent work after storage succeeds. | [Progress](execution/progress.jpg) · [Partial failure](execution/partial-failure.jpg) |
| The application stopped before the relay connected. The original monitor continued recording into its history volume. | [Failed connection in Harbor](execution/harbor-connection-failure.jpg) |
| Reopen the execution after a worker restart. Reconcile a lost acknowledgement with the relay Docker actually created. | [Unconfirmed connection](execution/uncertain.jpg) · [Recovered connection](execution/harbor-binding-recovered.jpg) |
| Inspect the monitor’s configured relationship and separately timestamped HTTP result. | [Business map](execution/business-map.jpg) · [Phone layout](execution/mobile.jpg) |
| Restart the original application. The original relay reattached automatically and recorded a new receipt. Replace the application and the old approval stops at the original container. | [Automatic reconnection](execution/automatic-reconnection.jpg) · [Replacement requires review](execution/replacement-review.jpg) |

The independent [Orchard, PostgreSQL and Uptime Kuma qualification](applications/README.md) records the real CMS site, database persistence and upstream dashboard heartbeats across replacement. The [architecture review request](architecture-review.md) links the implementation, both database paths and the decisions to examine.
