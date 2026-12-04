import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { proveEssentialsDevelopment } from './essentials-development.mjs'

const template = 'elsa-essentials-development'
const terminal = status => ['Completed', 'Finished'].includes(status)
const compact = id => id.replaceAll('-', '')
const organizationSlot = '00000000-0000-0000-0000-000000000000'

export async function proveEssentialsPlacementPromotion(fixture) {
  const { owner, reader, other, portalUrl, docker, until, containers, volumes, directory } = fixture
  const baseline = await proveEssentialsDevelopment(fixture)
  const dev = baseline.receipt
  const org = dev.organization
  const orgApi = portalUrl + '/api/orgs/' + org
  const stage = randomUUID()
  const placement = randomUUID()
  const control = randomUUID()
  const otherService = randomUUID()
  const runtime = id => orgApi + '/runtime/placements/' + id
  const root = runtime(placement)
  const descriptor = root + '/templates/' + template
  const headers = { 'X-CSRF': owner.csrfToken }
  const api = owner.context.request
  const get = async url => expect(await api.get(url))
  const put = async (path, data, status) => expect(await api.put(orgApi + '/system/' + path, { data, headers }), status)
  const context = await owner.context.browser().newContext()
  const page = await owner.context.newPage()
  async function snapshot(name) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.screenshot({path:resolve(directory, name + '.png'), animations:'disabled'})
  }
  async function snapshotMobilePage(name) {
    const viewport = page.viewportSize()
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.setViewportSize({width:viewport.width,height})
    try {
      await page.evaluate(() => window.scrollTo(0,0))
      await snapshot(name)
    } finally { await page.setViewportSize(viewport) }
  }

  async function expect(response, status = 200) {
    assert.equal(response.status(), status, new URL(response.url()).pathname)
    return response.json()
  }

  async function login(endpoint) {
    await context.clearCookies()
    const result = await expect(await context.request.post(endpoint + '/_elsa/identity/login', {
      data: {username:'admin', password:process.env.ELSA_ESSENTIALS_SMOKE_PASSWORD}
    }))
    assert.equal(result.status, 'authenticated')
  }

  async function postElsa(endpoint, path, data) {
    const response = await context.request.post(endpoint + path, {data})
    assert.ok(response.ok(), path + ' returned HTTP ' + response.status())
    return response.json()
  }

  const getElsa = async (endpoint, path) => expect(await context.request.get(endpoint + path))
  const instance = id => '/runtime/workflows/instances/' + id
  const version = id => '/design/workflows/versions/' + id
  async function completed(endpoint, id) {
    return until(async () => {
      const row = (await getElsa(endpoint, instance(id))).instance
      assert.ok(!['Faulted', 'Cancelled'].includes(row.status))
      return terminal(row.status) ? row : null
    }, 'The stock workflow did not complete', 30000)
  }

  async function berth(status, launch) {
    return until(async () => {
      const {run} = await get(root + '/berth')
      if (run?.status === 'Failed') throw Error(run.error)
      return run?.status === status && (!launch || run.launch.id === launch) && (status !== 'Running' || run.readiness === 'Healthy') ? run : null
    }, 'The scoped Staging launch did not reach ' + status, 120000)
  }

  async function command(launch, action, status) {
    await expect(await api.post(root + '/berth/' + launch + '/' + action, {headers}), 202)
    return berth(status, launch)
  }

  async function readPlacement(id) {
    return (await get(orgApi + '/system')).placements.find(row => row.id === id)
  }

  async function review(info) {
    const requested = { id:randomUUID(), name:'Elsa Essentials Staging', version:info.version, contractDigest:info.contractDigest }
    const reviewed = await expect(await api.post(descriptor + '/review', {headers, data:requested}))
    return { ...requested, review:reviewed, containerPort:info.containerPort, appPath:info.appPath }
  }

  try {
    await page.setViewportSize({width:1440,height:980})
    await page.goto(portalUrl + '/?' + new URLSearchParams({ view:'deployments', organization:org, placement:dev.replacement.placement.id }))
    const legacy = page.getByRole('link',{name:'Inspect recorded organization launch',exact:true})
    await legacy.waitFor()
    const legacyHistory = new URL(await legacy.getAttribute('href'), portalUrl)
    assert.equal(legacyHistory.searchParams.get('launch'),dev.replacement.id)
    assert.equal(legacyHistory.searchParams.get('placement'),null)
    await put('environments/' + stage, {name:'Staging', expectedRevision:0}, 201)
    await put('services/' + otherService, {name:'Review isolation control', expectedRevision:0}, 201)
    const inputs = serviceId => ({ serviceId, environmentId:stage, projectId:null, hostedDeploymentId:null, expectedRevision:0 })
    await put('placements/' + placement, inputs(dev.service), 201)
    await put('placements/' + control, inputs(otherService), 201)
    const localLaunchId = dev.replacement.id
    const target = dev.replacement.placement.target
    const [duplicate,monitorDuplicate] = await Promise.all([
      put('placements/' + control, { ...inputs(otherService), localLaunchId, target, expectedRevision:1 }, 409),
      api.put(orgApi + '/system/monitoring/placements/' + control + '/binding', {
        headers, data:{target,launch:localLaunchId,placementRevision:1,environmentRevision:1},
      }).then(response => expect(response,409)),
    ])
    assert.match(duplicate.error, /already linked to another active placement/i)
    assert.match(monitorDuplicate.error, /already linked to another active placement/i)
    const legacyMonitor = await get(orgApi + '/system/monitoring/options?application=' + dev.replacement.placement.id)
    assert.equal(legacyMonitor.launch,localLaunchId)
    assert.equal(legacyMonitor.bound,true)
    if (other) assert.equal((await other.context.request.get(descriptor)).status(), 404)
    assert.equal((await expect(await reader.context.request.get(descriptor))).canManage,false)
    assert.equal((await reader.context.request.post(descriptor + '/review', {
      headers:{'X-CSRF':reader.csrfToken}, data:{id:randomUUID(),name:'Read-only control'},
    })).status(),403)
    const initial = await get(descriptor)
    await reader.page.goto(portalUrl + '/?' + new URLSearchParams({view:'deployments',organization:org,placement,template}))
    const readerReview = reader.page.getByRole('button',{name:'Review deployment to Staging',exact:true})
    await readerReview.waitFor()
    assert.equal(await readerReview.isDisabled(),true)
    await reader.page.getByText('Your access permits inspection of this template.',{exact:true}).waitFor()
    assert.equal(initial.environment, 'Staging')
    assert.equal(initial.storageState, 'New')
    assert.equal(initial.contractDigest, dev.configuration.contractDigest)
    assert.notEqual(initial.targetId, dev.replacement.placement.target)
    assert.notEqual(initial.slotId, organizationSlot)
    assert.notEqual(initial.volumeName, dev.volume.name)
    const stale = await review(initial)
    for (const endpoint of [orgApi + '/runtime/berth', runtime(control) + '/berth'])
      assert.equal((await api.post(endpoint, {headers, data:stale})).status(), 409)
    await put('environments/' + stage, {name:'Staging review control', expectedRevision:1}, 200)
    assert.equal((await api.post(root + '/berth', {headers, data:stale})).status(), 409)
    await put('environments/' + stage, {name:'Staging', expectedRevision:2}, 200)
    assert.equal((await get(runtime(control) + '/berth')).run, null)
    assert.equal((await get(root + '/berth')).run, null)

    await page.goto(portalUrl + '/?' + new URLSearchParams({view:'environments', organization:org}))
    await page.getByRole('link', {name:'Open environment Staging',exact:true}).click()
    const inspector = page.getByRole('complementary', {name:'Dependency inspector'})
    await inspector.getByRole('link', {name:'Elsa Essentials · Staging',exact:true}).click()
    const reviewLink = inspector.getByRole('link', {name:'Review Essentials deployment',exact:true})
    await reviewLink.focus()
    await reviewLink.press('Enter')
    const reviewed = page.getByRole('region', {name:'Placement deployment review',exact:true})
    const receiptPanel = page.getByRole('region', {name:'Placement deployment receipt',exact:true})
    await reviewed.getByRole('button',{name:'Back to placement deployment',exact:true}).click()
    await receiptPanel.getByRole('link',{name:'Review Essentials template',exact:true}).waitFor()
    assert.equal((await get(root + '/berth')).run,null)
    assert.equal((await readPlacement(placement)).localLaunchId,null)
    await receiptPanel.getByRole('link',{name:'Review Essentials template',exact:true}).press('Enter')
    const field = page.getByLabel('Deployment name',{exact:true})
    await field.fill('Elsa Essentials Staging')
    const openReview = page.getByRole('button', {name:'Review deployment to Staging',exact:true})
    await openReview.focus()
    await openReview.press('Enter')
    const reviewHeading = reviewed.getByRole('heading',{name:'Review deployment to Staging',exact:true})
    const confirmButton = reviewed.getByRole('button',{name:'Confirm deployment to Staging',exact:true})
    await reviewed.getByText(initial.targetId,{exact:true}).waitFor()
    await reviewed.getByText(initial.engineId,{exact:true}).waitFor()
    await reviewed.getByText('Elsa Essentials',{exact:true}).waitFor()
    assert.equal(await reviewHeading.evaluate(heading => heading === document.activeElement),true)
    assert.equal(await page.getByRole('region',{name:'Organization deployment harbor',exact:true}).count(),0)
    await put('environments/' + stage,{name:'Staging review control',expectedRevision:3},200)
    await put('environments/' + stage,{name:'Staging',expectedRevision:4},200)
    await confirmButton.click()
    await reviewed.getByRole('alert').filter({hasText:'reviewed placement or environment changed'}).waitFor()
    await reviewed.getByRole('button',{name:'Edit inputs',exact:true}).click()
    assert.equal(await field.inputValue(),'Elsa Essentials Staging')
    await openReview.click()
    await confirmButton.waitFor()
    assert.equal(await reviewed.getByRole('alert').count(),0)
    await page.setViewportSize({width:320,height:780})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    await reviewHeading.scrollIntoViewIfNeeded()
    await snapshotMobilePage('essentials-staging-review-mobile')
    await page.setViewportSize({width:1440,height:980})
    await page.evaluate(() => window.scrollTo(0,0))
    await snapshot('essentials-staging-reviewed')
    await confirmButton.focus()
    await confirmButton.press('Tab')
    assert.equal(await reviewed.getByRole('button',{name:'Edit inputs',exact:true}).evaluate(button => document.activeElement === button),true)
    await confirmButton.scrollIntoViewIfNeeded()
    await snapshot('essentials-staging-volume-review')
    const confirmation = page.waitForRequest(request => request.url() === root + '/berth' && request.method() === 'POST')
    await confirmButton.focus()
    await confirmButton.press('Enter')
    const accepted = (await confirmation).postDataJSON()
    const receiptHeading = receiptPanel.getByRole('heading',{level:1})
    await receiptHeading.waitFor()
    assert.equal(await receiptHeading.evaluate(heading => heading === document.activeElement),true)
    const binding = accepted.review.template
    const container = 'packboat-' + compact(org) + '-' + compact(initial.slotId) + '-' + compact(accepted.id)
    containers.unshift(container)
    volumes.push({name:binding.volumeName,id:binding.volumeId,org,template,slot:initial.slotId})
    assert.equal(binding.placement.id, placement)
    assert.equal(binding.placement.environmentId, stage)
    assert.equal(binding.placement.environmentName, 'Staging')
    assert.equal(binding.placement.serviceName, 'Elsa Essentials')
    assert.equal(binding.placement.targetId, initial.targetId)
    assert.equal(binding.storageState, 'New')
    assert.notEqual(binding.volumeId, dev.volume.id)
    assert.equal(accepted.review.digest, dev.image.digest)
    assert.equal(accepted.review.sourceDigest, dev.image.sourceDigest)
    const running = await berth('Running',accepted.id)
    assert.equal(running.launch.id, accepted.id)
    assert.equal(docker('inspect','--format','{{.ImageManifestDescriptor.Digest}}',container),dev.image.digest)
    const stageEndpoint = 'http://127.0.0.1:' + running.hostPort
    const ready = await getElsa(stageEndpoint,'/health/ready')
    const readyAt = new Date().toISOString()
    assert.equal(ready.status,'ready')
    async function verifySourceGuard() {
      const saved = await readPlacement(placement)
      const response = await put('placements/' + placement, {...inputs(dev.service), projectId:owner.project.id, expectedRevision:saved.revision}, 409)
      assert.match(response.error,/owns a template deployment/)
      assert.equal((await readPlacement(placement)).localLaunchId,saved.localLaunchId)
    }
    await verifySourceGuard()
    const deniedMonitoring = await expect(await api.put(orgApi + '/system/monitoring/placements/' + placement + '/binding', {
      headers, data:{target,launch:localLaunchId,placementRevision:1,environmentRevision:5},
    }),409)
    assert.match(deniedMonitoring.error,/unavailable for placement-scoped/)
    const previewPage = await owner.context.newPage()
    try {
      await previewPage.goto(portalUrl + '/?' + new URLSearchParams({view:'deployment-preview',organization:org,previewEnv:stage,previewApplication:placement}))
      await previewPage.getByRole('alert').filter({hasText:deniedMonitoring.error}).waitFor()
      assert.equal(await previewPage.getByRole('button',{name:'Use this running application',exact:true}).count(),0)
    } finally { await previewPage.close() }
    const linkButton = page.getByRole('button',{name:'Link deployment to placement',exact:true})
    const linkPath = orgApi + '/system/placements/' + placement
    await page.route(linkPath, route => route.fulfill({status:503,json:{error:'The placement could not be saved. Try again.'}}), {times:1})
    const refetch = page.waitForResponse(response => response.url() === descriptor && response.ok())
    await linkButton.click()
    await page.getByRole('alert').filter({hasText:'The placement could not be saved.'}).waitFor()
    await refetch
    assert.equal((await readPlacement(placement)).localLaunchId,null)
    await linkButton.click()
    await page.getByText('Deployment linked',{exact:true}).waitFor()
    await page.getByRole('heading',{name:'Staging placement',exact:true}).waitFor()
    await page.getByText('Application HTTP readiness · Healthy',{exact:true}).waitFor()
    await page.getByText(/^Container health: /).waitFor()
    const placed = await readPlacement(placement)
    await verifySourceGuard()
    assert.equal((await api.post(root + '/berth',{headers,data:accepted})).status(),202)
    await page.evaluate(() => window.scrollTo(0,0))
    await snapshot('essentials-staging-linked')
    await page.setViewportSize({width:320,height:780})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    await snapshotMobilePage('essentials-staging-linked-mobile')
    await page.setViewportSize({width:1440,height:980})
    const launchLink = receiptPanel.getByRole('link',{name:accepted.id,exact:true})
    const launchHref = await launchLink.getAttribute('href')
    assert.equal(new URL(launchHref, portalUrl).searchParams.get('placement'),placement)
    await launchLink.press('Enter')
    const historyPanel = receiptPanel.getByRole('region',{name:'Launch history',exact:true})
    await historyPanel.getByRole('heading',{name:'Launch record',exact:true}).waitFor()
    assert.equal(await receiptHeading.evaluate(heading => heading === document.activeElement),true)
    await page.reload()
    await historyPanel.getByRole('heading',{name:'Launch record',exact:true}).waitFor()
    await historyPanel.getByText(accepted.id,{exact:true}).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('launch'),accepted.id)
    await page.goBack()
    await launchLink.waitFor()
    assert.equal(new URL(page.url()).searchParams.get('launch'),null)
    await receiptPanel.getByRole('button',{name:'View logs',exact:true}).press('Enter')
    const logsTab = receiptPanel.getByRole('button',{name:'Logs',exact:true})
    assert.equal(await logsTab.evaluate(button => button === document.activeElement),true)
    await receiptPanel.getByRole('heading',{name:'Container output',exact:true}).waitFor()
    await receiptPanel.getByRole('button',{name:'Overview',exact:true}).click()
    assert.equal(placed.localLaunchId, accepted.id)
    assert.equal(placed.environmentId, stage)
    const direct = await get(orgApi + '/system/direct-source?placement=' + placement)
    assert.equal(direct.launch,accepted.id)
    assert.equal(direct.target,initial.targetId)
    const controlRun = await get(runtime(control) + '/berth')
    assert.equal(controlRun.run, null)
    assert.equal((await api.get(runtime(control) + '/berth/launches/' + accepted.id)).status(),404)

    await login(baseline.endpoint)
    const original = await getElsa(baseline.endpoint, version(dev.workflow.version))
    await login(stageEndpoint)
    assert.equal((await context.request.get(stageEndpoint + instance(dev.workflow.execution))).status(),404)
    const authoring = {name:dev.workflow.output, state:original.state}
    assert.ok(authoring.state?.rootActivity)
    const contentSha256 = 'sha256:' + createHash('sha256').update(JSON.stringify(authoring)).digest('hex')
    const submit = await postElsa(stageEndpoint,'/design/workflows/definitions/submit',authoring)
    const stageVersion = submit.version.id
    const staged = await getElsa(stageEndpoint,version(stageVersion))
    assert.deepEqual(staged.state,original.state)
    assert.equal(staged.version,original.version)
    const published = await postElsa(stageEndpoint,'/publishing/workflows/' + stageVersion + '/publish',{})
    const trigger = '/runtime/workflows/executables/'
    const stageRun = await postElsa(stageEndpoint,trigger + published.artifactId + '/execute',{sourceReferenceId:published.sourceReferenceId})
    const execution = stageRun.workflowExecutionId
    const stagedResult = await completed(stageEndpoint,execution)
    const expected = dev.workflow.output
    const stagedOutput = docker('logs',container).split(/\r?\n/).find(line => line === expected)
    assert.equal(stagedOutput,expected)
    assert.equal(stagedResult.incidentCount,0)
    const stagedAt = new Date().toISOString()

    await command(accepted.id,'stop','Stopped')
    const stoppedAt = new Date().toISOString()
    const restarted = await command(accepted.id,'restart','Running')
    const restartedAt = new Date().toISOString()
    assert.equal(restarted.containerId,running.containerId)
    const restartedEndpoint = 'http://127.0.0.1:' + restarted.hostPort
    await login(restartedEndpoint)
    assert.equal((await getElsa(restartedEndpoint,instance(execution))).instance.status,stagedResult.status)
    await command(accepted.id,'stop','Stopped')
    await command(accepted.id,'remove','Removed')
    const retained = await get(descriptor)
    assert.equal(retained.volumeName,binding.volumeName)
    assert.equal(retained.storageState,'Retained')
    const replacement = await review(retained)
    assert.equal(replacement.review.template.volumeId,binding.volumeId)
    const replacementName = 'packboat-' + compact(org) + '-' + compact(initial.slotId) + '-' + compact(replacement.id)
    containers.unshift(replacementName)
    await expect(await api.post(root + '/berth',{headers,data:replacement}),202)
    const replaced = await berth('Running',replacement.id)
    assert.notEqual(replaced.containerId,running.containerId)
    assert.equal(docker('inspect','--format','{{.ImageManifestDescriptor.Digest}}',replacementName),dev.image.digest)
    const replacementEndpoint = 'http://127.0.0.1:' + replaced.hostPort
    const replacementReady = await getElsa(replacementEndpoint,'/health/ready')
    const replacementAt = new Date().toISOString()
    assert.equal(replacementReady.status,'ready')
    await login(replacementEndpoint)
    assert.equal((await getElsa(replacementEndpoint,instance(execution))).instance.status,stagedResult.status)
    const replaceUrl = portalUrl + '/?' + new URLSearchParams({view:'deployments',organization:org,placement})
    await page.goto(replaceUrl)
    await page.getByRole('heading',{name:'Elsa Essentials Staging',exact:true}).waitFor()
    await linkButton.click()
    await page.getByText('Deployment linked',{exact:true}).waitFor()
    assert.equal((await readPlacement(placement)).localLaunchId,replacement.id)
    await page.getByRole('button',{name:'Config',exact:true}).click()
    await page.getByText(binding.volumeName,{exact:true}).waitFor()
    await page.getByText('Retained',{exact:true}).scrollIntoViewIfNeeded()
    await snapshot('essentials-staging-replacement')

    await login(baseline.endpoint)
    const devParent = await get(orgApi + '/runtime/berth')
    assert.equal(devParent.run.containerId,dev.replacement.containerId)
    assert.equal((await context.request.get(baseline.endpoint + instance(execution))).status(),404)
    assert.equal((await getElsa(baseline.endpoint,instance(dev.workflow.execution))).instance.status,dev.workflow.status)
    const repeated = await postElsa(baseline.endpoint,trigger + dev.workflow.artifactId + '/execute',{sourceReferenceId:baseline.sourceReferenceId})
    const repeatId = repeated.workflowExecutionId
    assert.notEqual(repeatId,dev.workflow.execution)
    const repeatedResult = await completed(baseline.endpoint,repeatId)
    assert.equal(repeatedResult.incidentCount,0)
    const devContainer = 'packboat-' + compact(org) + '-' + compact(organizationSlot) + '-' + compact(dev.replacement.id)
    const repeatedOutput = docker('logs',devContainer).split(/\r?\n/).find(line => line === expected)
    assert.equal(repeatedOutput,expected)
    await login(replacementEndpoint)
    assert.equal((await context.request.get(replacementEndpoint + instance(repeatId))).status(),404)
    const receipt = {
      status:'passed', logicalService:dev.service, organization:org, sourceMatchedProcessEnvironment:'Development',
      configuration:dev.configuration, image:dev.image, workflowContentSha256:contentSha256, semanticVersion:original.version,
      development:{...dev, slot:organizationSlot},
      staging:{environmentId:stage, placement, slot:initial.slotId, target:initial.targetId, volume:binding.volumeId, volumeName:binding.volumeName,
        launch:accepted.id, containerId:running.containerId, readiness:{observedAt:readyAt,...ready}, workflowVersion:stageVersion, artifactId:published.artifactId,
        execution, state:stagedResult.status, expectedOutput:expected, actualOutput:stagedOutput, completedObservedAt:stagedAt,
        restart:{stoppedAt,restartedAt,containerId:restarted.containerId,executionRead:execution},
        replacement:{launch:replacement.id,containerId:replaced.containerId,volume:binding.volumeId,volumeName:binding.volumeName,
          readiness:{observedAt:replacementAt,...replacementReady},executionRead:execution,state:stagedResult.status}},
      developmentAfterStaging:{observedAt:new Date().toISOString(), launch:dev.replacement.id, execution:repeatId,
        state:repeatedResult.status, priorExecution:dev.workflow.execution, priorExecutionStatus:dev.workflow.status,
        expectedOutput:expected, actualOutput:repeatedOutput },
      isolation:{legacyTicketReplay:409,otherPlacementTicketReplay:409,staleEnvironmentReview:409,foreignExecutions:404,
        duplicateAssociation:409,sourceReassignment:409,scopedMonitoring:409,memberReview:403}
    }
    await writeFile(resolve(directory,'essentials-placement-promotion.json'),JSON.stringify(receipt,null,2) + '\n')
    console.log('Essentials placement: Staging ran the same versioned workflow content and Development retained its prior execution.')
  } finally {
    await context.close()
    await page.close()
  }
}
