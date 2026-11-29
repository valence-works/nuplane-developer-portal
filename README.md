# Nuplane Developer Portal

The first slice uploads a real NuGet package, resolves an image plan, builds and verifies the approved plan, and publishes a candidate to a local OCI registry. It uses Keycloak for browser sign-in, ASP.NET Core and CShells for the API, React and Tailwind for the UI, EF Core for data, and Wolverine for durable dispatch.

## Run locally

Prerequisites are .NET 10, Node.js 22, Docker, and Docker Buildx.

```sh
npm --prefix src/Web ci
dotnet pack src/HelloFeature -o .artifacts/packages
dotnet run --project src/AppHost
```

Open `http://localhost:5315` and sign in as `acme-dev` or `contoso-dev` with password `nuplane-local-only`. These are local development fixtures. Each account sees its own organization's `hello-host` project. The realm disables public registration.

Upload `.artifacts/packages/Acme.Hello.0.1.0.nupkg`, review the plan, choose **Build image**, then choose **Publish candidate**. The published result includes digest-pinned pull and run commands. The sample endpoint is `http://localhost:8080/demo/hello` once the container is running.

The development AppHost runs the portal, worker, and runner as separate processes. SQLite and artifact storage live under `.artifacts/dev`. The runner serializes operations against the local Docker daemon and gives each operation a fresh workspace. This topology is for trusted development inputs. Production needs a per-attempt isolated Linux runner adapter, durable private artifact storage, and a registry with tenant-scoped pull and push credentials. Invite issuance and acceptance are future work. The local registry is unauthenticated and listens on loopback.

## Exercise the first slice

```sh
dotnet build Nuplane.Portal.slnx
npm --prefix src/Web ci
npm --prefix src/Web run build
(cd src/Web && npx playwright install chromium)
npm --prefix src/Web run test:e2e -- Sqlite
npm --prefix src/Web run test:e2e -- SqlServer
```

The harness creates its own Keycloak, registry, and (for the SQL Server case) database containers on loopback. It logs in as both seeded users, checks cross-organization access, kills the worker after the runner accepts the build, restarts it, then pulls and runs the resulting registry digest. Use a supported x64 Linux host for SQL Server validation. To use an existing Chrome installation locally, set `PORTAL_BROWSER_EXECUTABLE`. Test logs are saved under `.artifacts/tests`.

For schema changes, restore the local EF tool and add a migration for each context.

```sh
dotnet tool restore
dotnet ef migrations add <Name> --project src/Persistence --startup-project src/Portal --context SqlitePortalDb --output-dir Migrations/Sqlite
dotnet ef migrations add <Name> --project src/Persistence --startup-project src/Portal --context SqlServerPortalDb --output-dir Migrations/SqlServer
```
