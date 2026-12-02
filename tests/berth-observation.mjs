import assert from 'node:assert/strict'
import { observeBerth } from '../src/Web/src/harbor/observeBerth.ts'

const observation = (status, containerId, stale = false) => observeBerth({ enabled: true, run: { status, containerId } }, stale)
assert.equal(observeBerth(undefined, false), undefined)
assert.deepEqual(observeBerth(undefined, true), { phase: 'unavailable', occupied: null })
assert.deepEqual(observeBerth({ enabled: false, run: null }, false), { phase: 'unavailable', occupied: null })
assert.deepEqual(observeBerth({ enabled: true, run: null }, false), { phase: 'empty', occupied: false })
for (const status of ['Pulling', 'Creating', 'Failed'])
  assert.deepEqual(observation(status, null), { phase: status.toLowerCase(), occupied: false })
for (const status of ['Created', 'Starting', 'Running', 'Stopping', 'Stopped', 'Exited', 'Failed', 'Removing', 'Dead', 'Paused', 'Restarting', 'Unknown'])
  assert.deepEqual(observation(status, 'container-id'), { phase: status.toLowerCase(), occupied: true })
assert.deepEqual(observation('Removed', null), { phase: 'empty', occupied: false })
assert.deepEqual(observation('Running', 'container-id', true), { phase: 'unknown', occupied: true })
assert.deepEqual(observation('Running', 'container-id', false), { phase: 'running', occupied: true })
