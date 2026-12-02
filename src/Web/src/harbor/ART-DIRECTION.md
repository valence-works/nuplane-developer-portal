# Artisan Harbor visual checkpoint

**Decision pending.** Review the opt-in Harbor and Berth studies at desktop and phone sizes. The owner decision covers the camera, material treatment, town density, silhouettes and Berth state readability. Further asset production and a change to the default workspace depend on that review.

To open the review, run the local AppHost from this branch, sign in, and open the project to review. Set the workspace URL's `view` query parameter to `harbor-review`, preserving `organization` and `project`. The review reads that project's local Berth. **Open workbench** returns to the selected project.

## Place and composition

The north edge carries the small feed, database and compute landmarks. Terracotta and sage workshop roofs face a shared compass plaza. The loading shed and cargo inventory sit near the waterfront. The lower quay gives the power cabinet, container and gantry room to read as one service station. The sleeping ginger cat sits beside the terracotta workshop door.

Use sandstone for public ground, limewash and ochre timber in workspaces, cobalt corrugated steel for images, saffron gantries for handling them and turquoise water at the edge. Keep doors open toward the viewer so a bench, parcels or fans can identify a building from its contents. Afternoon light comes from upper left. Short contact shadows fall behind the near edge of a footprint. Use fewer, larger details at the actual display size.

## Projection and layers

- The layout target is orthographic with a 2:1 ground diamond. A nominal tile spans 64 × 32 design units and each building uses the proposed tile reservation in the manifest. The illustrated terrain includes a distant horizon and has perspective variation. Screen the front Berth orientation against the quayside in this review before adopting a strict tile grid for larger districts.
- Author against a 1440 × 960 ground plate. The origin is at top left. Placement percentages record the ground contact at bottom center of each export. A 3 × 2 Berth reserves a footprint independently of its taller gantry. The plate has a top-left anchor.
- Sort interactive structures by ground-contact Y. Avoid obstructing a neighbor’s name or primary silhouette. In the review, the plaza and open paths separate selectable landmarks. Native keyboard focus raises a landmark temporarily.
- Terrain contains paving, quay, water, distant buildings, vegetation and a dinghy. Operational facilities, the portable container and the Berth overlays remain independent. Keep semantic relationships in the resource model. Contact shadows and decorative props carry no operational meaning.
- Treat the station foundation, steps, cabinet and gantry as one fixed layer. Draw a portable container on the pad only when occupancy was observed. A suspended delivery motif identifies an active pull. In running state, a separate cable connects the crate, a fan turns and the cabinet beacon lights. Retain the container on stop when it exists. An alert marker or stale question mark can appear with or without a container. The visible phase and inspector are real text.

## Renderer and interaction

The existing Workshop already uses React, DOM controls and image assets. Eight native buttons with positioned images handle this checkpoint. The browser supplies accessible names, focus, keyboard selection, responsive layout and panning of the zoomed map. This scope needs no custom hit-testing, continuous scene redraw or engine runtime.

The same facility is selectable through the map or the native facility selector. On compact layouts the selected label remains prominent and the user can enlarge the map. Selecting a resource changes the inspector. Only the running fan loops, and reduced-motion preference disables it. The review sends no lifecycle or provisioning commands.

The current workspace supplies the project ID and name. An optional second authorized project may occupy the sage workshop. Each unbound landmark identifies itself as a concept placement when inspected. The Berth receives the observed phase and last known occupancy. Absence of an observation yields Unknown. The nine samples in **Berth studies** are explicitly illustrative and do not write into the Harbor. Running describes a runtime process, with application readiness observed separately.

## Asset pipeline and provenance

The typed asset manifest lists image URLs, pixel dimensions, anchors and layers. Its site entries define placement coordinates, widths and tile footprints. The URLs are local imports so Vite fingerprints the files. [Asset manifest](./harborArt.ts)

Four original ImageGen outputs supplied one terrain plate, a working-facility sheet, an infrastructure concept sheet and one two-piece Berth kit. The sheets were split along their transparent gutters. For export, resample with high-quality filtering, retain alpha, encode WebP at quality 0.85 and verify the silhouettes over sandstone and near the quay edge. Neutral, lowercase kebab-case filenames identify physical objects. The ten exports total 769,052 bytes. The two mood references, supplied concepts and prototype screenshots stayed outside the distributed artwork. No third-party artwork was imported or relicensed. [Generation briefs and export bounds](./GENERATION.md)

## Review evidence

The component was exercised in Chromium using a 1000px-wide desktop stage and a 390px mobile viewport with a sample project and running observation. All eight ground targets could be selected. At 390px, the smallest footprint measured 47 × 47 CSS pixels and the page fit the viewport. The native selector, keyboard activation, scrollable enlarged map, nine-state gallery and reduced-motion fallback were exercised. An isolated 30-selection sample from click until the second animation frame measured 33.3ms median and 33.5ms at the 95th percentile on the local Mac. This measures a warm component, excluding network, service latency and image decode. The actual workspace route and Docker operations require separate evidence.

For owner review, compare the stage in the actual workspace at both sizes, then open **Berth studies**. In particular, check the industrial silhouette at phone scale, the visibility of the empty pad versus a retained stopped crate, and whether the two project workshops remain distinct without labels.

## Authenticated review captures

These captures came from the SQLite browser suite with the Packboat branding, Workshop, runtime and Cargo review branches combined. The developer selected a published SHA-256 digest, confirmed the launch and received the sample application's HTTP response before opening the visual review. The inspector reads the same project and running instance. The mobile capture shows the review panel within a 390px viewport. The nine-state gallery uses labeled sample observations.

[Desktop workspace](../../../../docs/reviews/artisan-harbor/desktop.jpg) · [Phone panel](../../../../docs/reviews/artisan-harbor/mobile.png) · [Berth comparison](../../../../docs/reviews/artisan-harbor/berth-states.png)
