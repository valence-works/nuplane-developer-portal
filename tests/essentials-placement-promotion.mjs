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
  const { owner, other, portalUrl, docker, until, containers, volumes, directory } = fixture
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
  const snapshot = name => page.screenshot({path:resolve(directory, name + '.png'), animations:'disabled'})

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
    if (other) assert.equal((await other.context.request.get(descriptor)).status(), 404)
    const initial = await get(descriptor)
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
    await page.getByLabel('Deployment name',{exact:true}).fill('Elsa Essentials Staging')
    await page.getByRole('button', {name:'Review Elsa Essentials Development deployment',exact:true}).click()
    const reviewed = page.getByRole('complementary', {name:'Review Elsa Essentials Development deployment inspector'})
    await reviewed.getByText(initial.targetId, {exact:true}).waitFor()
    await reviewed.evaluate(element => { element.scrollTop = 0 })
    await snapshot('essentials-staging-reviewed')
    const confirmation = page.waitForRequest(request => request.url() === root + '/berth' && request.method() === 'POST')
    await reviewed.getByRole('button', {name:'Confirm Elsa Essentials Development deployment',exact:true}).click()
    const accepted = (await confirmation).postDataJSON()
    const binding = accepted.review.template
    const container = 'packboat-' + compact(org) + '-' + compact(initial.slotId) + '-' + compact(accepted.id)
    containers.unshift(container)
    volumes.push({name:binding.volumeName,id:binding.volumeId,org,template,slot:initial.slotId})
    assert.equal(binding.placement.id, placement)
    assert.equal(binding.placement.environmentId, stage)
    assert.equal(binding.placement.environmentName, 'Staging')
    assert.equal(binding.placement.targetId, initial.targetId)
    assert.equal(binding.storageState, 'New')
    assert.notEqual(binding.volumeId, dev.volume.id)
    assert.equal(accepted.review.digest, dev.image.digest)
    assert.equal(accepted.review.sourceDigest, dev.image.sourceDigest)
    const running = await until(async () => {
      const {run} = await get(root + '/berth')
      if (run?.status === 'Failed') throw Error(run.error)
      return run?.status === 'Running' && run.readiness === 'Healthy' ? run : null
    }, 'The scoped Staging launch did not become ready', 120000)
    assert.equal(running.launch.id, accepted.id)
    assert.equal(docker('inspect','--format','{{.ImageManifestDescriptor.Digest}}',container),dev.image.digest)
    const stageEndpoint = 'http://127.0.0.1:' + running.hostPort
    const ready = await getElsa(stageEndpoint,'/health/ready')
    const readyAt = new Date().toISOString()
    assert.equal(ready.status,'ready')
    await page.getByRole('button',{name:'Link deployment to placement',exact:true}).click()
    await page.getByText('Deployment linked',{exact:true}).waitFor()
    await page.getByRole('heading',{name:'Staging placement',exact:true}).waitFor()
    const placed = (await get(orgApi + '/system')).placements.find(row => row.id === placement)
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
    await login(stageEndpoint)
    assert.equal((await context.request.get(stageEndpoint + instance(repeatId))).status(),404)
    const receipt = {
      status:'passed', logicalService:dev.service, organization:org, sourceMatchedProcessEnvironment:'Development',
      configuration:dev.configuration, image:dev.image, workflowContentSha256:contentSha256, semanticVersion:original.version,
      development:{...dev, slot:organizationSlot},
      staging:{environmentId:stage, placement, slot:initial.slotId, target:initial.targetId, volume:binding.volumeId, volumeName:binding.volumeName,
        launch:accepted.id, containerId:running.containerId, readiness:{observedAt:readyAt,...ready}, workflowVersion:stageVersion, artifactId:published.artifactId,
        execution, state:stagedResult.status, expectedOutput:expected, actualOutput:stagedOutput, completedObservedAt:stagedAt},
      developmentAfterStaging:{observedAt:new Date().toISOString(), launch:dev.replacement.id, execution:repeatId,
        state:repeatedResult.status, priorExecution:dev.workflow.execution, priorExecutionStatus:dev.workflow.status,
        expectedOutput:expected, actualOutput:repeatedOutput },
      isolation:{legacyTicketReplay:409, otherPlacementTicketReplay:409, staleEnvironmentReview:409, foreignExecutions:404}
    }
    await writeFile(resolve(directory,'essentials-placement-promotion.json'),JSON.stringify(receipt,null,2) + '\n')
    await snapshot('essentials-staging-linked')
    console.log('Essentials placement: Staging ran the same versioned workflow content and Development retained its prior execution.')
  } finally {
    await context.close()
    await page.close()
  }
}
