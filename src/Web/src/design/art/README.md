# Packboat artwork

[art.ts](art.ts) registers the selected pieces from the owner-supplied original Packboat modular art kit. There are 24 world sprites, 28 compact entity sprites and four repeating materials. Their combined encoded size is approximately 1.55 MB. The source sheets, seven reference/UX images and avatar concepts remain in the handoff. Runtime consumers import individual asset URLs through the manifest.

## Using the art

| Export | Coordinates and intended use |
| --- | --- |
| `worldArt` | `width` and `height` are native pixels. `anchor` is the ground registration point in fractions of the trimmed image, measured from top left. Place its ground center on the projected grid. `footprint` is a logical allocation in cells. |
| `worldArt.*.connections` | Doors, approaches, dock ends and equipment sockets are local normalized points. The `referenceWidth` supplies the floor projection at a 64 by 32 unit grid cell. Prop crowns and optical weight can be scaled independently of collision. Use the paired Berth geometry for mounted cargo. |
| `worldArt.*.depthRange` | Bounds of the rectangular allocation along the grid's x + y depth axis, relative to its center. Sort physical instances by their projected ground anchors. An overlay inherits its parent’s depth and elevation. The prefabs support the illustrated orientation. Rotating a ramp or wall to a different compass direction requires a matching construction piece or projected geometry. |
| `entityArt` | Center each icon with its own aspect ratio inside the UI box. Prefer 40–72 px for catalogs and inspector headers. At 24 px, use a nearby text label. Fine distinctions including verification need explicit state text at every size. |
| `materials` | Opaque standalone repeat swatches for the upper surfaces and the exposed quay face. Clip them to connected renderer geometry. Grass and paving are 128×128, water is 160×160 and quay stone is 128×64. A shared texture origin makes a road or shoreline continuous across neighboring cells. |
| `berthRig` | All points are local fractions of the specified sprite. Width is a fraction of the parent Berth. The stationary tower's original amber glass can be composited inside `beaconBounds`. |

The sleeping cat, trees, boat and courtyard home dress the environment. The home comes from a manually traced house on the compact environment island. Its 95×72 native resolution supports distant neighborhood placements. The registry’s integral stack forms its illustrated silhouette. Actual registry image counts or runtime instance counts come from resource data.

The empty station has an unlit lens. For a fit study or a confirmed retained runtime container, render the crate at `berth.width * berthRig.containerWidth`. Preserve its aspect ratio and subtract its scaled ground anchor from `berthRig.seat`. The cable endpoints are `berthRig.socket` in station space and `berthRig.containerPlug` in mounted crate space. The static loop on the yellow gantry belongs to the hoist. The independent service cable and status beacon follow observed operation state. Retained cargo with stale observation preserves its last recorded placement and requires an explicit observation label.

The compact green-sealed `published` sprite depicts a verified publication. The green-lit `runtime` sprite depicts a running instance. Use a neutral representation for missing observations, including an immutable image whose verification is unknown. Every command, recommendation and status label comes from application data.

## Extraction and review

The cutouts were identified as connected silhouettes against each sheet’s measured paper color. Border-connected paper was removed first. Enclosed apertures were then identified separately under gantries, between rails and through branches. Pale stone, the cat's fur, cardboard tape and white document highlights retain their opaque interiors. Selected shadows around compact illustrations carry translucent neutral pixels. The files retain the source raster dimensions, with WebP color compression and lossless alpha. The independent Berth lens uses the same registration as the source tower.

The materials use interior surface samples, rectified from their illustrated planes, with a narrow overlapping blend at the repeat boundaries. Original tile outlines and exposed side walls were excluded from the three top surfaces. Opposite decoded pixel rows and columns match exactly for all four textures.

| Review sheet | Purpose |
| --- | --- |
| [World silhouettes](review/world-contact.webp) | All 24 registered pieces against dark slate, turquoise and warm sand, including the independent lens. |
| [Actual icon sizes](review/entity-sizes.webp) | Every compact entity at 24, 40 and 72 px, with alternating light and dark surfaces. |
| [Terrain repetitions](review/material-repeat.webp) | Each swatch repeated horizontally and vertically at half scale. |
| [Berth registration](review/berth-registration.webp) | The same 490×319 station at native size, vacant and with a separately placed 310×249 crate, cable and lens. This is a geometric fit study. |

The decoded files were checked against the manifest and original sheet bounds. Each sprite contains transparent exterior and fully opaque art. The silhouettes, retained light details, apertures and cable endpoints were checked visually across these boards. The [art checkpoint](https://github.com/valence-works/packboat/issues/17) and [expandable districts work](https://github.com/valence-works/packboat/issues/24) cover review of the composed application and future orientations.

## Source identification

The manifest records the original sheet stem and the upper-left pixel bounds of each selected source region as `[x, y, width, height]`. Material bounds include the edge-overlap samples. Source files can be identified by their SHA-256 digests.

| Source sheet | SHA-256 |
| --- | --- |
| `01-terrain.png` | `036eaa56ea7cb236a4b5402b7ec3413eb23ba25517592b4d855bb6d61d8f84c1` |
| `02-construction.png` | `876d94a9af71fe75f43fe1187db8ad36f05740a4b3b0abe50b61c14aeadd5c04` |
| `03-facilities.png` | `6b9b50d6c85156769febd6f93a2cecb01bcb4c73354a3d4270fc3d37d36e3c23` |
| `04-environmental-props.png` | `df4519e92cb096dbf05b67850a053cfad049c13781b18acfc3ba452d3af2e933` |
| `05-delivery-entities.png` | `8f963c9d2550c2a4699d6043f2a1d73c9931b84cc1069fdb58d737b7d7bf516e` |
| `06-platform-entities.png` | `84f0c247346d123f5bd23ce3432be6184abd212027e7c40e1d95b9c679cebc0a` |
