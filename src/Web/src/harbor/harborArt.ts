import sky from './art/sky.webp'
import sea from './art/open-water.webp'
import upland from './art/upland-homes.webp'
import headland from './art/workshop-headland.webp'
import utilityTerrace from './art/utility-terrace.webp'
import garden from './art/garden-lane.webp'
import apron from './art/cargo-apron.webp'
import quay from './art/loading-quay.webp'
import lighthouse from './art/lighthouse-island.webp'
import boats from './art/harbor-boats.webp'
import workshopTerracotta from './art/workshop-terracotta.webp'
import workshopSage from './art/workshop-sage.webp'
import loadingDock from './art/loading-dock.webp'
import cargoYard from './art/cargo-yard.webp'
import berthStation from './art/berth-station.webp'
import servicePierImage from './art/service-pier.webp'
import berthContainer from './art/berth-container.webp'
import supplyDepot from './art/supply-depot.webp'
import archive from './art/archive.webp'
import runner from './art/runner.webp'

// Ground anchors are normalized to each export. A 2:1 tile measures 64 × 32 scene units.
export const artwork = {
  quay: { src: quay, width: 667, height: 381, layer: 'terrain', anchor: [0.35, 0.79] },
  workshop: { src: workshopTerracotta, width: 430, height: 442, layer: 'structure', anchor: [0.5, 1] },
  secondWorkshop: { src: workshopSage, width: 375, height: 385, layer: 'structure', anchor: [0.5, 1] },
  dock: { src: loadingDock, width: 375, height: 365, layer: 'structure', anchor: [0.5, 1] },
  yard: { src: cargoYard, width: 420, height: 409, layer: 'structure', anchor: [0.5, 1] },
  berth: { src: berthStation, width: 600, height: 397, layer: 'structure', anchor: [0.5, 1] },
  container: { src: berthContainer, width: 380, height: 270, layer: 'portable', anchor: [0.5, 1] },
  supply: { src: supplyDepot, width: 230, height: 233, layer: 'structure', anchor: [0.5, 1] },
  archive: { src: archive, width: 230, height: 223, layer: 'structure', anchor: [0.5, 1] },
  runner: { src: runner, width: 230, height: 237, layer: 'structure', anchor: [0.5, 1] },
} as const

export const worldSize = { width: 1774, height: 887 } as const

type Point = readonly [number, number]
type TerrainDistrict = 'workshop-lane' | 'utilities' | 'cargo-waterfront' | 'service-pier'

export type TerrainModule = {
  id: string; src: string; order: number; width: number; height: number
  x: number; y: number; w: number; h: number
  anchor: Point; district?: TerrainDistrict; polygon?: readonly Point[]
}

function terrain(id: string, src: string, order: number,
  bounds: readonly [number, number, number, number], anchor: Point,
  district?: TerrainDistrict, polygon?: readonly Point[]): TerrainModule {
  const [left, top, width, height] = bounds
  return { id, src, order, width, height, anchor, district, polygon,
    x: left / worldSize.width * 100, y: top / worldSize.height * 100,
    w: width / worldSize.width * 100, h: height / worldSize.height * 100 }
}

// Module bounds are source pixels, then converted once to world percentages. Polygon points
// and ground anchors are percentages local to that module. Water and sky are separate planes.
const workshopLand = terrain('workshop-headland', headland, 4, [0, 210, 704, 264], [40, 76], 'workshop-lane',
  [[8,55],[26,42],[41,36],[60,37],[68,27],[92,22],[96,36],[86,42],[72,50],[65,69],[44,76],[19,78]])
const utilityLand = terrain('utility-terrace', utilityTerrace, 5, [664, 140, 1021, 315], [46, 65], 'utilities',
  [[4,46],[22,40],[43,35],[54,41],[72,47],[79,51],[83,59],[83,75],[74,71],[61,64],[53,67],[37,76],[17,76],[5,68]])
const inventoryLand = terrain('cargo-apron', apron, 7, [811, 297, 738, 274], [54, 68], 'cargo-waterfront',
  [[7,45],[55,25],[74,32],[94,51],[96,55],[27,82],[12,64],[6,55]])
const loadingLand = terrain('loading-quay', quay, 8, [0, 506, 667, 381], [36, 78], 'cargo-waterfront',
  [[2,42],[19,40],[35,33],[61,25],[77,27],[86,35],[91,41],[89,48],[63,59],[54,66],[29,74],[22,79],[2,87]])
const pierDeck = [[2.1,37.3],[87.8,7.3],[100,32],[100,43.1],[6.8,79.5],[1.9,71.8],[5.1,66.5],[0.9,51.3],[1,46.5],[2,43]] as const
const servicePier = terrain('service-pier', servicePierImage, 10, [714, 545, 1060, 316], [50,66], 'service-pier', pierDeck)

export const terrainModules: readonly TerrainModule[] = [
  terrain('sky', sky, 0, [0,0,1774,104], [50,100]),
  terrain('open-water', sea, 1, [0,102,1774,785], [50,100]),
  terrain('upland-homes', upland, 2, [0,0,1532,284], [36,88]),
  terrain('lighthouse-island', lighthouse, 3, [1392,13,382,170], [60,89]),
  workshopLand, utilityLand,
  terrain('garden-lane', garden, 6, [0,300,993,434], [68,57]),
  inventoryLand, loadingLand,
  terrain('harbor-boats', boats, 9, [1610,209,164,273], [72,87]),
  servicePier,
]

function onTerrain(module: TerrainModule, x: number, y: number, width: number) {
  return { x, y, width, terrainModule: module.id, local: {
    x: (x - module.x) / module.w * 100, y: (y - module.y) / module.h * 100, width: width / module.w * 100,
  } }
}

const pierGround = pierDeck.map(([x, y]) =>
  [servicePier.x + x / 100 * servicePier.w, servicePier.y + y / 100 * servicePier.h] as const)

// Camera bounds include the height of buildings. Ground polygons follow paving and shore
// independently of those bounds, so clicks on water leave district selection to the navigator.
export const districts = [
  { id: 'workshop-lane', title: 'Workshop lane', x: 24, y: 29, bounds: { x: 2, y: 3, width: 44, height: 49 },
    polygon: [[2, 27], [8, 17], [23, 14], [41.5, 15], [43.5, 26], [39.2, 33.4],
      [36.2, 36.5], [26, 37.2], [25.5, 43], [14, 47.5], [2, 44]] },
  { id: 'utilities', title: 'Utility terrace', x: 61, y: 25, bounds: { x: 40, y: 3, width: 45, height: 42 },
    polygon: [[41.5, 22], [55, 13], [71, 13], [82, 21], [84, 34.8], [74, 39], [65, 39.8],
      [58, 41], [40.6, 42], [38, 37.2], [40.2, 32.5], [43.5, 26]] },
  { id: 'cargo-waterfront', title: 'Cargo waterfront', x: 55, y: 53, bounds: { x: 0, y: 16, width: 88, height: 72 },
    polygon: [[0, 68], [7, 60], [16, 59], [19, 57], [25, 55.8], [32, 57], [40, 52],
      [45, 46], [51, 43], [68, 40.2], [85.3, 46], [86.4, 50.3], [77, 54], [54.5, 60.8],
      [47, 65], [41, 73.2], [37, 76], [37, 78.9], [24.5, 84.5], [12.5, 90], [1, 96]] },
  { id: 'service-pier', title: 'Service pier', x: 71, y: 72, bounds: { x: 39, y: 43, width: 61, height: 54 },
    polygon: pierGround },
] as const

export type DistrictId = typeof districts[number]['id']

// Ground contacts follow the upper workshop lane, lower marked cargo apron and near service pier.
// Proposed tile footprints describe visual clearance only.
export const sites = [
  { id: 'archive', district: 'utilities', title: 'Archive', type: 'Database service', ...onTerrain(utilityLand, 59, 28, 11.3), tiles: [2, 2] },
  { id: 'runner', district: 'utilities', title: 'Runner house', type: 'Compute capacity', ...onTerrain(utilityLand, 74.4, 32.5, 12), tiles: [2, 2] },
  { id: 'secondWorkshop', district: 'workshop-lane', title: 'Sage workshop', type: 'Project', ...onTerrain(workshopLand, 34.1, 35, 15.6), tiles: [3, 3] },
  { id: 'supply', district: 'utilities', title: 'Supply depot', type: 'NuGet feed', ...onTerrain(utilityLand, 47.8, 41.3, 12.2), tiles: [2, 2] },
  { id: 'workshop', district: 'workshop-lane', title: 'Workshop', type: 'Project', ...onTerrain(workshopLand, 15.2, 44.6, 19.2), tiles: [3, 3] },
  { id: 'yard', district: 'cargo-waterfront', title: 'Cargo Yard', type: 'Container registry', ...onTerrain(inventoryLand, 67.7, 56.9, 33.3), tiles: [4, 3] },
  { id: 'dock', district: 'cargo-waterfront', title: 'Loading Dock', type: 'Package intake', ...onTerrain(loadingLand, 11.2, 83.5, 19.2), tiles: [3, 2] },
  { id: 'berth', district: 'service-pier', title: 'Service Berth', type: 'Container runtime', ...onTerrain(servicePier, 71.8, 83.4, 24.7), tiles: [3, 2] },
] as const

export type SiteId = typeof sites[number]['id']
