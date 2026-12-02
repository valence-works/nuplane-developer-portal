import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { unlink, writeFile } from 'node:fs/promises'

export async function proveMonitoring({ owner, developer, outsider, portalUrl, project, berthApi, publication, port, docker, directory, until, direct, restartWorker }) {
  const org = project.organizationId
  const root = portalUrl + '/api/orgs/' + org + '/system'
  const headers = actor => ({ 'X-CSRF': actor.csrfToken })
  const post = (actor, url, data) => actor.context.request.post(url, { data, headers: headers(actor) })
  const put = (path, data) => owner.context.request.put(root + path, { data, headers: headers(owner) })
  const get = async url => expect(await owner.context.request.get(url))
  async function expect(response, status = 200) {
    assert.equal(response.status(), status, await response.text())
    return response.json()
  }
  const page = await owner.context.newPage()
  const capture = async name => page.screenshot({path:resolve(directory, 'monitoring-' + name + '.png'), animations:'disabled', fullPage:name !== 'mobile'})
  const flag = name => resolve(directory, name)
  const service = randomUUID(), environment = randomUUID(), application = randomUUID(), launch = randomUUID()
  let monitor, execution, activeLaunch, deploy
  try {
    let path = '/demo/hello', title = 'Customer portal', source = {projectId:project.id}
    if (direct) {
      const runtime = portalUrl + '/api/orgs/' + org + '/runtime'
      berthApi = runtime + '/berth'
      const orchard = await get(runtime + '/templates/orchard-core')
      const useOrchard = orchard.compatible && orchard.storageState === 'Retained'
      const draft = useOrchard ? { id:launch, name:'Harbor Journal', version:orchard.version, contractDigest:orchard.contractDigest } :
        { ...direct, id:launch, name:'Registry staging' }
      const appPath = useOrchard ? orchard.appPath : draft.appPath
      path = useOrchard ? '/health/live' : appPath
      title = useOrchard ? 'Harbor Journal' : 'Registry'
      deploy = async id => {
        const requested = {...draft,id}
        const resolved = await expect(await post(owner,runtime + (useOrchard ? '/templates/orchard-core/review' : '/review'),requested))
        return expect(await post(owner,berthApi,{...requested,review:resolved,containerPort:useOrchard ? orchard.containerPort : draft.containerPort,appPath}),202)
      }
    } else deploy = async id => expect(await post(owner,berthApi,{id,publicationId:publication,containerPort:port,appPath:path}),202)
    await deploy(launch)
    activeLaunch = launch
    const run = await until(async () => { const {run} = await get(berthApi); return run?.status === 'Running' && run }, 'Monitoring application was not running')
    if (direct) {
      const current = await get(root + '/direct-source')
      assert.equal(current.launch,launch)
      source = {projectId:null,localLaunchId:launch,target:current.target}
    }
    const attachments = () => docker('inspect','--format','{{json .NetworkSettings.Networks}}',run.containerId)
    const originalNetwork = attachments()
    const networkIds = json => Object.entries(JSON.parse(json)).map(([name,value]) => [name,value.NetworkID]).sort()
    await expect(await put('/services/' + service, {name:title,expectedRevision:0}), 201)
    await expect(await put('/environments/' + environment, {name:'Monitoring staging',expectedRevision:0}), 201)
    await expect(await put('/placements/' + application, { serviceId:service, environmentId:environment, ...source, hostedDeploymentId:null,expectedRevision:0 }), 201)
    const options = await get(root + '/monitoring/options?application=' + application)
    assert.ok(options.endpoints.includes(path))
    const binding = { target:options.target.id, launch, placementRevision:1, environmentRevision:1 }
    assert.equal((await put('/monitoring/placements/' + application + '/binding', {...binding,target:randomUUID()})).status(),409)
    await page.setViewportSize({width:1400,height:960})
    await page.goto(portalUrl + '/?' + new URLSearchParams({ view:'deployment-preview',organization:org,project:project.id,previewEnv:environment,previewApplication:application }))
    if (!direct) await page.getByRole('button',{name:'Use this running application'}).click()
    await page.getByLabel('HTTP endpoint',{exact:true}).selectOption(path)
    await page.getByRole('button',{name:'Review deployment',exact:true}).waitFor()
    const inputs = { application, environment, target:options.target.id, launch, template:options.template.id, version:options.template.version, path }
    const review = data => post(owner,root + '/monitoring/reviews',data)
    assert.equal((await review({...inputs,path:'/different'})).status(),409)
    assert.equal((await review({...inputs,secretValue:'not accepted'})).status(),400)
    const stale = await expect(await review(inputs))
    await expect(await put('/services/' + service,{name:title + ' staging',expectedRevision:1}))
    assert.equal((await post(owner,root + '/monitoring/executions/' + stale.id + '/approve',stale)).status(),409)
    await page.getByRole('button',{name:'Review deployment',exact:true}).click()
    await page.getByRole('button',{name:'Approve deployment'}).waitFor()
    const current = await expect(await review(inputs))
    assert.notEqual(current.id,stale.id)
    assert.equal(new URL(page.url()).searchParams.get('execution'),current.id)
    execution = root + '/monitoring/executions/' + current.id
    const reviewed = await get(execution)
    assert.equal(reviewed.status,'Reviewed')
    assert.equal(reviewed.plan.project,direct ? null : project.id)
    assert.equal(reviewed.plan.endpoint.digest,run.image)
    assert.equal(reviewed.plan.endpoint.runtimeRevision,run.containerId)
    monitor = 'pb-' + reviewed.plan.monitor.replaceAll('-','') + '-'
    const resources = () => ({
      containers: docker('ps','-aq','--filter','label=io.packboat.plan=' + current.fingerprint),
      volumes: docker('volume','ls','-q','--filter','label=io.packboat.plan=' + current.fingerprint) })
    assert.deepEqual(resources(),{containers:'',volumes:''})
    await capture('review')
    await page.getByRole('link',{name:'View in Harbor'}).click()
    await page.getByRole('figure',{name:'Harbor construction preview'}).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('execution'),current.id)
    await capture('harbor')
    await page.getByRole('link',{name:'View in Workbench'}).click()
    await page.getByRole('button',{name:'Approve deployment'}).waitFor()
    assert.equal((await outsider.context.request.get(execution)).status(),404)
    assert.equal((await post(developer,execution + '/approve',current)).status(),403)
    assert.deepEqual(resources(),{containers:'',volumes:''})
    await writeFile(flag('binding-before'),'')
    await page.getByRole('button',{name:'Approve deployment'}).click()
    await page.getByRole('heading',{name:'Deployment progress'}).waitFor()
    await capture('progress')
    const failed = await until(async () => {const e = await get(execution); return e.status === 'Failed' && e},'Expected a recoverable binding failure')
    assert.equal(failed.steps.find(s => s.id === 'history').state,'Succeeded')
    assert.equal(failed.steps.find(s => s.id === 'monitor').state,'Blocked')
    assert.equal((await expect(await post(owner,execution + '/approve',current),202)).id,current.id)
    await page.getByRole('button',{name:'Reconcile and resume'}).waitFor()
    await capture('partial-failure')
    await unlink(flag('binding-before'))
    await writeFile(flag('connect-before'),'')
    await page.getByRole('button',{name:'Reconcile and resume'}).click()
    const beforeConnect = await until(async () => {const e = await get(execution); return e.status === 'Failed' && e.steps.find(s => s.id === 'monitor').state === 'Succeeded' && e},'Expected the monitor to run before its connection')
    assert.ok(beforeConnect.plan.actions.find(a => a.id === 'connect').dependsOn.includes('monitor'))
    const monitorReceipt = beforeConnect.steps.find(s => s.id === 'monitor')
    const stamp = () => docker('container','inspect','--format','{{.Id}} {{.Created}} {{.State.StartedAt}}',monitorReceipt.providerId)
    const originalStamp = stamp()
    const historyReceipt = beforeConnect.steps.find(s => s.id === 'history')
    const historySample = id => JSON.parse(docker('exec',monitorReceipt.providerId,'python','-IBc',
      "import sqlite3,json,sys;db=sqlite3.connect('file:/history/history.db?mode=ro',uri=True);print(json.dumps(db.execute('SELECT id,observed,status FROM samples WHERE id=?',(int(sys.argv[1]),)).fetchone()))",String(id)))
    const sample = await until(() => historySample(1),'Expected retained sample before connection')
    assert.equal(sample[2],503)
    assert.equal(attachments(),originalNetwork)
    await expect(await post(owner,berthApi + '/' + launch + '/stop'),202)
    await until(async () => (await get(berthApi)).run.status === 'Stopped','Application remained running')
    await unlink(flag('connect-before'))
    await page.getByRole('button',{name:'Reconcile and resume'}).click()
    const stopped = await until(async () => {const e = await get(execution); return e.status === 'Failed' && e.detail.includes('application is stopped') && e},'Expected a known final connection failure')
    assert.deepEqual(stopped.steps.find(s => s.id === 'monitor'),monitorReceipt)
    await page.getByText(stopped.detail,{exact:true}).first().waitFor()
    await capture('connection-failure')
    await restartWorker()
    await page.reload()
    await page.getByRole('button',{name:'Reconcile and resume'}).waitFor()
    assert.equal(stamp(),originalStamp)
    assert.deepEqual(historySample(1),sample)
    await expect(await post(owner,berthApi + '/' + launch + '/restart'),202)
    await until(async () => { const {run:again} = await get(berthApi); return again.status === 'Running' && again.containerId === run.containerId },'Reviewed application instance did not restart')
    const restartedNetwork = attachments()
    assert.deepEqual(networkIds(restartedNetwork),networkIds(originalNetwork))
    await writeFile(flag('connect-unacknowledged'),'')
    await page.getByRole('button',{name:'Reconcile and resume'}).click()
    const uncertain = await until(async () => {const e = await get(execution); return e.status === 'Uncertain' && e},'Expected lost provider acknowledgement')
    assert.equal(uncertain.steps.find(s => s.id === 'connect').state,'Uncertain')
    const relayId = docker('inspect','--format','{{.Id}}',monitor + 'connect')
    await restartWorker()
    await page.reload()
    await page.getByText('Uncertain',{exact:true}).first().waitFor()
    await capture('uncertain')
    await unlink(flag('connect-unacknowledged'))
    await page.getByRole('button',{name:'Reconcile and resume'}).click()
    const success = await until(async () => {const e = await get(execution); return e.status === 'Succeeded' && e.availability?.state === 'Up' && e},'Expected surviving execution and an actual healthy HTTP sample')
    assert.deepEqual(success.steps.find(s => s.id === 'history'),failed.steps.find(s => s.id === 'history'))
    assert.equal(success.steps.find(s => s.id === 'connect').providerId,relayId)
    assert.equal(success.steps.find(s => s.id === 'connect').attempts,uncertain.steps.find(s => s.id === 'connect').attempts)
    assert.deepEqual(success.steps.find(s => s.id === 'monitor'),monitorReceipt)
    assert.deepEqual(success.steps.find(s => s.id === 'history'),historyReceipt)
    assert.deepEqual(historySample(1),sample)
    assert.equal(stamp(),originalStamp)
    assert.equal(resources().containers.split('\n').length,2)
    assert.equal(resources().volumes.split('\n').length,2)
    assert.equal(attachments(),restartedNetwork)
    assert.equal(docker('inspect','--format','{{.HostConfig.NetworkMode}}',monitor + 'monitor'),'none')
    await page.getByRole('link',{name:'Inspect connected system'}).waitFor()
    await page.getByText('Up · HTTP 200',{exact:true}).waitFor()
    await capture('recovered')
    await page.getByRole('link',{name:'View in Harbor'}).click()
    await page.getByRole('button',{name:/Configured connection.*HTTP binding/}).waitFor()
    await page.getByText('Up · HTTP 200',{exact:true}).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('execution'),current.id)
    await capture('harbor-deployed')
    await page.getByRole('link',{name:'View in Workbench'}).click()
    await page.getByRole('link',{name:'Inspect connected system'}).waitFor()
    await page.setViewportSize({width:390,height:844})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    await capture('mobile')
    await page.getByRole('link',{name:'Inspect connected system'}).click()
    await page.getByRole('link',{name:'View monitoring deployment'}).waitFor()
    const mapReceipt = page.getByRole('region',{name:'Monitoring evidence'})
    await mapReceipt.getByText(current.id,{exact:true}).waitFor()
    await mapReceipt.getByText('Up · HTTP 200',{exact:true}).waitFor()
    await page.setViewportSize({width:1400,height:960})
    await capture('business-map')
    const inventory = await get(root)
    const placement = inventory.placements.find(p => p.monitoringExecutionId === current.id)
    assert.equal(placement.projectId,null)
    assert.equal(placement.id,reviewed.plan.monitor)
    assert.ok(inventory.relationships.some(e => e.kind === 'Observes' && e.source.id === placement.id && e.target.id === application))
    await page.getByRole('link',{name:'View monitoring deployment'}).click()
    await page.getByRole('heading',{name:'Action receipts'}).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('execution'),current.id)
    await expect(await post(owner,berthApi + '/' + launch + '/stop'),202)
    await until(async () => (await get(execution)).availability?.state === 'Down','Expected monitor to outlive its observed application',60000)
    assert.equal((await get(execution)).status,'Succeeded')
    const reconnection = await (await import('./monitoring-reconnection.mjs')).proveSameApplicationReconnection({
      get, execution, success, run, docker, until, capture, page,
      startSame: async () => expect(await post(owner,berthApi + '/' + launch + '/restart'),202),
      stopAndRemove: async () => {
        await expect(await post(owner,berthApi + '/' + launch + '/stop'),202)
        await until(async () => (await get(berthApi)).run.status === 'Stopped','Application remained running')
        await expect(await post(owner,berthApi + '/' + launch + '/remove'),202)
        await until(async () => (await get(berthApi)).run.status === 'Removed','Original application was not retired')
        activeLaunch = null
      },
      replace: async () => {
        const replacement = randomUUID()
        await deploy(replacement); activeLaunch = replacement
        return until(async () => { const {run:current} = await get(berthApi); return current.launch.id === replacement && current.status === 'Running' && current },'Replacement did not start')
      },
    })
    await writeFile(resolve(directory,'monitoring-receipt.json'),JSON.stringify({reconnection,id:success.id,fingerprint:success.fingerprint,plan:success.plan,steps:success.steps,availability:success.availability,reconciledMonitor:originalStamp,preservedSample:sample},null,2))
    console.log('Connected monitoring: scoped HTTP route, immutable reviews, owner approval, partial failure, lost acknowledgement, worker restart, retained receipts, real up/down and business map passed.')
  } finally {
    await page.close()
    // These names are scoped to this test's random placement. Only remove resources carrying this test's plan label.
    if (monitor && execution) {
      const expected = (await get(execution)).fingerprint
      for (const [type,key] of [['container','connect'],['container','monitor'],['volume','binding'],['volume','history']]) {
        const name = monitor + key
        const ids = docker(type,'ls',...(type === 'container' ? ['-a'] : []),'--filter','label=io.packboat.plan=' + expected,'--format','{{.Name' + (type === 'container' ? 's' : '') + '}}').split('\n')
        if (ids.includes(name)) docker(type,'rm',...(type === 'container' ? ['-f'] : []),name)
      }
    }
    if (activeLaunch) {
      await post(owner,berthApi + '/' + activeLaunch + '/stop')
      await until(async () => ['Stopped','Removed'].includes((await get(berthApi)).run.status),'Test application did not stop')
      await post(owner,berthApi + '/' + activeLaunch + '/remove')
      await until(async () => (await get(berthApi)).run.status === 'Removed','Test application did not retire')
    }
  }
}
