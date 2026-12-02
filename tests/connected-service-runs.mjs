import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function proveConnectedServiceRuns({owner, developer, outsider, portalUrl}) {
  const org = owner.project.organizationId
  const path = id => portalUrl + '/api/orgs/' + id + '/system/connected-service-runs'
  const root = path(org), other = path(outsider.project.organizationId)
  const runId = randomUUID()
  const service = (image, before, after, suffix) => ({
    image, before:before.repeat(64), after:after.repeat(64), volume:'pb-qualification-' + runId + '-' + suffix,
  })
  const at = i => new Date(Date.UTC(2026, 11, 1, 12, 0, i, 123)).toISOString()
  const observation = {
    schemaVersion:1, runId, startedUtc:at(0), completedUtc:'2026-12-01T13:00:04.123+01:00', platform:'linux/arm64',
    services:{
      orchard:service('orchardproject/orchardcore-cms-linux@sha256:e07ef83b08db727bcfb024b9ed5a1f3650c0146835498a29206fa5a0c89756d2','1','2','app'),
      postgres:service('postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9','3','4','pg'),
      kuma:service('louislam/uptime-kuma@sha256:40531fec1d263ba23e07325de2fe32a21a9631e058e2393de9afd5f92a0dacc7','5','6','kuma'),
    },
    route:'/health/live', tablesBefore:48, tablesAfter:48,
    heartbeats:['initial','outage','recovered','reopened'].map((phase,i) => ({
      phase, id:2+i, status:i === 1 ? 'Down' : 'Up', observedUtc:at(i === 1 ? 0 : i),
    })),
  }
  const read = (actor, url) => actor.context.request.get(url)
  const record = (actor, value = observation, url = root) => actor.context.request.post(url,{data:value,headers:{'X-CSRF':actor.csrfToken}})
  const exact = root + '/' + runId

  assert.equal((await fetch(root)).status,401)
  assert.deepEqual(await (await read(developer,root)).json(),[])
  assert.equal((await read(developer,exact)).status(),404)
  assert.equal((await record(developer)).status(),403)
  assert.equal((await record(outsider)).status(),404)
  assert.equal((await owner.context.request.post(root,{data:observation})).status(),400)
  for (const edit of [
    r => { r.schemaVersion=2 }, r => { r.runId='00000000-0000-0000-0000-000000000000' }, r => { r.platform='linux/s390x' },
    r => { r.platform='linux/amd64' }, r => { r.services.orchard.image='orchardproject/orchardcore-cms-linux:latest' },
    r => { r.services.kuma.volume='a-different-volume' }, r => { r.services.postgres.after=r.services.postgres.before },
    r => { r.tablesAfter++ }, r => { r.heartbeats[1].status='Up' }, r => { r.heartbeats[3].id=r.heartbeats[2].id },
    r => { r.heartbeats[3].observedUtc=at(5) }, r => { r.heartbeats[2].observedUtc=at(0); r.heartbeats[1].observedUtc=at(1) },
    r => { r.heartbeats[3]=null }, r => { r.services.orchard.credentials='forbidden field' }, r => { delete r.route },
  ]) {
    const invalid=structuredClone(observation)
    edit(invalid)
    assert.equal((await record(owner,invalid)).status(),400)
  }
  const oversized = await owner.context.request.post(root,{
    data: JSON.stringify(observation) + ' '.repeat(8192),headers:{'X-CSRF':owner.csrfToken,'Content-Type':'application/json'},
  })
  assert.equal(oversized.status(),413)

  // Both writers submit the first insert concurrently. Neither can replace the winner.
  const responses = await Promise.all([record(owner),record(owner)])
  assert.deepEqual(responses.map(r => r.status()).sort(),[200,201])
  for (const response of responses) assert.deepEqual(await response.json(),observation)
  const replay = await record(owner,Object.fromEntries(Object.entries(observation).reverse()))
  assert.equal(replay.status(),200)
  assert.deepEqual(await replay.json(),observation)
  assert.equal((await record(owner,{...observation,tablesBefore:49,tablesAfter:49})).status(),409)
  const observed = await read(developer,exact)
  assert.equal(observed.status(),200)
  assert.match(observed.headers()['cache-control'],/no-store/)
  const receipt = await observed.json()
  assert.deepEqual(receipt,observation)
  const summaries = await (await read(developer,root)).json()
  assert.deepEqual(summaries,[{runId,completedUtc:at(4),platform:observation.platform}])
  assert.equal(Date.parse(summaries[0].completedUtc), Date.parse(receipt.completedUtc))
  assert.equal((await read(outsider,exact)).status(),404)
  assert.equal((await read(outsider,root)).status(),404)
  assert.deepEqual(await (await read(outsider,other)).json(),[])
  assert.equal((await read(outsider,other+'/'+runId)).status(),404)
  assert.equal((await record(owner,observation,other)).status(),404)
  await proveImpact({owner,developer,outsider,root,other,observation,record,read})
  console.log('Connected-service observations: strict schema, immutable concurrent replay, conflicts, owner/CSRF checks and organization-scoped member reads passed.')
  return observation
}

async function proveImpact({owner,developer,outsider,root,other,observation,record,read}) {
  const {runId} = observation
  const exact = root + '/' + runId
  assert.equal((await fetch(exact+'/impact')).status,401)
  assert.equal((await read(developer,root+'/'+randomUUID()+'/impact')).status(),404)
  assert.equal((await read(outsider,exact+'/impact')).status(),404)
  assert.equal((await read(outsider,other+'/'+runId+'/impact')).status(),404)

  const impact = async id => {
    const response = await read(developer,root+'/'+id+'/impact')
    assert.equal(response.status(),200)
    assert.match(response.headers()['cache-control'],/no-store/)
    return response.json()
  }
  const bytes = await (await read(developer,exact)).body()
  // Version 1 used this field order and the System.Text.Json escaping of the signed UTC offset.
  assert.equal(bytes.toString('utf8'),JSON.stringify(observation).replaceAll('+','\\u002B'))
  const original = await impact(runId)
  assert.equal(original.runId,runId)
  assert.equal(original.completedUtc,observation.completedUtc)
  assert.deepEqual(original.events.map(e => e.heartbeatId),observation.heartbeats.map(row => row.id))
  assert.deepEqual(original.events.map(e => e.severity),['Available','Expected stop','Available','Available'])
  assert.deepEqual(original.events.map(e => e.relationships.http.severity),['Available','Expected stop','Available','Available'])
  for (const e of original.events) {
    assert.equal(e.checkedUtc,null)
    assert.match(e.readiness,/Unknown/)
  }
  assert.equal((await record(owner,{...observation,incident:null})).status(),400)
  assert.equal((await record(owner,{...observation,incident:{}})).status(),400)
  assert.deepEqual(await (await record(owner,observation)).body(),bytes)
  assert.deepEqual(await (await read(developer,exact)).body(),bytes)

  const at = seconds => new Date(Date.parse(observation.startedUtc) + Math.round(seconds*1000)).toISOString()
  function drill() {
    const r=structuredClone(observation)
    r.schemaVersion=2
    r.runId=randomUUID()
    for (const item of Object.values(r.services)) item.volume=item.volume.replace(runId,r.runId)
    r.completedUtc=at(200)
    r.incident={kind:'ProcessExitDrill',desiredState:'Running',intervalSeconds:20,samples:[20,40,120].map((s,i) => ({
      id:10+i,status:i===2?'Up':'Down',observedUtc:at(s),checkedUtc:at(s+1),containerId:r.services.orchard.after,
      containerState:i===2?'running':'exited',blog:i===2?'TitleVerified':'Unreachable',
    }))}
    return r
  }
  for (const change of [
    (i,s) => {i.kind='Other'}, (i,s) => {i.desiredState='Stopped'}, (i,s) => {i.intervalSeconds=60},
    (i,s) => {s.pop()}, (i,s) => {s[0].id=-1}, (i,s) => {s[1].id=s[0].id},
    (i,s) => {s[0].containerId=observation.services.orchard.before}, (i,s) => {s[0].blog='secret'},
    (i,s) => {s[0].notes='unrecognized'}, (i,s) => {s[2].status='Down'},
    (i,s) => {s[0].observedUtc=at(0)}, (i,s) => {s[1].checkedUtc=at(39)},
    (i,s) => {s[0].checkedUtc=at(100)}, (i,s) => {s[2].checkedUtc=at(201)},
  ]) {
    const r=drill()
    change(r.incident,r.incident.samples)
    assert.equal((await record(owner,r)).status(),400)
  }

  async function replay(change) {
    const r=drill()
    change?.(r.incident.samples)
    const saved=await record(owner,r)
    assert.equal(saved.status(),201)
    const bytes=await saved.body()
    assert.deepEqual(JSON.parse(bytes),r)
    assert.deepEqual(await (await record(owner,r)).body(),bytes)
    const projection=await impact(r.runId)
    assert.deepEqual(projection.events.slice(0,4),original.events)
    assert.deepEqual(await (await read(developer,root+'/'+r.runId)).body(),bytes)
    assert.deepEqual(projection.events.map(e=>e.heartbeatId),[...r.heartbeats,...r.incident.samples].map(s=>s.id))
    for (const e of projection.events) {
      assert.equal(e.services.orchard.severity,e.severity)
      assert.equal(e.services.postgres.severity,'Unknown')
      assert.equal(e.relationships.database.severity,'Unknown')
      assert.equal(e.services.kuma.severity,'Reporting')
    }
    const incidentEvents=projection.events.slice(4)
    for (const [i,e] of incidentEvents.entries()) {
      assert.equal(e.checkedUtc,r.incident.samples[i].checkedUtc)
      assert.equal(e.observedUtc,r.incident.samples[i].observedUtc)
    }
    return incidentEvents
  }
  const qualified=await replay()
  assert.deepEqual(qualified.map(e=>e.severity),['Warning','Critical','Recovered'])
  assert.deepEqual(qualified.map(e=>e.relationships.http.severity),['Degraded','Degraded','Available'])
  assert.match(qualified[2].readiness,/verified the Blog title/)
  const boundary=await replay(s=>{s[1].observedUtc=at(60);s[1].checkedUtc=at(100)})
  assert.equal(boundary[1].severity,'Critical')
  for (const [change,detail] of [
    [s=>{s[1].id++;s[2].id+=2},/gap/i],
    [s=>{s[1].observedUtc=at(60.001);s[1].checkedUtc=at(61)},/gap/i],
    [s=>{s[1].checkedUtc=at(80.001)},/stale/i],
    [s=>{s[0].checkedUtc=at(41);s[1].checkedUtc=at(42)},/after this heartbeat/i],
  ]) {
    const events=await replay(change)
    assert.equal(events[1].severity,'Warning')
    assert.match(events[1].freshness,detail)
  }
  const mixed=await replay(s=>{s[0].containerState='running';s[2].blog='Unreachable'})
  assert.equal(mixed[1].severity,'Warning')
  assert.equal(mixed[2].severity,'Available')
  assert.match(mixed[2].readiness,/could not reach/)
  const late=await replay(s=>{s[2].checkedUtc=at(160.001)})
  assert.equal(late[2].severity,'Available')
  assert.match(late[2].readiness,/Unknown/)
  console.log('Connected-service impact: planned stop, critical threshold, gaps, stale and subsequent evidence, independent recovery, and tenant-scoped immutable replay passed.')
}
