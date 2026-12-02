# Reusable district materials and scenery

The district renderer projects a 2:1 ground plane. The four material fields repeat in surface space, so paths, coast faces, retaining walls and planted ground can change shape without changing the source art. Faces receive their lighting in the renderer. The ambient sprites are billboards with a fixed upper-left sun.

| File | Export | Registration |
|---|---:|---|
| paving.webp | 256 × 256 | Repeat in both ground axes. Light buff-gray pavers with narrow warm joints. |
| quay-stone.webp | 256 × 128 | Repeat across a wall face with mortar courses horizontal. Apply the wall’s shade after projection. |
| grass.webp | 192 × 192 | Repeat across planted ground. Olive/sage field with soft earth variation. |
| water.webp | 256 × 128 | Repeat in both axes beneath edge shading and near-shore ripples. |
| olive-planter.webp | 256 × 260 | Ground center (0.48, 0.86). Front planter corner (0.46, 0.96). Approximately one planting tile. |
| cypress.webp | 86 × 266 | Ground center (0.49, 0.95). Front stones (0.46, 0.98). A narrow verge or pocket garden. |
| harbor-house.webp | 230 × 276 | Ground center (0.54, 0.85). Front stoop (0.35, 0.96). Allow a two-by-two tile plot. |

Sprite coordinates run from 0 to 1 from the top left of each full export. Use ground center to attach a sprite to a world coordinate, then depth-sort on that coordinate. The ambient house and planting carry no resource identity or operational state.

Built-in ImageGen produced original material and ambient prop sheets using the study’s generated Mediterranean terrain for color, finish and light. The inputs were a flat, evenly lit paving/masonry/grass material brief and a separate transparent olive/cypress/apricot-house brief. The water derives from the study’s independently generated open sea. No third-party artwork or game material was used.

The three ground/wall samples were filtered for restrained saturation, reflected at their margins and tiled into repeatable swatches. The water uses an overlap blend across opposite edges to preserve the direction of the ripples. The three sprites retain alpha and were checked over green, sandstone and slate backgrounds. The compact kit totals 147,466 bytes.
