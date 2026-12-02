import quay from './art/quay-terraces.webp'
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
  quay: { src: quay, width: 1774, height: 887, layer: 'terrain', anchor: [0, 0] },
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

// Position terrain modules by their upper-left corner on the full panorama. The alpha matte
// includes coping, cat, tires and ladders. The local polygon describes the walkable deck.
const servicePier = {
  id: 'service-pier', district: 'service-pier', src: servicePierImage,
  width: 1060, height: 316, x: 714 / 1774 * 100, y: 545 / 887 * 100,
  w: 1060 / 1774 * 100, h: 316 / 887 * 100,
  anchor: [50, 66],
  polygon: [[2.1, 37.3], [87.8, 7.3], [100, 32], [100, 43.1], [6.8, 79.5],
    [1.9, 71.8], [5.1, 66.5], [0.9, 51.3], [1, 46.5], [2, 43]],
} as const

export const terrainModules = [servicePier] as const

// This pad belongs to the pier. The world values below are derived from these local values
// for overview sorting and camera targeting; moving the terrain moves its attached Berth.
const berthOnPier = { x: 52.8, y: 61.63, width: 41.34 } as const

const pierGround = servicePier.polygon.map(([x, y]) =>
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
  { id: 'archive', district: 'utilities', title: 'Archive', type: 'Database service', x: 59, y: 28, width: 11.3, tiles: [2, 2] },
  { id: 'runner', district: 'utilities', title: 'Runner house', type: 'Compute capacity', x: 74.4, y: 32.5, width: 12, tiles: [2, 2] },
  { id: 'secondWorkshop', district: 'workshop-lane', title: 'Sage workshop', type: 'Project', x: 34.1, y: 35, width: 15.6, tiles: [3, 3] },
  { id: 'supply', district: 'utilities', title: 'Supply depot', type: 'NuGet feed', x: 47.8, y: 41.3, width: 12.2, tiles: [2, 2] },
  { id: 'workshop', district: 'workshop-lane', title: 'Workshop', type: 'Project', x: 15.2, y: 44.6, width: 19.2, tiles: [3, 3] },
  { id: 'yard', district: 'cargo-waterfront', title: 'Cargo Yard', type: 'Container registry', x: 67.7, y: 56.9, width: 33.3, tiles: [4, 3] },
  { id: 'dock', district: 'cargo-waterfront', title: 'Loading Dock', type: 'Package intake', x: 11.2, y: 83.5, width: 19.2, tiles: [3, 2] },
  { id: 'berth', district: 'service-pier', title: 'Service Berth', type: 'Container runtime', x: servicePier.x + berthOnPier.x / 100 * servicePier.w,
    y: servicePier.y + berthOnPier.y / 100 * servicePier.h, width: berthOnPier.width / 100 * servicePier.w,
    terrainModule: servicePier.id, local: berthOnPier, tiles: [3, 2] },
] as const

export type SiteId = typeof sites[number]['id']
