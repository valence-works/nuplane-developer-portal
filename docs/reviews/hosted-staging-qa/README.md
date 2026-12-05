# Read-only hosted staging QA

This workflow checks ordinary Keycloak sign-in, navigation into one synthetic project, inspection of one existing linked placement receipt, and ordinary sign-out on `https://staging.packboat.dev`. Project navigation and receipt inspection are exercised at desktop and 320 px widths.

The workflow and browser driver belong on the protected `staging-qa` branch. A separate, reviewed change adding only `.github/staging-qa-run.json` to that branch activates the run. A branch push can load its own workflow definition when that definition is absent from the default branch. GitHub requires a default-branch definition for `workflow_dispatch` and `repository_dispatch`. The initial proposal leaves the activation file absent. The preflight rejects forced pushes, reruns, and pushes that change anything besides adding that file. [GitHub Actions trigger behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#push)

## Before activating

1. Have the repository administrator verify the protected branch requires PR review and that the `staging-qa` Actions environment accepts deployments only from that branch. Configure an independent required environment reviewer and prevent self-review before adding a credential. Verify the proposed workflow and the trusted branch contents before approving access.
2. Have the staging identity administrator confirm that the realm's existing browser policy permits this ordinary sign-in without a person present. Use the approved dedicated staging identity with Developer membership in exactly one synthetic organization, with build, publication, global operator, and administrative permissions disabled. The organization provides one image project and an existing linked placement receipt with separate application HTTP readiness and container health states. The workflow verifies the visible membership and project scope before opening the fixture.
3. Set the two dedicated credential fields `PACKBOAT_QA_USERNAME` and `PACKBOAT_QA_PASSWORD` as environment secrets through the protected GitHub mechanism. Set `PACKBOAT_QA_FIXTURE` as an environment variable containing the fixture configuration. Keep the existing validation account and personal accounts out of this workflow. The fixture field names are:

   | Fields | Values |
   | --- | --- |
   | `organizationId`, `projectId` | Synthetic organization and image project GUIDs |
   | `projectName` | Exact project link label |
   | `receiptEnvironment`, `receiptPlacement` | Exact environment name and placement link label shown in the environment inspector |
   | `receiptPlacementId` | GUID of the synthetic placement with the existing receipt |
   | `expectedReceipt` | `launchId`, `httpReadiness` (for example `Healthy`), and `containerHealth` (for example `healthy`) from the recorded fixture |

4. Open a separate activation PR targeting `staging-qa`. Use the deployment receipt to fill `.github/staging-qa-run.json` with the full `releaseCommit` and `javascript` and `stylesheet` objects. Each asset object contains its exact `path` (the `/assets/index-*.js` or `/assets/index-*.css` URL path) and lower-case `sha256`. Review the activation-only diff and current deployed release before merging. The environment reviewer can then approve the queued job for the single authorized walkthrough. The workflow checks both assets before submitting the login form.

## Evidence and boundaries

The browser opens only the staging origin over HTTPS. Chromium request interception evaluates each redirect hop, scopes reads to the configured fixture, and allows POST only at the endpoints used for sign-in and sign-out. The receipt check compares the existing launch ID, HTTP readiness, and container health against the approved fixture values. Sign-out checks realm logout and verifies that the portal session returns HTTP 401.

The Actions job summary records the read-only scope, fixed checkpoint names, the expected source commit, and sign-out status. It omits credentials, tokens, cookies, account and fixture identifiers, query strings, screenshots, traces, and server response bodies. A missing required checkpoint fails the run. A verified permission denial for a required checkpoint is recorded as incomplete and fails the run. The browser uses the keyboard to open the project and receipt at 320 px.

## Pending separate fixture authorization

The summary lists guided project onboarding, build and publication, and Organization Access, deployment review, and other elevated operations as pending. Cover these journeys with a separately authorized identity and an isolated synthetic organization and project that can accept their writes. The approval for that fixture needs to specify the permissions and operations it covers. Keep that fixture and its evidence separate from the read-only walkthrough.
