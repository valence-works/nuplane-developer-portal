// Persist the construction recipe. Terrain, roads, artwork anchors and draft capacity are
// deterministic projections; no user, project, registry or container observations belong here.
export interface DistrictLayout { version: 1; quayBays: number }
export const MAX_QUAY_BAYS = 64 // Bounds storage-driven scene allocation to fewer than 7,000 tiles.
export const TILE_WIDTH = 64
export const TILE_HEIGHT = 32
export const LEVEL_HEIGHT = 14

export interface Point { x: number; y: number }
export type Direction = 'N' | 'E' | 'S' | 'W'
export type Material = 'water' | 'shore' | 'grass' | 'stone' | 'road' | 'quay'
export interface DistrictCell extends Point {
  elevation: number
  material: Material
  paving?: 'threshold' | 'court'
  roads: Direction[]
  coast: Direction[]
  stairs: Direction[]
}

export type FacilityKind = 'workshop' | 'supply' | 'yard' | 'berth'
export interface FacilityPlan extends Point {
  id: string
  kind: FacilityKind
  width: number
  depth: number
  rotation: Direction
  doorOffset: number
  planned: boolean
}
export interface DistrictFacility extends FacilityPlan {
  elevation: number
  door: Point
  access: Point
  anchor: Point
}
export interface DistrictProp extends Point {
  id: string
  kind: 'cottage' | 'olive' | 'cypress' | 'mooring' | 'flower' | 'rock' | 'cat' | 'fountain' | 'bench'
  access?: Point
  rotation?: Direction
  elevation: number
  anchor: Point
}
export interface DistrictScene {
  cells: DistrictCell[]
  facilities: DistrictFacility[]
  props: DistrictProp[]
  jetty: { landing: Point; boat: Point }
  portSocket: Point & { direction: 'E' }
  bounds: Point & { width: number; height: number }
}
const directions: readonly Direction[] = ['N', 'E', 'S', 'W']
const step: Record<Direction, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } }
export const cellKey = (x: number, y: number) => x + ',' + y

export function initialDistrict(): DistrictLayout {
  return { version: 1, quayBays: 1 }
}

export function restoreDistrict(raw: unknown): DistrictLayout {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch { return initialDistrict() }
  }
  if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== 1 ||
      !('quayBays' in raw) || typeof raw.quayBays !== 'number' || !Number.isFinite(raw.quayBays))
    return initialDistrict()
  return { version: 1, quayBays: Math.max(1, Math.min(MAX_QUAY_BAYS, Math.floor(raw.quayBays))) }
}

export function extendQuay(layout: DistrictLayout): DistrictLayout {
  return { version: 1, quayBays: Math.min(MAX_QUAY_BAYS, restoreDistrict(layout).quayBays + 1) }
}

// Integer grid coordinates are tile corners. Add 0.5 on both axes to project a center.
// +x travels down/right, +y down/left. Elevation changes screen Y only.
export function projectGrid(x: number, y: number, elevation = 0): Point {
  return { x: (x - y) * TILE_WIDTH / 2, y: (x + y) * TILE_HEIGHT / 2 - elevation * LEVEL_HEIGHT }
}

export function unprojectWorld(x: number, y: number, elevation = 0): Point {
  const diagonal = (y + elevation * LEVEL_HEIGHT) / TILE_HEIGHT
  return { x: diagonal + x / TILE_WIDTH, y: diagonal - x / TILE_WIDTH }
}

export function tileCorners({ x, y, elevation }: Pick<DistrictCell, 'x' | 'y' | 'elevation'>): Point[] {
  return [projectGrid(x, y, elevation), projectGrid(x + 1, y, elevation),
    projectGrid(x + 1, y + 1, elevation), projectGrid(x, y + 1, elevation)]
}

// The shore widens below the high lane, with a western cove and an eastern bank.
// Row -3 is an open channel between this island and the offshore skerry.
const firstIslandRow = -2
const island: readonly (readonly [number, number])[] = [
  [5, 10], [3, 12], [2, 13], [0, 14], [-1, 14], [-2, 15], [-2, 15],
  [-2, 14], [-1, 15], [-2, 15], [-1, 14], [0, 14], [1, 11], [1, 10],
  [2, 10], [3, 8], [5, 7],
]

interface CottageLot extends Point { id: string; front: Direction }
const cottageLots: readonly CottageLot[] = [
  { id: 'west-cottage', x: 2, y: 2, front: 'S' }, { id: 'west-loft', x: 5, y: 0, front: 'S' },
  { id: 'west-porch', x: 6, y: 2, front: 'S' }, { id: 'east-cottage', x: 9, y: 1, front: 'S' },
  { id: 'east-loft', x: 12, y: 2, front: 'W' }, { id: 'east-porch', x: 12, y: 4, front: 'W' },
]
const thresholds = new Set(cottageLots.map(lot => cellKey(lot.x, lot.y)))
const gardenBeds = new Set([[6, 5], [4, 10], [5, 4], [7, 6], [3, 9], [7, 11], [3, 11], [6, 11]].map(([x, y]) => cellKey(x, y)))
const waterfront = { x: 12, y: 10, width: 4, depth: 3 } as const
const workshop: FacilityPlan = { id: 'workshop', kind: 'workshop', x: 1, y: 4, width: 4, depth: 3, rotation: 'S', doorOffset: 2, planned: false }
const secondWorkshop: FacilityPlan = { id: 'secondWorkshop', kind: 'workshop', x: 8, y: 11, width: 3, depth: 2, rotation: 'N', doorOffset: 1, planned: false }
const supply: FacilityPlan = { id: 'supply', kind: 'supply', x: 9, y: 4, width: 2, depth: 2, rotation: 'N', doorOffset: 1, planned: false }
const yard: FacilityPlan = { id: 'yard', kind: 'yard', x: 10, y: 7, width: 4, depth: 3, rotation: 'S', doorOffset: 2, planned: false }

function inside(x: number, y: number, box: Point & { width: number; depth: number }) {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.depth
}

function onIsland(x: number, y: number) {
  const span = island[y - firstIslandRow]
  return Boolean(span && x >= span[0] && x <= span[1])
}

function coastCell(x: number, y: number) {
  return directions.some(d => !onIsland(x + step[d].x, y + step[d].y))
}

function streetPlan(x: number, y: number) {
  const highStreet = y === 3 && x >= 2 && x <= 11
  const cottageApproaches = x === 5 && y >= 1 && y <= 3 || x === 11 && y >= 2 && y <= 4 || x === 9 && y === 2
  const workshopLane = y === 7 && x >= 2 && x <= 8
  const hillStairs = x === 8 && y >= 3 && y <= 10
  const promenade = y === 10 && x >= 5 && x < waterfront.x
  const dockLane = x === 7 && y >= 10 && y <= 14
  return dockLane || highStreet || cottageApproaches || workshopLane || hillStairs || promenade
}

type OptionalSites = { secondWorkshop?: boolean; supply?: boolean; hostedBerth?: boolean }
function terrain(x: number, y: number, endX: number, sites: OptionalSites): Pick<DistrictCell, 'material' | 'elevation' | 'paving'> {
  if (x >= waterfront.x && x < endX && y >= waterfront.y && y < waterfront.y + waterfront.depth)
    return { material: 'quay', elevation: 1 }
  if ((y === -6 || y === -4) && x >= 11 && x <= 12 || y === -5 && x >= 10 && x <= 13)
    return { material: x === 11 && y === -5 ? 'grass' : 'shore', elevation: 1 }
  if (!onIsland(x, y)) return { material: 'water', elevation: 0 }

  const key = cellKey(x, y)
  const upperCourt = x >= 5 && x <= 7 && y >= 4 && y <= 6
  const lowerCourt = x >= 3 && x <= 7 && y >= 9 && y <= 11
  const upperLane = y <= 5 || x <= 6 && y <= 7
  const middleBank = (y <= 7 && !inside(x, y, yard)) || (x <= 5 && y === 8)
  const terrace = upperCourt || upperLane ? 3 : middleBank ? 2 : 1
  const coast = coastCell(x, y)
  const bank = !coast && directions.some(d => coastCell(x + step[d].x, y + step[d].y))
  const elevation = Math.min(terrace, coast ? 1 : bank ? 2 : 3)
  if (streetPlan(x, y)) return { material: 'road', elevation }
  if (thresholds.has(key)) return { material: 'stone', elevation, paving: 'threshold' }
  if ((upperCourt || lowerCourt) && !gardenBeds.has(key)) return { material: 'stone', elevation, paving: 'court' }
  if (inside(x, y, workshop) || inside(x, y, yard) || (sites.supply && inside(x, y, supply)) || (sites.secondWorkshop && inside(x, y, secondWorkshop))) return { material: 'stone', elevation }
  return { material: coast ? 'shore' : 'grass', elevation }
}

function isStreet(cell: DistrictCell) {
  return cell.material === 'road' || cell.material === 'quay' && cell.y === waterfront.y
}

function entrances(plan: FacilityPlan) {
  const delta = step[plan.rotation]
  let x = plan.x, y = plan.y
  if (delta.x === 0) {
    x += plan.doorOffset
    if (delta.y > 0) y += plan.depth - 1
  } else {
    y += plan.doorOffset
    if (delta.x > 0) x += plan.width - 1
  }
  return { door: { x, y }, access: { x: x + delta.x, y: y + delta.y } }
}

function placementProblem(grid: Map<string, DistrictCell>, placed: readonly DistrictFacility[], plan: FacilityPlan) {
  if (![plan.x, plan.y, plan.width, plan.depth, plan.doorOffset].every(Number.isSafeInteger) ||
      !directions.includes(plan.rotation) || plan.width < 1 || plan.depth < 1 || plan.width * plan.depth > grid.size ||
      plan.doorOffset < 0 || plan.doorOffset >= (step[plan.rotation].x === 0 ? plan.width : plan.depth))
    return 'Invalid footprint or door.'
  if (placed.some(other => other.id === plan.id || plan.x < other.x + other.width && plan.x + plan.width > other.x &&
      plan.y < other.y + other.depth && plan.y + plan.depth > other.y))
    return 'The facility identity or footprint is already occupied.'
  const elevation = grid.get(cellKey(plan.x, plan.y))?.elevation
  let facesWater = false
  for (let y = plan.y; y < plan.y + plan.depth; y++) {
    for (let x = plan.x; x < plan.x + plan.width; x++) {
      const tile = grid.get(cellKey(x, y))
      if (!tile || tile.material === 'water') return 'The footprint extends outside supported ground.'
      if (tile.elevation !== elevation) return 'The footprint crosses a slope.'
      if (isStreet(tile)) return 'The footprint blocks the street.'
      if (tile.paving) return 'The footprint covers a public court or cottage threshold.'
      if (plan.kind === 'berth' && tile.material !== 'quay') return 'A Berth needs a quay deck.'
      if (tile.coast.length) facesWater = true
    }
  }
  const { access } = entrances(plan)
  const street = grid.get(cellKey(access.x, access.y))
  if (!street || !isStreet(street) || street.elevation !== elevation) return 'The door must face a level street.'
  if (plan.kind === 'berth' && !facesWater) return 'A Berth must touch the waterfront.'
  return undefined
}

export function validatePlacement(scene: Pick<DistrictScene, 'cells' | 'facilities'>, plan: FacilityPlan): string | undefined {
  return placementProblem(new Map(scene.cells.map(cell => [cellKey(cell.x, cell.y), cell])), scene.facilities, plan)
}

export function buildDistrict(layout: DistrictLayout = initialDistrict(), sites: OptionalSites = {}): DistrictScene {
  const bays = restoreDistrict(layout).quayBays + (sites.hostedBerth ? 1 : 0)
  const endX = waterfront.x + bays * waterfront.width
  const grid = new Map<string, DistrictCell>()
  for (let y = -7; y <= 16; y++) {
    for (let x = -3; x <= endX + 2; x++)
      grid.set(cellKey(x, y), { x, y, ...terrain(x, y, endX, sites), roads: [], coast: [], stairs: [] })
  }
  for (const cell of grid.values()) {
    if (cell.material === 'water') continue
    for (const dir of directions) {
      const neighbor = grid.get(cellKey(cell.x + step[dir].x, cell.y + step[dir].y))
      if (neighbor?.material === 'water') cell.coast.push(dir)
      if (!neighbor || !isStreet(cell) || !isStreet(neighbor) || Math.abs(cell.elevation - neighbor.elevation) > 1) continue
      cell.roads.push(dir)
      if (cell.elevation !== neighbor.elevation) cell.stairs.push(dir)
    }
  }
  const facilities: DistrictFacility[] = []
  function place(plan: FacilityPlan) {
    const problem = placementProblem(grid, facilities, plan)
    if (problem) throw Error(plan.id + ': ' + problem)
    const elevation = grid.get(cellKey(plan.x, plan.y))!.elevation
    facilities.push({ ...plan, ...entrances(plan), elevation, anchor: projectGrid(plan.x + plan.width, plan.y + plan.depth, elevation) })
  }
  const props: DistrictProp[] = []
  function prop(id: string, kind: DistrictProp['kind'], x: number, y: number, rotation?: Direction) {
    const tile = grid.get(cellKey(Math.floor(x), Math.floor(y)))!
    if (tile.material === 'water' || isStreet(tile) || facilities.some(f => inside(x, y, f)))
      throw Error(id + ' must clear the water, street and facility footprints.')
    const entry = rotation && { x: tile.x + step[rotation].x, y: tile.y + step[rotation].y }
    if (entry) {
      const approach = grid.get(cellKey(entry.x, entry.y))
      if (tile.paving !== 'threshold' || !approach || !isStreet(approach) || tile.elevation !== approach.elevation)
        throw Error(id + ' must open onto a level street from its own threshold.')
    }
    props.push({ id, kind, x, y, elevation: tile.elevation, anchor: projectGrid(x, y, tile.elevation),
      ...(entry && { rotation, access: entry }) })
  }
  place(workshop)
  place(yard)
  if (sites.secondWorkshop) place(secondWorkshop)
  if (sites.supply) place(supply)
  for (const lot of cottageLots) prop(lot.id, 'cottage', lot.x + 0.58, lot.y + 0.62, lot.front)
  prop('upper-olive', 'olive', 6.5, 5.5)
  prop('market-olive', 'olive', 4.5, 10.5)
  prop('lane-olive', 'olive', 1.5, 7.5)
  prop('east-olive', 'olive', 13.55, 5.45)
  prop('harbor-cypress-a', 'cypress', .55, 6.5)
  prop('harbor-cypress-b', 'cypress', .68, 5.85)
  prop('upper-cypress', 'cypress', 10.6, .25)
  prop('east-grove-a', 'olive', 13.45, 2.45)
  prop('east-grove-b', 'cypress', 14.15, 3.65)
  prop('south-grove', 'olive', 6.35, 13.3)
  prop('lower-olive', 'olive', 2.4, 9.5)
  prop('east-porch-flowers', 'flower', 11.6, 5.4)
  prop('east-lane-flowers', 'flower', 8.55, 1.65)
  prop('western-flowers', 'flower', 4.8, 2.75)
  prop('cove-brush', 'flower', 3.1, 12.35)
  prop('west-olive', 'olive', 0.1, 4.25)
  prop('headland-olive', 'olive', 7.65, -0.5)
  prop('coastal-cypress', 'cypress', 2.4, 10.8)
  prop('eastern-cypress', 'cypress', 14.15, 6.7)
  prop('street-cat', 'cat', 5.4, 6.55)
  prop('market-fountain', 'fountain', 6.4, 9.5)
  prop('court-bench', 'bench', 7.25, 9.5)
  prop('south-bougainvillea', 'flower', 6.65, 12.35)
  prop('quay-bougainvillea', 'flower', 9.45, 7.45)
  prop('entrance-flowers', 'flower', 1.65, 3.65)
  prop('hill-cypress', 'cypress', 6.7, 1.3)
  prop('court-cypress', 'cypress', 7.3, 2.45)
  prop('yard-cypress', 'cypress', 9.35, 9.35)
  prop('skerry-tree', 'cypress', 11.6, -4.5)
  prop('upper-flowers', 'flower', 5.55, 4.25)
  prop('market-flowers', 'flower', 3.65, 11.4)
  prop('east-flowers', 'flower', 12.35, 5.55)
  prop('cove-rock', 'rock', -1.65, 7.6)
  prop('southern-rock', 'rock', 6.45, 14.45)
  prop('skerry-rock', 'rock', 13.4, -4.4)
  for (let i = 0; i < bays; i++) {
    const x = waterfront.x + i * waterfront.width
    const hosted = sites.hostedBerth && i === 1
    const layoutIndex = sites.hostedBerth && i > 1 ? i - 1 : i
    place({ id: hosted ? 'hosted-berth' : 'berth-' + layoutIndex, kind: 'berth', x, y: waterfront.y + 1, width: 3, depth: 2,
      rotation: 'N', doorOffset: 1, planned: i > 0 && !hosted })
    prop('bollard-' + i, 'mooring', x + 3.55, waterfront.y + 2.85)
  }

  // Include all tile diamonds plus roof clearance around the projected bottom anchors.
  const cells = [...grid.values()]
  const left = projectGrid(-3, 17).x - 16
  const right = projectGrid(endX + 3, -7).x + 16
  const top = Math.min(projectGrid(-3, -7).y, ...facilities.map(f => f.anchor.y - (f.width + f.depth) * TILE_WIDTH * 0.6)) - 16
  const bottom = projectGrid(endX + 3, 17).y + 16
  return { cells, facilities, props, jetty: { landing: { x: 7.5, y: 15 }, boat: { x: 8.55, y: 16.7 } }, portSocket: { x: endX, y: waterfront.y, direction: 'E' },
    bounds: { x: left, y: top, width: right - left, height: bottom - top } }
}
