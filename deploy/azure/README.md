# Azure build services

The Bicep template defines an Entra-only Azure Batch account, private Blob Storage containers for packages and build artifacts, and an Azure Container Registry with anonymous pull disabled. It creates separate managed identities for the portal, worker, and trusted publisher. The storage containers and registry require credentials even when reached over public endpoints. The template creates no Batch pool or compute nodes.

Compile the template locally from the repository root.

```sh
az bicep build --file deploy/azure/build-services.bicep --stdout > /tmp/nuplane-build-services.json
```

Use an approved pilot resource group and region for Azure validation. The deployment principal needs permission to create the resources and their role assignments. Check the Batch dedicated-core quota and intended Linux VM SKU in the target region before scheduling any build. [`Azure Batch quotas`](https://learn.microsoft.com/azure/batch/batch-quota-limit)

## One build per Azure Batch job

- The worker uses the operation ID as the stable external job ID and a fixed task ID inside that job. It adopts existing jobs and tasks after an ambiguous response or process crash. Azure should use a job-lifetime auto-pool with one dedicated Linux Docker-capable VM and one task slot. Batch deletes the pool when the job completes. [Azure Batch jobs](https://learn.microsoft.com/rest/api/batchservice/jobs/create-job) · [Docker-capable nodes](https://learn.microsoft.com/azure/batch/batch-docker-container-workloads)
- The build node runs the one-shot runner below. The worker supplies read URLs for the operation's own package or approved build inputs and write URLs limited to its result blobs. Use short-lived user-delegation SAS URLs and keep them out of task output and application logs. Keep the portal, worker, and publisher identities off the compute node. [Blob delegation](https://learn.microsoft.com/azure/storage/blobs/storage-blob-user-delegation-sas-create-dotnet)
- The dispatch adapter must use a conditional Blob Storage create as the start marker before image execution. This prevents a Batch system-level restart on a fresh node from executing the same attempt again. A new attempt takes a new operation ID. Treat a Batch task as successful only when its scoped, complete result is present.
- A separate trusted process publishes the verified image and records its digest. Its managed identity can push within the `nuplane/` repository namespace. Before exposing Docker pull, verify that the user belongs to the organization and issue pull-only credentials for the project's repository. Validate both the allowed pull and a cross-organization denial against the real registry. [ACR repository permissions](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-abac-repository-permissions) · [ACR scoped credentials](https://learn.microsoft.com/azure/container-registry/container-registry-token-based-repository-permissions)

## Runner entry point

On a dedicated node with Docker, Buildx, and .NET 10, invoke the runner with the serialized `OperationInput` and an operation workspace.

```sh
dotnet Nuplane.Portal.Runner.dll --execute-job "$workspace" "$input_file"
```

Stage the package at `<org>/<project>/packages/<package>.nupkg` for planning, or unpack the approved plan's `inputs.zip` under `<org>/<project>/jobs/<parent>` for building. Path IDs are hyphenless GUIDs. The task writes `result.json` under `<org>/<project>/jobs/<operation>` together with its `inputs.zip` or `verified-image.tar` on success. Copy any `build.log` along with the result. Running the command again against the same completed workspace returns the recorded result. Publication credentials belong to the trusted publisher.

The Bicep deployment and runner mode are independent of local Aspire. Wiring the worker to Azure Batch, moving the portal's local artifacts to Blob Storage, and implementing ACR publication and pull authorization remain necessary for a staging deployment.
