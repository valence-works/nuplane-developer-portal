import assert from 'node:assert/strict'

// Called after the accepted endpoint has been observed Down with its application stopped.
export async function proveSameApplicationReconnection({ get, execution, success, run, startSame, beforeReplacement, replace, stopAndRemove, docker, until, capture, page }) {
  const plan = success.plan
  assert.equal(plan.version,2)
  assert.equal(plan.reconnectionPolicy,'ReconnectOwnedRelayAfterSameApplicationRestart')
  const relay = success.steps.find(s => s.id === 'connect').providerId
  const monitor = success.steps.find(s => s.id === 'monitor').providerId
  const stamp = id => docker('inspect','--format','{{.Id}} {{.Created}} {{.State.StartedAt}}',id)
  const originalMonitor = stamp(monitor), originalRelay = stamp(relay)
  const sample = () => docker('exec',monitor,'python','-IBc',
    "import sqlite3;print(sqlite3.connect('file:/history/history.db?mode=ro',uri=True).execute('SELECT id,observed,status FROM samples ORDER BY id LIMIT 1').fetchone())")
  const retained = sample()
  await startSame()
  const restored = await until(async () => {
    const e = await get(execution)
    return e.lastReconnection?.relayId === relay && e.connectionState === 'Bound' && e.availability?.state === 'Up' && e
  },'Original approval did not reconnect the same application and relay',120000)
  assert.equal(restored.id,success.id)
  assert.deepEqual(restored.steps,success.steps)
  assert.equal(stamp(monitor),originalMonitor)
  assert.notEqual(stamp(relay),originalRelay)
  assert.equal(sample(),retained)
  assert.match(restored.lastReconnection.networkReceipt,/^sha256:[0-9a-f]{64}$/)
  await page.getByText(/^Relay reconnected /).waitFor()
  await capture('automatic-reconnection')

  await beforeReplacement?.()
  const attached = stamp(relay)
  await stopAndRemove()
  const replacement = await replace()
  assert.notEqual(replacement.containerId,run.containerId)
  const suspended = await until(async () => {
    const e = await get(execution)
    return e.connectionState === 'NeedsReview' && e.availability?.connection === 'ApplicationChanged' && e
  },'The old binding did not request a new review after application replacement')
  assert.equal(suspended.status,'Succeeded')
  assert.deepEqual(suspended.steps,success.steps)
  assert.deepEqual(suspended.lastReconnection,restored.lastReconnection)
  assert.equal(stamp(relay),attached)
  assert.equal(stamp(monitor),originalMonitor)
  await page.getByText('The reviewed application instance changed. Review the replacement and its endpoint.').waitFor()
  await page.getByRole('heading',{name:'Last sample for the original application'}).waitFor()
  await capture('replacement-review')
  await page.getByRole('link',{name:'Review replacement application'}).click()
  await page.getByRole('button',{name:'Use this running application'}).click()
  await page.getByLabel('HTTP endpoint',{exact:true}).selectOption(plan.endpoint.path)
  await page.getByRole('button',{name:'Review deployment',exact:true}).click()
  await page.getByRole('button',{name:'Approve deployment'}).waitFor()
  const freshId = new URL(page.url()).searchParams.get('execution')
  assert.ok(freshId && freshId !== success.id)
  const fresh = await get(execution.replace(success.id,freshId))
  assert.equal(fresh.status,'Reviewed')
  assert.equal(fresh.plan.endpoint.runtimeRevision,replacement.containerId)
  assert.notEqual(fresh.plan.monitor,plan.monitor)
  assert.equal(docker('ps','-aq','--filter','label=io.packboat.plan=' + fresh.fingerprint),'')
  assert.equal(docker('volume','ls','-q','--filter','label=io.packboat.plan=' + fresh.fingerprint),'')
  assert.equal(sample(),retained)
  return { replacementReview:fresh.id, approvedPolicy:plan.reconnectionPolicy, relay:restored.lastReconnection, originalMonitor,
    preservedSample:retained, replacementDisposition:suspended.connectionState }
}
