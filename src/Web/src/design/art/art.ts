import worldWorkshop from './world/workshop.webp'
import worldSecondWorkshop from './world/secondWorkshop.webp'
import worldSupply from './world/supply.webp'
import worldArchive from './world/archive.webp'
import worldRunner from './world/runner.webp'
import worldYard from './world/yard.webp'
import worldBerth from './world/berth.webp'
import worldContainer from './world/container.webp'
import worldParcel from './world/parcel.webp'
import worldCat from './world/cat.webp'
import worldOlive from './world/olive.webp'
import worldCypress from './world/cypress.webp'
import worldFlowers from './world/flowers.webp'
import worldLantern from './world/lantern.webp'
import worldBollard from './world/bollard.webp'
import worldBench from './world/bench.webp'
import worldFountain from './world/fountain.webp'
import worldBoat from './world/boat.webp'
import worldWall from './world/wall.webp'
import worldStairs from './world/stairs.webp'
import worldPier from './world/pier.webp'
import worldBridge from './world/bridge.webp'
import worldHouse from './world/house.webp'
import worldBeaconAmber from './world/beaconAmber.webp'
import iconPackage from './entity/package.webp'
import iconBaseImage from './entity/baseImage.webp'
import iconFeed from './entity/feed.webp'
import iconRegistry from './entity/registry.webp'
import iconProject from './entity/project.webp'
import iconManifest from './entity/manifest.webp'
import iconBuild from './entity/build.webp'
import iconVerification from './entity/verification.webp'
import iconCandidate from './entity/candidate.webp'
import iconPublished from './entity/published.webp'
import iconRelease from './entity/release.webp'
import iconDeployment from './entity/deployment.webp'
import iconRevision from './entity/revision.webp'
import iconRuntime from './entity/runtime.webp'
import iconEndpoint from './entity/endpoint.webp'
import iconOperation from './entity/operation.webp'
import iconUser from './entity/user.webp'
import iconTeam from './entity/team.webp'
import iconOrganization from './entity/organization.webp'
import iconWorkspace from './entity/workspace.webp'
import iconEnvironment from './entity/environment.webp'
import iconTarget from './entity/target.webp'
import iconRunner from './entity/runner.webp'
import iconDatabase from './entity/database.webp'
import iconStorage from './entity/storage.webp'
import iconConnection from './entity/connection.webp'
import iconStack from './entity/stack.webp'
import iconBlueprint from './entity/blueprint.webp'
import textureGrass from './material/grass.webp'
import texturePaving from './material/paving.webp'
import textureWater from './material/water.webp'
import textureQuayStone from './material/quayStone.webp'

export type ArtPoint = readonly [x: number, y: number]
export type ArtBounds = readonly [x: number, y: number, width: number, height: number]
type SourceSheet = '01-terrain' | '02-construction' | '03-facilities' | '04-environmental-props' | '05-delivery-entities' | '06-platform-entities'
type WorldRole = 'facility' | 'cargo' | 'ambient' | 'construction' | 'overlay'

function source(sheet: SourceSheet, bounds: ArtBounds) {
  return { sheet, bounds }
}

// Ground anchors and attachment points are normalized within the trimmed sprite.
// Footprints are authored grid allocations in logical cells, independent of raster size.
function prefab(
  src: string, sheet: SourceSheet, bounds: ArtBounds, anchor: ArtPoint, footprint: ArtPoint,
  role: WorldRole, connections: Readonly<Record<string, ArtPoint>> = {},
) {
  return {
    src, width: bounds[2], height: bounds[3], anchor, footprint, role, source: source(sheet, bounds),
    elevation: 0, facing: 'authored' as const, depthAnchor: anchor, connections,
    // Depth is x + y in logical grid cells, measured from the registered ground center.
    depthRange: [-(footprint[0] + footprint[1]) / 2, (footprint[0] + footprint[1]) / 2] as const,
    referenceWidth: Math.round(32 * (footprint[0] + footprint[1])),
  }
}

function icon(src: string, sheet: SourceSheet, bounds: ArtBounds) {
  return { src, width: bounds[2], height: bounds[3], source: source(sheet, bounds),
    anchor: [0.5, 0.5] as const, footprint: [0, 0] as const, role: 'icon' as const }
}

function texture(src: string, width: number, height: number, sheet: SourceSheet, bounds: ArtBounds) {
  return { src, width, height, source: source(sheet, bounds),
    anchor: [0, 0] as const, footprint: [1, 1] as const, role: 'material' as const, repeat: true as const }
}

export const berthRig = {
  seat: [0.503, 0.654] as ArtPoint,
  containerWidth: 0.38,
  socket: [0.72, 0.423] as ArtPoint,
  containerPlug: [0.96, 0.67] as ArtPoint,
  beacon: [0.855, 0.272] as ArtPoint,
  beaconBounds: [399 / 490, 64 / 319, 43 / 490, 55 / 319] as ArtBounds,
} as const

export const worldArt = {
  workshop: prefab(worldWorkshop, '03-facilities', [19, 17, 454, 325], [0.49, 0.81], [4, 3], 'facility', { street: [0.54, 0.93] }),
  secondWorkshop: prefab(worldSecondWorkshop, '03-facilities', [507, 9, 502, 335], [0.5, 0.81], [4, 3], 'facility', { street: [0.59, 0.89] }),
  supply: prefab(worldSupply, '03-facilities', [1040, 6, 476, 339], [0.5, 0.81], [4, 3], 'facility', { street: [0.68, 0.83] }),
  archive: prefab(worldArchive, '03-facilities', [20, 339, 512, 345], [0.5, 0.83], [4, 3], 'facility', { street: [0.46, 0.89] }),
  runner: prefab(worldRunner, '03-facilities', [584, 349, 409, 356], [0.51, 0.83], [3, 3], 'facility', { street: [0.58, 0.88] }),
  yard: prefab(worldYard, '03-facilities', [1032, 382, 494, 309], [0.5, 0.77], [4, 3], 'facility', { street: [0.54, 0.91] }),
  berth: prefab(worldBerth, '03-facilities', [34, 700, 490, 319], [0.49, 0.73], [3, 3], 'facility', { street: [0.45, 0.95], seat: berthRig.seat, socket: berthRig.socket, beacon: berthRig.beacon }),
  container: prefab(worldContainer, '03-facilities', [671, 733, 310, 249], [0.49, 0.76], [2, 1], 'cargo', { plug: berthRig.containerPlug }),
  parcel: prefab(worldParcel, '03-facilities', [1173, 767, 226, 196], [0.5, 0.77], [1, 1], 'cargo'),
  cat: prefab(worldCat, '04-environmental-props', [160, 95, 176, 116], [0.5, 0.83], [0.4, 0.4], 'ambient'),
  olive: prefab(worldOlive, '04-environmental-props', [511, 10, 308, 215], [0.48, 0.93], [1, 1], 'ambient'),
  cypress: prefab(worldCypress, '04-environmental-props', [1056, 9, 97, 228], [0.51, 0.95], [0.6, 0.6], 'ambient'),
  flowers: prefab(worldFlowers, '04-environmental-props', [1392, 15, 305, 216], [0.5, 0.95], [1, 1], 'ambient'),
  lantern: prefab(worldLantern, '04-environmental-props', [123, 468, 204, 194], [0.16, 0.91], [0.3, 0.3], 'ambient', { mount: [0.16, 0.55] }),
  bollard: prefab(worldBollard, '04-environmental-props', [571, 484, 225, 171], [0.24, 0.8], [0.5, 0.5], 'ambient', { rope: [0.81, 0.85] }),
  bench: prefab(worldBench, '04-environmental-props', [953, 464, 286, 202], [0.48, 0.75], [1.3, 0.6], 'ambient'),
  fountain: prefab(worldFountain, '04-environmental-props', [1408, 455, 280, 217], [0.5, 0.74], [2, 2], 'ambient'),
  boat: prefab(worldBoat, '04-environmental-props', [940, 664, 311, 213], [0.51, 0.86], [2, 1], 'ambient', { mooring: [0.1, 0.72] }),
  wall: prefab(worldWall, '02-construction', [72, 439, 308, 230], [0.49, 0.66], [2, 0.45], 'construction', { near: [0.08, 0.91], far: [0.91, 0.48] }),
  stairs: prefab(worldStairs, '02-construction', [1397, 444, 314, 229], [0.49, 0.7], [2, 2], 'construction', { lower: [0.27, 0.85], upper: [0.68, 0.18] }),
  pier: prefab(worldPier, '02-construction', [51, 654, 360, 233], [0.49, 0.64], [3, 1], 'construction', { near: [0.18, 0.55], far: [0.81, 0.21] }),
  bridge: prefab(worldBridge, '02-construction', [1358, 659, 381, 221], [0.5, 0.81], [3, 1], 'construction', { near: [0.16, 0.79], far: [0.86, 0.35] }),
  house: prefab(worldHouse, '06-platform-entities', [245, 294, 95, 72], [0.52, 0.83], [1, 1], 'ambient', { door: [0.40, 0.81] }),
  beaconAmber: prefab(worldBeaconAmber, '03-facilities', [433, 764, 43, 55], [0.5, 0.53], [0, 0], 'overlay'),
} as const

export const entityArt = {
  package: icon(iconPackage, '05-delivery-entities', [132, 23, 215, 196]),
  baseImage: icon(iconBaseImage, '05-delivery-entities', [516, 7, 301, 217]),
  feed: icon(iconFeed, '05-delivery-entities', [948, 6, 309, 215]),
  registry: icon(iconRegistry, '05-delivery-entities', [1389, 1, 321, 232]),
  project: icon(iconProject, '05-delivery-entities', [83, 229, 313, 214]),
  manifest: icon(iconManifest, '05-delivery-entities', [538, 227, 266, 212]),
  build: icon(iconBuild, '05-delivery-entities', [960, 229, 292, 214]),
  verification: icon(iconVerification, '05-delivery-entities', [1411, 253, 280, 191]),
  candidate: icon(iconCandidate, '05-delivery-entities', [122, 453, 245, 198]),
  published: icon(iconPublished, '05-delivery-entities', [551, 454, 252, 197]),
  release: icon(iconRelease, '05-delivery-entities', [954, 452, 281, 226]),
  deployment: icon(iconDeployment, '05-delivery-entities', [1358, 442, 378, 219]),
  revision: icon(iconRevision, '05-delivery-entities', [97, 681, 266, 192]),
  runtime: icon(iconRuntime, '05-delivery-entities', [497, 668, 329, 214]),
  endpoint: icon(iconEndpoint, '05-delivery-entities', [950, 673, 325, 209]),
  operation: icon(iconOperation, '05-delivery-entities', [1418, 678, 252, 203]),
  user: icon(iconUser, '06-platform-entities', [173, 17, 141, 213]),
  team: icon(iconTeam, '06-platform-entities', [506, 8, 313, 222]),
  organization: icon(iconOrganization, '06-platform-entities', [953, 7, 316, 233]),
  workspace: icon(iconWorkspace, '06-platform-entities', [1363, 11, 380, 228]),
  environment: icon(iconEnvironment, '06-platform-entities', [35, 242, 390, 216]),
  target: icon(iconTarget, '06-platform-entities', [527, 254, 286, 203]),
  runner: icon(iconRunner, '06-platform-entities', [1000, 253, 220, 209]),
  database: icon(iconDatabase, '06-platform-entities', [1390, 265, 327, 200]),
  storage: icon(iconStorage, '06-platform-entities', [549, 470, 231, 199]),
  connection: icon(iconConnection, '06-platform-entities', [1393, 507, 321, 124]),
  stack: icon(iconStack, '06-platform-entities', [502, 684, 334, 189]),
  blueprint: icon(iconBlueprint, '06-platform-entities', [1392, 666, 315, 210]),
} as const

export const materials = {
  grass: texture(textureGrass, 128, 128, '01-terrain', [118, 35, 216, 111]),
  paving: texture(texturePaving, 128, 128, '01-terrain', [991, 31, 237, 120]),
  water: texture(textureWater, 160, 160, '01-terrain', [106, 253, 234, 118]),
  quayStone: texture(textureQuayStone, 128, 64, '02-construction', [227, 280, 110, 90]),
} as const

export type WorldArtKey = keyof typeof worldArt
export type EntityArtKey = keyof typeof entityArt
export type MaterialArtKey = keyof typeof materials
