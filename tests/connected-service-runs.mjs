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
  console.log('Connected-service observations: strict schema, immutable concurrent replay, conflicts, owner/CSRF checks and organization-scoped member reads passed.')
  return observation
}
