# Nuplane Developer Portal

The first slice uploads a real NuGet package, resolves an image plan, builds and verifies the approved plan, and publishes a candidate to a local OCI registry. It uses Keycloak for browser sign-in, ASP.NET Core and CShells for the API, React and Tailwind for the UI, EF Core for data, and Wolverine for durable dispatch.

## Run locally

Prerequisites are .NET 10, Node.js 22, Docker, and Docker Buildx.

```sh
npm --prefix src/Web ci
dotnet pack src/HelloFeature -o .artifacts/packages
dotnet run --project src/AppHost
```

Open `http://localhost:5315` and sign in as `acme-dev` or `contoso-dev` with password `nuplane-local-only`. These are local development fixtures. Each account sees its own organization's `hello-host` project. Use **Appearance** to choose Light, Dark, or follow your system setting. The realm disables public registration.

Upload `.artifacts/packages/Acme.Hello.0.1.0.nupkg`, review the plan, choose **Build image**, then choose **Publish candidate**. The published result includes digest-pinned pull and run commands. The sample endpoint is `http://localhost:8080/demo/hello` once the container is running. **Live work** shows queued and executing operations and recent results. Select an operation to see its current stage. Open **View operation logs** to follow new log output as it arrives.

The development AppHost runs the portal, worker, and runner as separate processes. SQLite and artifact storage live under `.artifacts/dev`. The runner serializes operations against the local Docker daemon and gives each operation a fresh workspace. This topology is for trusted development inputs. Production needs a per-attempt isolated Linux runner adapter, durable private artifact storage, and a registry with tenant-scoped pull and push credentials. The local registry is unauthenticated and listens on loopback.

## Invite someone to an organization

1. Sign in as the local `portal-operator` account. Use **Create an organization** to provision the organization's `hello-host` starter project and create its first owner's invite. Use `pilot-owner@example.invalid` for the local owner.
2. Copy the invitation link and open it in a separate browser profile. Sign in as `pilot-owner` and accept the invitation.
3. As the owner, use **Invite a developer** with `pilot-dev@example.invalid`. Open that invite as `pilot-dev` and accept it to get access to the project. The local accounts use the password `nuplane-local-only`.

For a pilot, configure the Keycloak users or federated identities, turn on email verification, and set `Identity:OperatorSubjects` to the approved Keycloak subject IDs. Invite issuers copy links and share them privately. Recipients must sign in with the verified email on the link. An invitation expires after seven days and can be accepted once. An operator can replace a pending first-owner invitation before it is used, which invalidates the old link.

## Exercise the first slice

```sh
dotnet build Nuplane.Portal.slnx
npm --prefix src/Web ci
npm --prefix src/Web run build
(cd src/Web && npx playwright install chromium)
npm --prefix src/Web run test:e2e -- Sqlite
npm --prefix src/Web run test:e2e -- SqlServer
```

The harness creates its own Keycloak, registry, and (for the SQL Server case) database containers on loopback. It exercises operator provisioning, owner and developer invitation acceptance, expired and reused invitations, wrong and unverified accounts, and cross-organization access. It then kills the worker after the runner accepts the build and checks that the browser shows the recovered build executing alongside a queued plan. It follows the live verification log and pulls and runs the resulting registry digest. Use a supported x64 Linux host for SQL Server validation. To use an existing Chrome installation locally, set `PORTAL_BROWSER_EXECUTABLE`. Test logs are saved under `.artifacts/tests`.

For schema changes, restore the local EF tool and add a migration for each context.

```sh
dotnet tool restore
dotnet ef migrations add <Name> --project src/Persistence --startup-project src/Portal --context SqlitePortalDb --output-dir Migrations/Sqlite
dotnet ef migrations add <Name> --project src/Persistence --startup-project src/Portal --context SqlServerPortalDb --output-dir Migrations/SqlServer
```
