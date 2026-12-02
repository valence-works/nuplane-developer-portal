import quay from './art/quay.webp'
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
  quay: { src: quay, width: 1440, height: 960, layer: 'terrain', anchor: [0, 0] },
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

// Ground contacts and display widths are percentages of the review plate.
// Footprints indicate proposed tile occupancy for future layout, without reserving real resources.
export const sites = [
  { id: 'supply', title: 'Supply depot', type: 'NuGet feed', x: 13, y: 29, width: 12, tiles: [2, 2] },
  { id: 'archive', title: 'Archive', type: 'Database service', x: 39, y: 26, width: 13, tiles: [2, 2] },
  { id: 'runner', title: 'Runner house', type: 'Compute capacity', x: 57, y: 30, width: 12, tiles: [2, 2] },
  { id: 'secondWorkshop', title: 'Sage workshop', type: 'Project', x: 80, y: 49, width: 21, tiles: [3, 3] },
  { id: 'workshop', title: 'Workshop', type: 'Project', x: 31, y: 55, width: 24, tiles: [3, 3] },
  { id: 'yard', title: 'Cargo Yard', type: 'Container registry', x: 68, y: 66, width: 21, tiles: [4, 3] },
  { id: 'dock', title: 'Loading Dock', type: 'Package intake', x: 14, y: 76, width: 20, tiles: [3, 2] },
  { id: 'berth', title: 'Service Berth', type: 'Container runtime', x: 48, y: 84, width: 27, tiles: [3, 2] },
] as const

export type SiteId = typeof sites[number]['id']
