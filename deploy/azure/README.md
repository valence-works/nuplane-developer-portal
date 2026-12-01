# Azure staging

The portal and worker run as separate Container Apps. Keycloak handles sign-in and Azure SQL holds the portal queue and identity data in separate databases. Azure Batch runs each plan or build in its own one-node Linux pool. The worker publishes verified archives to a private ACR repository using a separate managed identity. The build node receives scoped Blob URLs for its inputs and outputs.

## Provision staging

Use an approved subscription and resource group. Start with these Bicep templates in order, compiling each with `az bicep build --file <file>` before deployment.

1. Deploy `build-services.bicep` for private Blob containers, ACR, Batch, and workload identities. Check the pool quota and the total and per-family dedicated vCPU quotas in the Batch account. Set `batchVmSize` when deploying the portal to choose a size in a family with enough dedicated vCPUs. [Azure Batch quotas](https://learn.microsoft.com/azure/batch/batch-quota-limit)
2. Deploy `portal-data.bicep` for the Azure SQL logical server and the `portal` and `keycloak` databases. Create contained users `nuplane_portal`, `nuplane_worker`, and `nuplane_keycloak` in their respective databases. Portal and Keycloak run their schema migrations at startup. Use unique generated credentials through secure deployment parameters. The template allows Azure service traffic to SQL for this staging topology.
3. Deploy `identity-host.bicep`. In Keycloak, configure the invite-only realm with the portal's HTTPS callback and logout callback. Record its OIDC authority, confidential client secret, and the subject of the initial portal operator. Use a PKCE-enabled client with an exact callback URL.
4. Build and publish the `portal` and `worker` Dockerfile targets to `nuplane/system/portal` and `nuplane/system/worker` in the staging registry. Give the deployment principal write access to that namespace. Pass image references pinned to registry digests to `portal-host.bicep`.
5. Stage the `runner` target and `batch-task.sh` in the `build-artifacts` container under a versioned prefix. Pass the prefix and SHA-256 of the runner archive to `portal-host.bicep`. Give the deployment principal Blob Data Contributor on the containers used for bootstrap uploads.
6. Deploy `portal-host.bicep` with the SQL connection strings, Keycloak settings, feed URL, and outputs from `build-services.bicep`. Include `Command Timeout=180` in the portal and worker SQL connection strings to allow time for Wolverine's initial schema inspection. For a standard NuGet v3 feed, provide a read-only token if required. For a private Azure Blob feed, use the portal's managed identity and a service index under the `packages` container. Assign registered feeds to individual projects to resolve their transitive dependencies.

Keep deployment parameter files containing credentials outside version control. The templates accept secure parameters for the SQL, Keycloak and optional NuGet credentials.

Set the secure `workspaceCredentialKey` parameter to a Base64-encoded 32-byte random key for organization-owned connections. Keep the same key across portal and worker redeployments. Both services need it to read stored credentials and authorize per-plan feed requests. The portal uses stored feed credentials on behalf of the plan. Owners can register a NuGet feed using a read token and a public Azure Container Registry using a repository-scoped token. Grant that token `content/read` and `content/write` for the destination repository. Deploy the current runner bundle so reviewed plans include workspace revision, destination, and the locked package archives. [ACR repository-scoped tokens](https://learn.microsoft.com/azure/container-registry/container-registry-token-based-repository-permissions)

Set `batchWaitForPlanPoolRelease` for a pilot with one Azure Batch pool slot. Plans and builds across projects remain queued in the portal while another job is active or Azure is releasing its pool. Candidate publication runs on the worker.

Staging keeps one worker replica warm at 0.75 vCPU and 1.5 GiB and uses S0 for the portal database. To restore the previous sizes, deploy the host with `workerCpu=1` and `workerMemory=2Gi`, or deploy the data template with `portalDatabaseServiceObjective=S1`. Drain queued work before changing the database tier.

The worker also moves the `stable` tag. The portal serializes promotions per repository and checks the current digest against the reviewed digest before writing. Use the portal as the writer of that tag to coordinate concurrent promotions.

## Deliver organization invitations

Deploy `invitation-email.bicep` to create Azure Communication Services Email with an Azure-managed sender domain. Create an SMTP username linked to a dedicated Microsoft Entra application and scope its email role to the Communication Services resource. Both Nuplane and Keycloak use `smtp.azurecomm.net` on port 587 with STARTTLS. Use the return value `sender` as the From address. [Azure SMTP authentication](https://learn.microsoft.com/azure/communication-services/quickstarts/email/send-email-smtp/smtp-authentication)

Configure the shared customer realm's SMTP settings. Create a confidential `nuplane-invitations` client with service accounts enabled and interactive flows disabled. Give its service account the realm-management `manage-users` role in the customer realm. Allow the portal's HTTPS origin followed by `/invite/return/*` as the redirect URI. Keycloak emails password setup to new users and confirms ownership of the address. The portal sends the organization link directly to existing users.

Add `nuplane-invite-provisioned` under the realm's user profile attributes. Give only administrators permission to view and edit it. Nuplane uses the attribute to restrict password setup to accounts created by its invitation service.

Pass `invitationSmtpSender`, `invitationSmtpUsername`, and the secure `invitationSmtpPassword` and `invitationKeycloakSecret` to `portal-host.bicep`. Update the SMTP secret in both services when rotating it. Organization owners can send or resend from **Organization access**. Resending replaces the previous link. The app records submission to the mail provider, and owners can retry if the submission fails. Keycloak password-setup links expire after 30 minutes at most, while portal invitations expire after seven days.

## Package the runner

```sh
docker buildx build --platform linux/amd64 --target runner --load \
  -f deploy/azure/Dockerfile -t nuplane-azure-runner:staging .
docker save nuplane-azure-runner:staging -o runner.tar
shasum -a 256 runner.tar
```

Upload `runner.tar` and `batch-task.sh` beneath the same versioned prefix. The task checks the runner archive digest and uses a conditional Blob create before execution. The worker adopts the Batch job ID after ambiguous dispatch. The task uploads `result.json` after the verified archive or plan inputs, so the worker can distinguish completed work from interrupted artifact transfer.

## Verify with a real build

- Sign in as the staging operator, create an organization, and use the owner invite. Add a developer and verify that another organization cannot see that project's plans or logs.
- In the developer session, select **Use a package from the connected feed**, enter a package ID and exact version, and review the pinned plan. Confirm the archive includes its package source and digest without feed credentials.
- Build and verify the plan, publish the candidate, and pull the recorded digest from ACR. Assign the user read access to the exact project repository. Confirm that another identity with no assignment cannot pull it. [ACR repository permissions](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-abac-repository-permissions)
- Kill the worker after Batch accepts a build. On restart, check that it adopts the same Batch job and only one execution writes a verified result.

Previously provisioned sample projects continue to use the deployment's feed and registry unless an owner configures workspace resources for them.
