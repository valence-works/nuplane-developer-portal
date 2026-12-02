import assert from 'node:assert/strict'
import { test } from 'node:test'
import { businessGraph } from '../src/Web/src/system/businessGraph.ts'

const identity = (id, name) => ({ id, name, revision: 1, updatedUtc: '2026-12-02T10:00:00Z' })
const system = {
  organizationId:'org', canManage:false, environments:[identity('dev','Stage'),identity('qa','QA')], services:[identity('s','Accounts')],
  projects:[{id:'p',name:'Accounts',feedId:'f',registryId:null},{id:'other',name:'Accounts',feedId:null,registryId:'r'}],
  resources:[{id:'f',name:'Shared',kind:'Feed'},{id:'r',name:'Shared',kind:'Registry'}],
  placements:[{...identity('a',''),serviceId:'s',projectId:'p',environmentId:'dev',deployment:null}],
}

test('map edges use recorded foreign keys; matching business names create no bindings', () => {
  const { bindings } = businessGraph(system)
  assert.deepEqual(bindings.map(e => [e.source,e.label,e.target]), [
    ['project:p','Uses package feed','feed:f'], ['project:other','Publishes to registry','registry:r'],
    ['service:s','Has placement','placement:a'], ['placement:a','Assigned to environment','environment:dev'],
    ['placement:a','Uses image project','project:p'],
  ])
})

test('environment scope follows assigned placements and their saved project resources', () => {
  assert.deepEqual([...businessGraph(system,'dev').nodes.keys()].sort(),['environment:dev','feed:f','placement:a','project:p','service:s'])
  const empty = businessGraph(system,'qa')
  assert.deepEqual([...empty.nodes.keys()],['environment:qa'])
  assert.deepEqual(empty.bindings,[])
  const missing = businessGraph({...system,resources:[]},'dev')
  assert.ok(!missing.bindings.some(edge => edge.target === 'feed:f'))
})
