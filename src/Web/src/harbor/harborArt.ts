import quay from './art/quay-terraces.webp'
import workshopTerracotta from './art/workshop-terracotta.webp'
import workshopSage from './art/workshop-sage.webp'
import loadingDock from './art/loading-dock.webp'
import cargoYard from './art/cargo-yard.webp'
import berthStation from './art/berth-station.webp'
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

// Bounds use percentages of the full 2:1 panorama, including the space above each footprint.
// A district is a camera/navigation destination. Resource identity stays on the project or runtime.
export const districts = [
  { id: 'workshop-lane', title: 'Workshop lane', x: 24, y: 29, bounds: { x: 2, y: 3, width: 44, height: 49 } },
  { id: 'utilities', title: 'Utility terrace', x: 61, y: 25, bounds: { x: 40, y: 3, width: 45, height: 42 } },
  { id: 'cargo-waterfront', title: 'Cargo waterfront', x: 55, y: 53, bounds: { x: 0, y: 16, width: 88, height: 72 } },
  { id: 'service-pier', title: 'Service pier', x: 71, y: 72, bounds: { x: 39, y: 43, width: 61, height: 54 } },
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
  { id: 'berth', district: 'service-pier', title: 'Service Berth', type: 'Container runtime', x: 71.8, y: 83.4, width: 24.7, tiles: [3, 2] },
] as const

export type SiteId = typeof sites[number]['id']
