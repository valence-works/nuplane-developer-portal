# Hosted staging QA

This workflow checks the signed-in Packboat portal on `https://staging.packboat.dev` at desktop and 320 px widths. It uses ordinary Keycloak sign-in and sign-out, then checks Organization access, Projects, the Workbench project navigation, a placement deployment review, an existing linked placement receipt, and guided onboarding through the unsaved custom project form.

The workflow and browser driver belong on the protected `staging-qa` branch. A separate, reviewed change adding only `.github/staging-qa-run.json` to that branch activates the run. A branch push can load its own workflow definition when that definition is absent from the default branch. GitHub requires a default-branch definition for `workflow_dispatch` and `repository_dispatch`. The initial proposal leaves the activation file absent. The preflight rejects forced pushes, reruns, and pushes that change anything besides adding that file. [GitHub Actions trigger behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#push)

## Before activating

1. Have the repository administrator verify the protected branch requires PR review and that the `staging-qa` Actions environment accepts deployments only from that branch. Configure an independent required environment reviewer and prevent self-review before adding a credential. Verify the proposed workflow and the trusted branch contents before approving access.
2. Have the staging identity administrator confirm that the realm's existing browser policy permits this ordinary sign-in without a person present. After approval, set up a dedicated staging identity with no global operator or administrative roles. Grant it organization Owner access in exactly one synthetic organization for the Owner-only onboarding and review screens. Use an organization with one empty image project, a reviewable Elsa Essentials placement and a separate placement with an existing linked launch receipt showing application HTTP readiness and container health. Both placements must be part of the same synthetic organization and use supported existing capacity.
3. Set the two dedicated credential fields `PACKBOAT_QA_USERNAME` and `PACKBOAT_QA_PASSWORD` as environment secrets through the protected GitHub mechanism. Set `PACKBOAT_QA_FIXTURE` as an environment variable containing the fixture configuration. Keep the existing validation account and personal accounts out of this workflow. The fixture field names are:

   | Fields | Values |
   | --- | --- |
   | `organizationId`, `projectId` | Synthetic organization and empty image project GUIDs |
   | `projectName` | Exact project link label |
   | `reviewEnvironment`, `receiptEnvironment` | Exact environment names shown in Workbench |
   | `reviewPlacement`, `receiptPlacement` | Exact placement link labels shown in the environment inspector |
   | `reviewPlacementId`, `receiptPlacementId` | The two distinct synthetic placement GUIDs |
   | `expectedReview` | `application`, `engineId`, `targetId`, `digest` (including `sha256:`), `storageStatus` (`New` or `Retained`), `volumeName`, and `mountPath` from the approved fixture |
   | `expectedReceipt` | `launchId`, `httpReadiness` (for example `Healthy`), and `containerHealth` (for example `healthy`) from the recorded fixture |

4. Open a separate activation PR targeting `staging-qa`. Use the deployment receipt to fill `.github/staging-qa-run.json` with the full `releaseCommit` and `javascript` and `stylesheet` objects. Each asset object contains its exact `path` (the `/assets/index-*.js` or `/assets/index-*.css` URL path) and lower-case `sha256`. Review the activation-only diff and current deployed release before merging. The environment reviewer can then approve the queued job for the single authorized walkthrough. The workflow checks both assets before submitting the login form.

## Evidence and boundaries

The browser opens only the staging origin over HTTPS. Chromium request interception evaluates each redirect hop, blocks changes outside the authorized authentication endpoints, and scopes reads to the configured fixture. The one scoped review POST invokes the product's non-persisting review endpoint, which reads target and image facts and returns a short-lived review ticket. The separate deployment confirmation is outside the request policy. The script opens an existing receipt and cancels onboarding before saving. [Review handler](../../../src/Portal/DeploymentTemplateEndpoints.cs) · [Review and launch handlers](../../../src/Portal/OciRuntimeEndpoints.cs)

The Actions job summary records fixed checkpoint names, the expected source commit, and sign-out status. It omits credentials, tokens, cookies, account and fixture identifiers, query strings, screenshots, traces, and server response bodies. A missing fixture, changed selector, blocked request, unexpected review or receipt fact, or different release asset fails the check. A verified fixture permission limit is reported as incomplete and fails the acceptance gate. The desktop and 320 px checks use the same browser session. At 320 px the browser opens Builds, generates the placement review, and opens and cancels onboarding with the keyboard. It checks where focus lands and opens the publication disclosure to confirm the registry and repository can be chosen later. The controls follow the existing [onboarding](../../../tests/project-onboarding.mjs) and [placement](../../../tests/essentials-placement-promotion.mjs) tests.
