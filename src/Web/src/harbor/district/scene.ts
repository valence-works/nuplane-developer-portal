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
  roads: Direction[]
  coast: Direction[]
  stairs: Direction[]
}

export type FacilityKind = 'workshop' | 'yard' | 'berth'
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
  kind: 'cottage' | 'olive' | 'cypress' | 'mooring'
  elevation: number
  anchor: Point
}
export interface DistrictScene {
  cells: DistrictCell[]
  facilities: DistrictFacility[]
  props: DistrictProp[]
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

// Left and right shores of the main island, one authored cross-section per row north to south.
const island: readonly (readonly [number, number])[] = [
  [6, 10], [4, 12], [2, 13], [1, 14], [1, 14], [0, 14], [0, 14],
  [0, 14], [1, 14], [1, 14], [2, 11], [3, 10], [4, 8],
]
const waterfront = { x: 12, y: 10, width: 4, depth: 3 } as const
const workshop: FacilityPlan = { id: 'workshop', kind: 'workshop', x: 1, y: 4, width: 4, depth: 3, rotation: 'S', doorOffset: 2, planned: false }
const yard: FacilityPlan = { id: 'yard', kind: 'yard', x: 10, y: 7, width: 4, depth: 3, rotation: 'S', doorOffset: 2, planned: false }

function inside(x: number, y: number, box: Point & { width: number; depth: number }) {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.depth
}

function onIsland(x: number, y: number) {
  const span = island[y]
  return Boolean(span && x >= span[0] && x <= span[1])
}

function terrain(x: number, y: number, endX: number): { material: Material; elevation: number } {
  if (x >= waterfront.x && x < endX && y >= waterfront.y && y < waterfront.y + waterfront.depth)
    return { material: 'quay', elevation: 1 }
  // An offshore skerry leaves a continuous band of open water behind the town.
  if ((y === -4 && x >= 11 && x <= 12) || (y === -3 && x >= 10 && x <= 13))
    return { material: x === 11 && y === -3 ? 'grass' : 'shore', elevation: 1 }
  if (!onIsland(x, y)) return { material: 'water', elevation: 0 }
  const upperLane = y <= 5 || x <= 6 && y <= 7
  const elevation = upperLane ? 3 : y <= 7 && !inside(x, y, yard) ? 2 : 1
  const road = (y === 3 && x >= 4 && x <= 11) || (y === 7 && x >= 2 && x <= 8) ||
    (x === 8 && y >= 3 && y <= 10) || (y === 10 && x >= 5 && x < waterfront.x)
  if (road) return { material: 'road', elevation }
  if (inside(x, y, workshop) || inside(x, y, yard)) return { material: 'stone', elevation }
  const coast = directions.some(d => !onIsland(x + step[d].x, y + step[d].y))
  return { material: elevation === 1 && coast ? 'shore' : 'grass', elevation }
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

export function buildDistrict(layout: DistrictLayout = initialDistrict()): DistrictScene {
  const bays = restoreDistrict(layout).quayBays
  const endX = waterfront.x + bays * waterfront.width
  const grid = new Map<string, DistrictCell>()
  for (let y = -7; y <= 16; y++) {
    for (let x = -3; x <= endX + 2; x++)
      grid.set(cellKey(x, y), { x, y, ...terrain(x, y, endX), roads: [], coast: [], stairs: [] })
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
  function prop(id: string, kind: DistrictProp['kind'], x: number, y: number) {
    const elevation = grid.get(cellKey(Math.floor(x), Math.floor(y)))!.elevation
    props.push({ id, kind, x, y, elevation, anchor: projectGrid(x, y, elevation) })
  }
  place(workshop)
  place(yard)
  prop('west-cottage', 'cottage', 3.8, 2.7)
  prop('west-loft', 'cottage', 5.7, 2.0)
  prop('east-cottage', 'cottage', 9.8, 2.3)
  prop('east-loft', 'cottage', 11.7, 2.6)
  prop('upper-olive', 'olive', 7.3, 4.6)
  prop('lane-olive', 'olive', 1.5, 7.5)
  prop('hill-cypress', 'cypress', 6.7, 1.3)
  prop('skerry-tree', 'cypress', 11.6, -2.5)
  for (let i = 0; i < bays; i++) {
    const x = waterfront.x + i * waterfront.width
    place({ id: 'berth-' + i, kind: 'berth', x, y: waterfront.y + 1, width: 3, depth: 2,
      rotation: 'N', doorOffset: 1, planned: i > 0 })
    prop('bollard-' + i, 'mooring', x + 3.55, waterfront.y + 2.85)
  }

  // Include all tile diamonds plus roof clearance around the projected bottom anchors.
  const cells = [...grid.values()]
  const left = projectGrid(-3, 17).x - 16
  const right = projectGrid(endX + 3, -7).x + 16
  const top = Math.min(projectGrid(-3, -7).y, ...facilities.map(f => f.anchor.y - (f.width + f.depth) * TILE_WIDTH * 0.6)) - 16
  const bottom = projectGrid(endX + 3, 17).y + 16
  return { cells, facilities, props, portSocket: { x: endX, y: waterfront.y, direction: 'E' },
    bounds: { x: left, y: top, width: right - left, height: bottom - top } }
}
