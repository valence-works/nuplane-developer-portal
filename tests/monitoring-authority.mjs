import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function proveMonitoringAuthority({owner,developer,portalUrl,project,externalDraft,projectLaunch,docker,directory,until,dispatchGate}) {
  const org = project.organizationId, api = portalUrl + '/api/orgs/' + org
  const system = api + '/system', runtime = api + '/runtime', directBerth = runtime + '/berth'
  const originalBerth = projectLaunch?.berthApi ?? directBerth
  const path = projectLaunch ? '/demo/hello' : '/v2/'
  const page = await owner.context.newPage()
  const access = api + '/access'
  const call = (actor,method,url,data) => actor.context.request[method](url,{headers:{'X-CSRF':actor.csrfToken},data})
  async function json(response,status = 200) {
    response = await response
    assert.equal(response.status(),status,await response.text())
    return response.json()
  }
  const get = url => json(owner.context.request.get(url))
  const post = (url,data,status = 200) => json(call(owner,'post',url,data),status)
  const put = (url,data,status = 200) => json(call(owner,'put',url,data),status)
  const report = []
  const active = new Map(), fingerprints = []
  let gate

  async function launch(berth, original) {
    const id = randomUUID()
    if (original && projectLaunch) {
      await post(berth,{id,publicationId:projectLaunch.publicationId,containerPort:projectLaunch.port,appPath:path},202)
    } else {
      const draft = {...externalDraft,id,name:'Repair proof registry',containerPort:5000,appPath:'/v2/'}
      const review = await post(runtime + '/review',draft)
      await post(berth,{...draft,review},202)
    }
    active.set(berth,id)
    return until(async () => { const {run} = await get(berth); return run?.launch.id === id && run.status === 'Running' && run },'Expected running proof application')
  }
  async function retire(berth) {
    const id = active.get(berth)
    if (!id) return
    await post(berth + '/' + id + '/stop',{},202)
    await until(async () => (await get(berth)).run.status === 'Stopped','Application remained running')
    await post(berth + '/' + id + '/remove',{},202)
    await until(async () => (await get(berth)).run.status === 'Removed','Application remained in its slot')
    active.delete(berth)
  }
  async function cycleOwner() {
    const members = await get(access)
    const original = members.members.find(m => m.id === members.self)
    const other = members.members.find(m => m.email === 'pilot-dev@example.invalid')
    const edit = (actor,member,role) => json(call(actor,'put',access + '/members/' + member.id,
      {role,revision:member.revision,canBuild:member.canBuild,canPublish:member.canPublish}))
    const admin = await edit(owner,other,'Owner')
    const demoted = await edit(developer,original,'Developer')
    const restored = await edit(developer,demoted,'Owner')
    await json(call(owner,'put',access + '/members/' + admin.id,{role:other.role,revision:admin.revision,canBuild:other.canBuild,canPublish:other.canPublish}))
    assert.equal(restored.id,original.id)
    assert.equal(restored.revision,original.revision + 2)
    return {membership:restored.id,before:original.revision,restored:restored.revision}
  }
  async function renew(id,url,expectedStatus) {
    await page.goto(portalUrl + '/?' + new URLSearchParams({view:'deployment-preview',organization:org,project:project.id,execution:id}))
    await page.getByRole('button',{name:'Review continued monitoring'}).click()
    await page.getByRole('button',{name:'Approve continued monitoring'}).waitFor()
    assert.equal((await get(url)).status,expectedStatus)
    await page.screenshot({path:join(directory,'monitoring-renew-' + expectedStatus + '.png'),animations:'disabled'})
    await page.getByRole('button',{name:'Approve continued monitoring'}).click()
  }
  const history = monitor => JSON.parse(docker('exec',monitor,'python','-IBc',
    "import sqlite3,json; db=sqlite3.connect('file:/history/history.db?mode=ro',uri=True); print(json.dumps([db.execute('select * from samples order by id limit 1').fetchone(),db.execute('select max(id) from samples').fetchone()[0]]))"))
  function accessLines(id) {
    const log = spawnSync('docker',['logs',id],{encoding:'utf8'})
    assert.equal(log.status,0)
    return (log.stdout + log.stderr).split('\n').filter(line => /"[A-Z]+ \S+ HTTP\/1\.[01]"/.test(line))
  }

  try {
    for (const boundary of ['after-stop','after-start']) {
      const original = await launch(originalBerth,true)
      const environment = randomUUID(), service = randomUUID(), application = randomUUID()
      const name = 'Repair ' + boundary
      await put(system + '/environments/' + environment,{name,expectedRevision:0},201)
      await put(system + '/services/' + service,{name,expectedRevision:0},201)
      const direct = projectLaunch ? {} : await get(system + '/direct-source')
      const placement = {serviceId:service,environmentId:environment,hostedDeploymentId:null}
      const source = projectLaunch ? {projectId:project.id} : {projectId:null,localLaunchId:original.launch.id,target:direct.target}
      await put(system + '/placements/' + application,{...placement,...source,expectedRevision:0},201)
      const opt = await get(system + '/monitoring/options?application=' + application)
      if (!opt.bound) assert.equal((await call(owner,'put',system + '/monitoring/placements/' + application + '/binding',{
        target:opt.target.id,launch:original.launch.id,placementRevision:opt.placementRevision,environmentRevision:opt.environmentRevision})).status(),204)
      const review = await post(system + '/monitoring/reviews',{application,environment,target:opt.target.id,launch:original.launch.id,template:opt.template.id,version:opt.template.version,path})
      fingerprints.push(review.fingerprint)
      const url = system + '/monitoring/executions/' + review.id
      const waitFor = (predicate,description) => until(async () => { const e = await get(url); return predicate(e) && e },description)
      let authority
      if (boundary === 'after-stop') gate = dispatchGate.hold('/history/apply','Succeeded')
      await post(url + '/approve',review,202)
      if (gate) {
        await gate.arrived
        authority = await cycleOwner()
        gate.release(); gate = undefined
        const paused = await waitFor(e => e.status === 'NeedsReview','Restoring Owner silently revived installation')
        assert.equal(paused.canRenew,true)
        authority.inFlightReceipt = paused.steps.find(s => s.id === 'history')
        assert.equal(authority.inFlightReceipt.state,'Succeeded')
        assert.equal(authority.inFlightReceipt.attempts,1)
        assert.equal(paused.steps.find(s => s.id === 'binding').attempts,0)
        const volume = docker('volume','ls','-q','--filter','label=io.packboat.plan=' + review.fingerprint)
        assert.equal(volume,authority.inFlightReceipt.providerId.split('@')[0])
        assert.equal((await call(owner,'post',url + '/approve',review)).status(),409)
        assert.equal((await call(owner,'post',url + '/resume',{})).status(),409)
        await renew(review.id,url,'NeedsReview')
      }
      let installed = await waitFor(e => e.status === 'Succeeded' && e.availability?.state === 'Up','Expected a working reviewed monitor')
      if (authority) {
        assert.deepEqual(installed.steps.find(s => s.id === 'history'),authority.inFlightReceipt)
        assert.ok(installed.reapprovedUtc)
        authority.renewedUtc = installed.reapprovedUtc
        assert.equal(installed.id,review.id)
        assert.equal(installed.fingerprint,review.fingerprint)
      }
      const relay = installed.steps.find(s => s.id === 'connect').providerId, monitor = installed.steps.find(s => s.id === 'monitor').providerId
      const stamp = id => docker('inspect','--format','{{.Created}} {{.State.StartedAt}} {{.RestartCount}}',id)
      const monitorTime = stamp(monitor), first = history(monitor)[0]
      async function restartOriginal() {
        await post(originalBerth + '/' + original.launch.id + '/stop',{},202)
        await until(async () => (await get(originalBerth)).run.status === 'Stopped','Original did not stop')
        await post(originalBerth + '/' + original.launch.id + '/restart',{},202)
      }
      if (boundary === 'after-start') {
        const originalRelay = stamp(relay)
        gate = dispatchGate.hold('/connections/relay/inspect','ReconnectRequired')
        await restartOriginal()
        await gate.arrived
        authority = await cycleOwner()
        gate.release(); gate = undefined
        const paused = await waitFor(e => e.connectionState === 'NeedsReview','Restoring Owner silently revived automatic repair')
        assert.equal(paused.canRenew,true)
        assert.equal(paused.status,'Succeeded')
        assert.equal(stamp(relay),originalRelay)
        assert.equal(paused.lastReconnection,null)
        assert.equal((await call(owner,'post',url + '/approve',review)).status(),409)
        await renew(review.id,url,'Succeeded')
        const repaired = await waitFor(e => e.connectionState === 'Bound' && e.lastReconnection?.relayId === relay && e.availability?.state === 'Up','Renewed repair did not recover its relay')
        assert.deepEqual(repaired.steps,installed.steps)
        assert.equal(repaired.approvedUtc,installed.approvedUtc)
        assert.equal(repaired.fingerprint,installed.fingerprint)
        authority.renewedUtc = repaired.reapprovedUtc
        assert.ok(authority.renewedUtc)
        installed = repaired
      }
      const relayTime = stamp(relay)
      gate = dispatchGate.hold('/connections/relay/advance',boundary === 'after-stop' ? 'RestartPending' : 'Bound')
      await restartOriginal()
      await gate.arrived
      const relayState = docker('inspect','--format','{{.State.Status}}',relay)
      assert.equal(relayState,boundary === 'after-stop' ? 'exited' : 'running')
      const heldStamp = stamp(relay)
      if (boundary === 'after-start') assert.notEqual(heldStamp,relayTime)
      if (!projectLaunch) await retire(originalBerth)
      const replacement = await launch(directBerth,false)
      assert.notEqual(replacement.containerId,original.containerId)
      // One marked control verifies the replacement's access logger on the exact route, including 404 routes.
      const positive = await fetch('http://127.0.0.1:' + replacement.hostPort + path,{headers:{'User-Agent':'Packboat-count-control'}})
      await positive.arrayBuffer()
      await until(() => accessLines(replacement.containerId).some(line => line.includes('Packboat-count-control') && line.includes('"GET ' + path + ' HTTP/1.1"')),'The request counter missed its positive control')
      await put(system + '/placements/' + application,{...placement,projectId:null,localLaunchId:replacement.launch.id,
        target:opt.target.id,expectedRevision:installed.plan.placementRevision})
      assert.equal((await get(system + '/monitoring/options?application=' + application)).launch,replacement.launch.id)
      gate.release(); gate = undefined
      const suspended = await waitFor(e => e.connectionState === 'NeedsReview','A moved placement was reported Bound')
      assert.equal(suspended.status,'Succeeded')
      assert.equal(suspended.availability.connection,projectLaunch ? 'PlacementChanged' : 'ApplicationChanged')
      await page.goto(portalUrl + '/?' + new URLSearchParams({view:'deployment-preview',organization:org,project:project.id,execution:review.id}))
      await page.getByRole('heading',{name:'Last sample for the original application'}).waitFor()
      await page.screenshot({path:join(directory,'monitoring-placement-' + boundary + '.png'),animations:'disabled'})
      assert.deepEqual(suspended.steps,installed.steps)
      assert.deepEqual(suspended.lastReconnection,installed.lastReconnection)
      const startCount = history(monitor)[1]
      await until(() => history(monitor)[1] >= startCount + 2,'Retained monitor stopped sampling',40000)
      assert.deepEqual(history(monitor)[0],first)
      assert.equal(stamp(monitor),monitorTime)
      assert.equal(stamp(relay),heldStamp)
      assert.equal(docker('inspect','--format','{{.HostConfig.NetworkMode}}',relay),'container:' + original.containerId)
      assert.equal((await get(url)).connectionState,'NeedsReview')
      const lines = accessLines(replacement.containerId)
      assert.equal(lines.length,1,lines.join('\n'))
      const originalStillRunning = !!projectLaunch && docker('inspect','--format','{{.State.Running}}',original.containerId) === 'true'
      if (projectLaunch) assert.ok(originalStillRunning,'The old instance must remain live during placement reassignment')
      report.push({boundary,execution:review.id,authority,original:original.containerId,replacement:replacement.containerId,
        originalStillRunning,
        relay,relayState,monitor,monitorTime,retainedSample:first,additionalSamples:history(monitor)[1]-startCount,
        completedReceipts:installed.steps,replacementControlRequests:1,replacementProbes:0,connectionState:suspended.connectionState})
      await retire(directBerth)
      if (projectLaunch) await retire(originalBerth)
    }
    await writeFile(join(directory,'monitoring-authority-and-placement.json'),JSON.stringify(report,null,2))
    console.log('Monitoring authority and placement: fresh owner approval and both real relay repair boundaries passed; original history retained and zero replacement probes.')
  } finally {
    gate?.release()
    await page.close()
    for (const berth of active.keys()) await retire(berth)
    for (const fingerprint of fingerprints) {
      const filter = 'label=io.packboat.plan=' + fingerprint
      for (const type of ['container','volume']) {
        const ids = docker(type,'ls',...(type === 'container' ? ['-a'] : []),'-q','--filter',filter).split('\n').filter(Boolean)
        if (ids.length) docker(type,'rm',...(type === 'container' ? ['-f'] : []),...ids)
      }
    }
  }
}
