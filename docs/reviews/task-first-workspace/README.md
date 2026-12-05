# Task-first workspace navigation (#64)

An operator arriving signed in should be able to open a project, inspect an environment, or review a deployment without visiting a scene or creating a local preview island. A returning operator needs the same build, publication, deployment, environment selection or recorded observation when following a saved link.

The organization home opens **Projects**. From there, the workspace rail opens the project directory, packages, deployments and environments. A project opens its **Build plan**, with project tabs for Builds, Candidates, Build and publish, and Releases. The release workflow keeps its existing inputs, receipts and action gates and uses compact controls with literal labels. Business map and its dependency inspector remain available for operational inspection. The illustrated World and Harbor are not primary destinations. They can still be opened from their original bookmarks; the visual studies entry is secondary to the Business map.

This is a navigation and presentation correction, not a redirect from every legacy URL and not a new overview screen. Redirecting exact Harbor/recorded links would lose their requested resource or observation. The shell's brand, organization breadcrumb, and selector lead to Projects without inherited project/scene selection. The old `environment` value used by World stays separate from the configured environment selection used by the operations inspector. The same authorization and unavailable states apply; visiting or leaving a view never confirms a build or deployment.

## Destinations and compatibility

| Task | Where it opens now | Preserved context |
| --- | --- | --- |
| Sign in, click the brand or organization breadcrumb, or switch organizations | **Projects** | The chosen organization; old project and preview-island selection are cleared on an explicit return home |
| Select an environment | **Environments** and its dependency inspector | The configured environment and resource selection; reload and Back/Forward restore them |
| Review a stock template or an existing OCI image | **Deployments**, in the main content area | The template, target, resolved image and existing review/confirmation rules; runtime history restores an exact launch |
| Review a published image or hosted deployment | **Candidates**, **Releases** and the **Hosted deployment** receipt | The publication ID and exact digest, or the exact hosted operation ID; the existing owner gate and review ticket still apply |
| Use an old World, Harbor or recorded-observation link | The requested preview or inspector | Project, local layout, publication, facility, recorded heartbeat or observation, as present in the original link |
| Open the former sample catalog or a registry record | **Applications**, the selected project's **Package library**, or **Container registries** | The project or the selected registry ID; the sample recipe is no longer an operational destination |

The asset kit and dated Harbor evidence are unchanged. The old Harbor remains accessible for its exact saved reviews and optional visual studies. The conventional pages reuse existing authorization, graph, runtime and provider contracts; there are no new endpoints, migrations or deployment behavior.

## Signed-in implementation evidence

The disposable SQLite, Keycloak and Docker fixture used a fresh sign-in at the root and exercised the journey at desktop and 320 px: open the project, reload Build and publish, inspect a saved Staging environment, return via the organization breadcrumb, and restore the selection with browser history. The fixture also switched organizations, reopened old World and Harbor routes, followed an exact registry link, and verified that a member without build authority still cannot review a registry image.

| Screen | 1440 px | 320 px |
| --- | --- | --- |
| Projects after sign-in | [Desktop](projects-desktop.png) | [Narrow](projects-mobile.png) |
| Project build and publish controls | [Desktop](build-and-publish-desktop.png) | [Narrow](build-and-publish-mobile.png) |
| Staging in the environment inspector | [Desktop](environments-desktop.png) | [Narrow](environments-mobile.png) |
| Stock Elsa Essentials deployment review | [Desktop](stock-review-desktop.png) | [Narrow](stock-review-mobile.png) |
| Existing registry image with resolved digest | [Desktop](registry-review-desktop.png) | [Narrow](registry-review-mobile.png) |

[Run receipt](receipt.json). The focused test did not submit a deployment; the template and registry review requests resolved inputs for confirmation. Run it with `npm --prefix src/Web run test:e2e -- Sqlite --workspace-navigation` after the normal .NET and web build. The complete First slice runs the ordinary journey plus the existing approval, deployment, legacy bookmark and recovery regressions.

These are local implementation captures, not a staging qualification. Independent product/QA review of the deployed revision, including fresh sign-in and the same desktop/narrow journey, remains a separate release gate tracked in [#64](https://github.com/valence-works/packboat/issues/64#issuecomment-7446275922).
