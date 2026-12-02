import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseWorkshopSocketIds, placeHarborWorkshops, publishedImageDigests, workshopSocketIds } from '../src/Web/src/harbor/harborOccupancy.ts'

const original = { id: 'b', name: 'Sail loft' }
const newProject = { id: 'a', name: 'Archive' }
const third = { id: '0', name: 'Harbor' }

test('a project adds one occupied workshop and keeps its site across subsequent growth, rename and reload', () => {
  assert.deepEqual(placeHarborWorkshops([]), { workshops: [], overflow: [] })
  const one = placeHarborWorkshops([original])
  assert.deepEqual(one.workshops, [{ site: 'workshop', project: original }])
  const two = placeHarborWorkshops([newProject, original], workshopSocketIds(one))
  assert.deepEqual(two.workshops, [{ site: 'workshop', project: original }, { site: 'secondWorkshop', project: newProject }])
  const hints = parseWorkshopSocketIds(JSON.stringify(workshopSocketIds(two)))
  const renamed = { ...original, name: 'New sail loft' }
  const grown = placeHarborWorkshops([third, newProject, renamed], hints)
  assert.deepEqual(grown.workshops, [{ site: 'workshop', project: renamed }, { site: 'secondWorkshop', project: newProject }])
  assert.deepEqual(grown.overflow, [third])
  assert.deepEqual(placeHarborWorkshops([newProject, third, renamed], hints), grown)
})

test('a removed project frees only its own site; access withdrawal cannot restore projects from hints', () => {
  const hints = { workshop: original.id, secondWorkshop: newProject.id }
  const removed = placeHarborWorkshops([newProject], hints)
  assert.deepEqual(removed, { workshops: [{ site: 'secondWorkshop', project: newProject }], overflow: [] })
  const promoted = placeHarborWorkshops([third, newProject], hints)
  assert.deepEqual(promoted.workshops, [{ site: 'workshop', project: third }, { site: 'secondWorkshop', project: newProject }])
  assert.deepEqual(placeHarborWorkshops([], hints), { workshops: [], overflow: [] })
})

test('initial placement is deterministic and malformed hints cannot introduce buildings', () => {
  const projects = [original, third, newProject, newProject]
  const clean = placeHarborWorkshops(projects)
  assert.deepEqual(workshopSocketIds(clean), { workshop: third.id, secondWorkshop: newProject.id })
  assert.deepEqual(clean.overflow, [original])
  assert.deepEqual(placeHarborWorkshops([...projects].reverse()), clean)
  for (const raw of [null, '[]', 'null', 'broken', '{"workshop":4,"unknown":"a"}'])
    assert.deepEqual(placeHarborWorkshops(projects, parseWorkshopSocketIds(raw)), clean)
  const repeated = placeHarborWorkshops([original], { workshop: original.id, secondWorkshop: original.id })
  assert.deepEqual(repeated.workshops, [{ site: 'workshop', project: original }])
})

test('Cargo Yard projects distinct published digests for a known destination and preserves unknown inventory', () => {
  const first = 'sha256:' + 'a'.repeat(64)
  const second = 'sha256:' + 'b'.repeat(64)
  const destination = 'localhost:5000/org/project'
  assert.equal(publishedImageDigests(), undefined)
  assert.equal(publishedImageDigests({ destination: null }), undefined)
  assert.equal(publishedImageDigests({ destination }), undefined)
  assert.deepEqual(publishedImageDigests({ destination, candidates: [] }), [])
  assert.deepEqual(publishedImageDigests({ destination, candidates: [{ digest: first }, { digest: second }, { digest: first }] }), [first, second])
})
