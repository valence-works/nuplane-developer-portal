# Artisan Harbor environmental composition study

The owner selected the individual buildings, colors and detail from the first checkpoint and requested a second study of the place around them. The 2:1 master harbor painting sets the composition. Visual approval of this revision is pending.

## Geography

Follow the eye from the open workshops high on the left through the olive garden, down the steps to the marked cargo apron and across the channel to the service pier. A loading shed stands beside the little boat on the lower-left landing. Behind the yard the tank silhouettes, parcel shelves and fan house read as a utility terrace. The lighthouse and watchtower orient the shore. The sleeping ginger cat occupies the sunny front lip of the pier.

| District | Facilities | Ground and scale |
|---|---|---|
| Workshop lane | Terracotta and sage workshops | A two-level lane climbs behind the planted plaza. Larger open facades face the lane with clear approaches to their workbenches. |
| Utility terrace | Supply depot, archive, runner house | Three smaller facilities share the upper service street. The tanks and roof fans break its skyline. |
| Cargo waterfront | Loading Dock and Cargo Yard | The boat, dock and apron follow the same working shoreline. Separate crate motifs occupy the marked yard bays. The layout represents an aggregate registry. |
| Service pier | One operational Berth | A channel separates the wharf from the inventory. The station tracks the pier axis. A single observed instance can occupy the service station. |

District centers, camera bounds and traversable paving polygons live beside facility ground contacts in the manifest. A district represents navigation geography. Project identity, image digest, runtime occupancy and relationships come from the corresponding authorized resource.

## Camera, scale and layers

- The panorama measures 1774 × 887. Its screen origin is top left. District centers, bounds, site ground contacts and widths use percentages of that scene. Maintain the 2:1 frame at overview and zoom. This frame ratio is separate from the nominal 64 × 32 isometric ground tile used to reserve facility clearance. The painted harbor uses a shallow perspective toward the distant shore.
- Each building's ground contact sits at the bottom center of its transparent export. The site manifest records a proposed tile footprint for future layouts. Scale and depth follow the physical terraces. Low, soft contact shadows under the silhouettes ground the buildings on the paving.
- Assemble eleven environment modules in manifest order. Sky and open water establish the unbounded surfaces. Inhabited uplands, lighthouse island, workshop headland, utility terrace, planted switchback and fountain, cargo apron, loading quay, fishing boats and service pier have separate assets and bounds. Each of the five navigable ground modules declares a local paving polygon. Contact edges follow terraces, courtyards, stairs and shoreline.
- Register every facility to its own terrain module with local ground coordinates and width. A module can move with its attached resources while preserving selection identity. The service pier carries its own cat, ladders, masonry and mooring hardware. All eight working or concept facility locations remain separate controls and sprites. One Cargo Yard button composes its existing crane/stack with two portable steel-crate motifs. Their visible count illustrates the site. Interactive inventory belongs in the inspector.
- The composition study preserves the perspective and shoreline of one sector. Several modules meet the sector’s edge, and their terrain borders are authored for this composition. For repeatable district construction, use the separate grid kit to build road, land, wall and water geometry at shared 2:1 tile coordinates. Its repeatable materials and billboards can be laid out independently of the panoramic study. [District kit and anchors](./district/art/ASSETS.md)
- Use sandstone, warm limewash and ochre timber in workspaces, cobalt corrugated steel for images, saffron gantries for handling them and turquoise water at the edge. Preserve open doors, workbenches, tile roofs, sunlit contact edges and direct upper-left light. At overview scale a silhouette and relative position should identify the place. Use normal readable UI text for its precise identity.
- Draw the station base, rails, crane and power cabinet together. An observed container occupies a separate layer. The service station and overlays share an orientation along the quay. A connected black-and-brass cable, cabinet fan and steady beacon distinguish running from stopped. The moving fan respects reduced motion. A retained instance remains visible during failure or stale observations when the last known occupancy supports it.

## Resource observations

The primary workshop binds to the current authorized project. The sage workshop can bind to a different authorized project. Unbound landmarks identify themselves as concept placements in the inspector. A missing Berth observation yields Unknown. Display the observed phase and last known occupancy independently. The separate nine-state study uses clearly identified sample observations. Application readiness has its own observation.

All artwork remains beneath native DOM controls and text. A keyboard-accessible selector and direct selection lead to the same inspector. Resource commands remain in the authenticated application. The art study performs no provisioning or lifecycle actions.

## Assets and validation

The typed manifest lists exported dimensions, local URLs, normalized anchors, layers and placements. Vite fingerprints the imports. The artist retained the facility assets, matted the separate neighborhood and shoreline modules from the generated study, and produced independent sea/sky and courtyard fountain art. The twenty environment and facility exports total 1,306,118 bytes. The separately reusable district kit totals 147,466 bytes. Only the derived artwork ships. [Asset manifest](./harborArt.ts) · [Generation ledger](./GENERATION.md)

Chromium rendered the revised component at 1000px desktop stage width and in a 390px mobile viewport with a sample running instance. On the compact overview each of the eight facility centers hit the intended button. The smallest measured 44 × 43 CSS pixels. Keyboard selection, native selector, zoom, nine study states and reduced-motion behavior passed. The page fit the viewport. A warm 30-selection sample measured 33.3ms median and 34.0ms at the 95th percentile from click to second animation frame. These measurements exclude image decode and network. Authenticated route captures and real Docker observations are separate evidence. A second Chromium composition fixture assembled all eleven modules and attached each site to its module using local coordinates. All eight resting ground anchors and widths registered within 0.006 percentage points of their expected world values. Translating the service pier 80 pixels left and 30 down moved its Berth by the same measured delta. Removing it exposed water. The crop meets the right edge of the panorama, so it remains an edge module for reviewed placements.

For approval, review the actual application at both sizes. Check whether the waterfront reads as one inhabited town, the districts remain identifiable as the camera moves, and the empty, running, stopped and stale Berths remain distinguishable at ordinary zoom. Additional neighborhoods and facility art await that decision.
