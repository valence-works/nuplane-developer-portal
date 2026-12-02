import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_QUAY_BAYS, buildDistrict, cellKey, extendQuay, initialDistrict, projectGrid, restoreDistrict,
  tileCorners, unprojectWorld, validatePlacement,
} from '../src/Web/src/harbor/district/scene.ts'

const delta = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }
const opposite = { N: 'S', E: 'W', S: 'N', W: 'E' }
const index = scene => new Map(scene.cells.map(tile => [cellKey(tile.x, tile.y), tile]))
const base = buildDistrict(initialDistrict())

test('diamond neighbors share corners and camera coordinates invert at each elevation', () => {
  for (const point of [[0, 0, 0], [1, -3, 1], [4.5, 6.5, 3], [40, 4, 1]]) {
    const [x, y, elevation] = point
    const world = projectGrid(x, y, elevation)
    assert.deepEqual(unprojectWorld(world.x, world.y, elevation), { x, y })
  }
  const [n, e, s, w] = tileCorners({ x: 2, y: 1, elevation: 3 })
  assert.equal(e.x - w.x, 64)
  assert.equal(s.y - n.y, 32)
  assert.equal(projectGrid(2, 1, 2).y - n.y, 14)
  const east = tileCorners({ x: 3, y: 1, elevation: 3 })
  assert.deepEqual([e, s], [east[0], east[3]])
})

test('coasts and quay coping follow water; every lane is connected and stairs follow real changes of level', () => {
  const tiles = index(base)
  assert.deepEqual(new Set(base.cells.map(cell => cell.material)), new Set(['water', 'shore', 'grass', 'stone', 'road', 'quay']))
  const street = base.cells.filter(cell => cell.roads.length)
  const queue = [street[0]], visited = new Set(queue)
  for (const cell of queue) {
    for (const dir of cell.roads) {
      const [dx, dy] = delta[dir]
      const neighbor = tiles.get(cellKey(cell.x + dx, cell.y + dy))
      assert.ok(neighbor.roads.includes(opposite[dir]))
      assert.equal(cell.stairs.includes(dir), neighbor.elevation !== cell.elevation)
      if (!visited.has(neighbor)) { visited.add(neighbor); queue.push(neighbor) }
    }
  }
  assert.equal(visited.size, street.length)
  assert.deepEqual(new Set(street.map(cell => cell.elevation)), new Set([1, 2, 3]))
  for (const cell of base.cells.filter(c => c.material !== 'water')) {
    for (const [dir, [dx, dy]] of Object.entries(delta))
      assert.equal(cell.coast.includes(dir), tiles.get(cellKey(cell.x + dx, cell.y + dy))?.material === 'water')
  }
  assert.ok(base.props.some(p => p.kind === 'mooring' && tiles.get(cellKey(Math.floor(p.x), Math.floor(p.y))).coast.length))
})

test('every footprint is level, each door faces the road, and decorative shelters leave the street clear', () => {
  const tiles = index(base)
  for (const facility of base.facilities) {
    const [dx, dy] = delta[facility.rotation]
    assert.deepEqual(facility.access, { x: facility.door.x + dx, y: facility.door.y + dy })
    assert.ok(tiles.get(cellKey(facility.access.x, facility.access.y)).roads.length)
    const remaining = base.facilities.filter(other => other.id !== facility.id)
    assert.equal(validatePlacement({ ...base, facilities: remaining }, facility), undefined)
    assert.deepEqual(facility.anchor, projectGrid(facility.x + facility.width, facility.y + facility.depth, facility.elevation))
  }
  for (const prop of base.props) {
    const cell = tiles.get(cellKey(Math.floor(prop.x), Math.floor(prop.y)))
    assert.equal(cell.roads.length, 0)
    assert.notEqual(cell.material, 'water')
    assert.ok(!base.facilities.some(f => prop.x >= f.x && prop.x < f.x + f.width && prop.y >= f.y && prop.y < f.y + f.depth))
  }
})

test('a narrow shore and intermediate bank step down to the sea on every natural frontage', () => {
  const tiles = index(base)
  const coastal = base.cells.filter(cell => cell.material !== 'quay' && cell.coast.length)
  assert.ok(coastal.length > 30)
  assert.ok(coastal.some(cell => cell.material === 'shore' && cell.coast.includes('S')))
  for (const cell of coastal) {
    assert.equal(cell.elevation, 1)
    for (const [dx, dy] of Object.values(delta)) {
      const next = tiles.get(cellKey(cell.x + dx, cell.y + dy))
      if (next) assert.ok(next.elevation <= 2)
    }
  }
  assert.ok(base.cells.filter(cell => cell.y === -3).every(cell => cell.material === 'water'))
})

test('upper cottages have individual paved thresholds and level street entries; both garden courts retain their planted centers', () => {
  const tiles = index(base)
  const cottages = base.props.filter(prop => prop.kind === 'cottage')
  assert.equal(cottages.length, 6)
  assert.equal(new Set(cottages.map(p => cellKey(Math.floor(p.x), Math.floor(p.y)))).size, cottages.length)
  for (const house of cottages) {
    const lot = tiles.get(cellKey(Math.floor(house.x), Math.floor(house.y)))
    const street = tiles.get(cellKey(house.access.x, house.access.y))
    const [dx, dy] = delta[house.rotation]
    assert.equal(lot.material, 'stone')
    assert.equal(lot.paving, 'threshold')
    assert.deepEqual(house.access, { x: lot.x + dx, y: lot.y + dy })
    assert.equal(street.material, 'road')
    assert.equal(street.elevation, lot.elevation)
  }
  const courts = base.cells.filter(cell => cell.paving === 'court')
  assert.deepEqual(new Set(courts.map(c => c.elevation)), new Set([1, 3]))
  for (const center of [base.props.find(p => p.id === 'upper-olive'), base.props.find(p => p.id === 'market-olive')]) {
    const x = Math.floor(center.x), y = Math.floor(center.y)
    assert.equal(tiles.get(cellKey(x, y)).material, 'grass')
    assert.ok(Object.values(delta).filter(([dx, dy]) => tiles.get(cellKey(x + dx, y + dy))?.paving === 'court').length >= 3)
  }
})

test('placement rejects unsupported ground, collisions, slopes and a door turned away from its street', () => {
  const workshop = base.facilities.find(f => f.kind === 'workshop')
  const empty = { ...base, facilities: [] }
  assert.match(validatePlacement(base, { ...workshop, id: 'overlapping' }), /occupied/)
  assert.match(validatePlacement(empty, { ...workshop, x: -3, y: -7 }), /supported ground/)
  assert.match(validatePlacement(empty, { ...workshop, x: 2, y: 8, width: 1, depth: 2, doorOffset: 0 }), /slope/)
  assert.match(validatePlacement(empty, { ...workshop, rotation: 'W' }), /door must face/)
  assert.match(validatePlacement(empty, { ...workshop, width: 0 }), /Invalid footprint/)
  assert.match(validatePlacement(empty, { ...workshop, kind: 'berth' }), /quay deck/)
})

test('three successive expansions use the previous port socket, extend the promenade and add only draft physical capacity', () => {
  let layout = initialDistrict()
  let previous = base
  const originalLand = base.cells.filter(c => !['water', 'quay'].includes(c.material))
  for (let i = 1; i <= 3; i++) {
    layout = extendQuay(layout)
    const scene = buildDistrict(layout)
    const cells = index(scene)
    assert.deepEqual(scene.facilities.slice(0, -1), previous.facilities)
    const added = scene.facilities.at(-1)
    assert.deepEqual([added.id, added.x, added.y, added.planned], ['berth-' + i, previous.portSocket.x, previous.portSocket.y + 1, true])
    assert.equal(added.kind, 'berth')
    const join = cells.get(cellKey(previous.portSocket.x, previous.portSocket.y))
    assert.ok(join.roads.includes('W') && join.roads.includes('E'))
    const last = cells.get(cellKey(join.x - 1, join.y))
    assert.equal(last.coast.includes('E'), false)
    assert.deepEqual(scene.portSocket, { x: previous.portSocket.x + 4, y: previous.portSocket.y, direction: 'E' })
    assert.equal(scene.facilities.filter(f => f.kind === 'berth' && !f.planned).length, 1)
    assert.equal(scene.facilities.filter(f => f.planned).length, i)
    assert.equal(scene.cells.filter(c => c.material === 'quay').length, 12 * (i + 1))
    for (const original of originalLand) assert.deepEqual(cells.get(cellKey(original.x, original.y)), original)
    assert.ok(scene.bounds.width > previous.bounds.width && scene.bounds.height > previous.bounds.height)
    previous = scene
  }
  const first = base.facilities.at(-1)
  assert.equal(first.planned, false)
  assert.equal('containerId' in first, false)
})

test('storage round-trip reproduces the full scene and strips unrelated metadata; undo restores its exact previous state', () => {
  const old = initialDistrict()
  const changed = extendQuay(old)
  assert.deepEqual(buildDistrict(restoreDistrict(JSON.stringify(changed))), buildDistrict(changed))
  assert.deepEqual(restoreDistrict({ ...changed, containerId: 'untrusted', projectId: 'untrusted' }), changed)
  assert.deepEqual(old, { version: 1, quayBays: 1 })
  assert.deepEqual(buildDistrict(old), base)
  for (const invalid of ['', '{', null, { version: 2, quayBays: 9 }, { version: 1, quayBays: Infinity }])
    assert.deepEqual(restoreDistrict(invalid), old)
  assert.equal(restoreDistrict({ version: 1, quayBays: 5.7 }).quayBays, 5)
  const max = restoreDistrict({ version: 1, quayBays: 1e100 })
  assert.equal(max.quayBays, MAX_QUAY_BAYS)
  assert.deepEqual(extendQuay(max), max)
  const full = buildDistrict(max)
  assert.equal(full.facilities.filter(f => f.kind === 'berth').length, MAX_QUAY_BAYS)
  assert.ok(full.cells.length < 7000)
})

test('linked supply and second workshop occupy level reserved sites; the sleeping cat and courtyard leave their approaches open', () => {
  const occupied = buildDistrict(initialDistrict(), { supply: true, secondWorkshop: true })
  for (const id of ['supply', 'secondWorkshop']) {
    assert.ok(!base.facilities.some(f => f.id === id))
    const added = occupied.facilities.find(f => f.id === id)
    assert.ok(added)
    assert.equal(validatePlacement({ ...occupied, facilities: occupied.facilities.filter(f => f !== added) }, added), undefined)
    assert.ok(!occupied.props.some(p => p.x >= added.x && p.x < added.x + added.width && p.y >= added.y && p.y < added.y + added.depth))
  }
  assert.deepEqual(occupied.cells.map(t => [t.x, t.y, t.elevation, t.roads]), base.cells.map(t => [t.x, t.y, t.elevation, t.roads]))
  const ground = index(base)
  assert.ok(ground.get(cellKey(7, 14)).coast.includes('S'))
  assert.ok(ground.get(cellKey(7, 14)).roads.includes('N'))
  assert.equal(ground.get(cellKey(Math.floor(base.jetty.boat.x), Math.floor(base.jetty.boat.y))).material, 'water')
  assert.equal(occupied.props.filter(p => p.kind === 'cat').length, 1)
  assert.equal(occupied.props.filter(p => p.kind === 'fountain').length, 1)
})

test('the assigned hosted berth has its own connected bay and keeps its position as layout-only bays grow', () => {
  const withTarget = buildDistrict(initialDistrict(), { hostedBerth: true })
  const hosted = withTarget.facilities.find(f => f.id === 'hosted-berth')
  assert.ok(hosted && !hosted.planned)
  assert.deepEqual(withTarget.facilities.find(f => f.id === 'berth-0'), base.facilities.find(f => f.id === 'berth-0'))
  assert.equal(validatePlacement({ ...withTarget, facilities: withTarget.facilities.filter(f => f !== hosted) }, hosted), undefined)
  const extended = buildDistrict(extendQuay(initialDistrict()), { hostedBerth: true })
  assert.deepEqual(extended.facilities.find(f => f.id === hosted.id), hosted)
  assert.ok(extended.facilities.find(f => f.id === 'berth-1').planned)
  assert.deepEqual(extended.facilities.filter(f => f.kind === 'berth' && !f.planned).map(f => f.id), ['berth-0', 'hosted-berth'])
  assert.ok(!base.facilities.some(f => f.id === hosted.id))
})
