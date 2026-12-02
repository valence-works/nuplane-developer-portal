import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

// Subscribe before allowing the worker to create the monitor. A live subscription also sees
// intermediate containers that disappear before the next inspection.
export function watchMonitoringCreates(fingerprint) {
  const events = []
  let failure
  const stream = spawn('docker', ['events', '--since', String(Math.floor(Date.now() / 1000) - 1),
    '--filter', 'type=container', '--filter', 'event=create', '--filter', 'label=io.packboat.plan=' + fingerprint,
    '--format', '{{.Actor.Attributes.name}} {{.Actor.ID}}'], { stdio:['ignore','pipe','ignore'] })
  stream.on('error', error => { failure = error })
  const lines = createInterface({input:stream.stdout})
  lines.on('line', line => {
    const [name,id] = line.trim().split(' ')
    events.push({name,id})
  })
  const closed = new Promise(done => stream.once('close', done))
  return {
    ids(name) {
      if (failure) throw failure
      assert.equal(stream.exitCode,null,'Docker creation event stream exited early')
      assert.equal(stream.signalCode,null,'Docker creation event stream was interrupted')
      return events.filter(event => event.name === name).map(event => event.id)
    },
    async close() { stream.kill(); await closed; lines.close() },
  }
}

const firstHistorySample = `
import json, sqlite3
with sqlite3.connect("file:/history/history.db?mode=ro", uri=True) as db:
    db.row_factory = sqlite3.Row
    row = db.execute("SELECT id, observed, status FROM samples ORDER BY id LIMIT 1").fetchone()
    print(json.dumps(dict(row) if row else None))
`

// Read only the fields needed for identity and continuity. Docker config, worker environment
// and browser credentials are deliberately excluded from the shareable evidence file.
export async function inspectMonitoringBinding({ docker, events, until, prefix, record }) {
  const inspectContainer = (name, id) => {
    const values = docker('container','inspect','--format','{{.Id}} {{.Created}} {{.State.StartedAt}} {{.RestartCount}} {{.State.Status}}',name).split(' ')
    const [containerId,created,startedAt,restarts,state] = values
    assert.equal(containerId,id)
    assert.ok(Date.parse(created) > 0 && Date.parse(startedAt) > 0)
    assert.equal(state,'running')
    return {id:containerId,created,startedAt,restarts:Number(restarts),state}
  }
  const action = id => record.steps.find(s => s.id === id)
  const monitorId = action('monitor').providerId
  assert.match(monitorId,/^[a-f0-9]{64}$/)
  const monitor = inspectContainer(prefix + 'monitor',monitorId)
  const relayId = docker('container','ls','--all','--no-trunc','--filter','label=io.packboat.plan=' + record.fingerprint,
    '--filter','label=io.packboat.action=connect','--format','{{.ID}}')
  const relay = relayId ? inspectContainer(prefix + 'connect',relayId) : null
  const volumes = {}
  for (const id of ['history','binding']) {
    const [name,created,driver,claim] = docker('volume','inspect','--format',
      '{{.Name}} {{.CreatedAt}} {{.Driver}} {{index .Labels "io.packboat.claim"}}',prefix + id).split(' ')
    assert.equal(name + '@' + created,action(id).providerId)
    assert.ok(claim && driver === 'local')
    volumes[id] = {name,created,driver,claim}
  }
  // Inspect the monitor's real retained SQLite data even while the HTTP relay is absent.
  const sample = await until(() => JSON.parse(docker('exec',monitorId,'python3','-c',firstHistorySample)), 'Retained monitor history is empty')
  const creations = {}
  for (const [actionId,resource] of [['monitor',monitor],['connect',relay]]) {
    if (resource) await until(() => events.ids(prefix + actionId).includes(resource.id),'Missing Docker create event for ' + actionId)
    creations[actionId] = events.ids(prefix + actionId)
    assert.deepEqual(creations[actionId],resource ? [resource.id] : [])
  }
  return {execution:record.id,fingerprint:record.fingerprint,status:record.status,availability:record.availability,
    steps:record.steps,monitor,relay,volumes,firstRetainedSample:sample,containerCreateEvents:creations}
}

export function assertBindingResourcesSurvived(before, after) {
  for (const field of ['execution','fingerprint','monitor','volumes','firstRetainedSample']) {
    assert.deepEqual(after[field],before[field],field + ' changed during recovery')
  }
  assert.deepEqual(after.containerCreateEvents.monitor,before.containerCreateEvents.monitor)
  for (const id of ['application','history','binding','monitor']) {
    assert.deepEqual(after.steps.find(s => s.id === id),before.steps.find(s => s.id === id),id + ' receipt changed')
  }
}
