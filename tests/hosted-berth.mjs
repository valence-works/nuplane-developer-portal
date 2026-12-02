import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHostedTarget } from './hosted-target.mjs'

export async function proveHostedBerth(args) {
  const { owner, developer, outsider, portalUrl, baseImage, fixture, until, directory, waitStatus, localImages } = args
  const target = await createHostedTarget(args)
  const org = owner.project.organizationId
  const workspace = `${portalUrl}/api/orgs/${org}/workspace`
  const provisioning = workspace + '/registry-provisioning'
  const headers = actor => ({ 'X-CSRF': actor.csrfToken })
  const post = (actor, url, data = {}) => actor.context.request.post(url, { headers: headers(actor), data })
  async function json(response, expected = 200) {
    assert.equal(response.status(), expected, `Unexpected HTTP ${response.status()} for ${response.url()}`)
    return response.json()
  }
  const read = async url => json(await owner.context.request.get(url))
  const page = await owner.context.newPage()
  const memberPage = await developer.context.newPage()
  try {
    await fixture.configure(org, 'westus', target)
    await until(async () => (await read(provisioning)).connections.some(item => item.app === 'fixture-berth'), 'Hosted connection was not configured')
    const { id: registryId } = await json(await post(owner, provisioning, { connectionId: fixture.connectionId,
      name: 'Hosted fixture registry', registryName: 'pbhostedregistry' }), 202)
    const registry = status => until(async () => (await read(provisioning + '?resource=' + registryId)).operations.find(op => op.status === status),
      'Hosted registry did not reach ' + status)
    await registry('ReadyToApply')
    await json(await post(owner, provisioning + '/' + registryId + '/apply'), 202)
    const { resource } = await registry('Succeeded')
    const project = await json(await post(owner, workspace + '/projects', { name: 'Hosted fixture project',
      baseImageId: baseImage.id, registryId: resource.id, repository: 'nuplane/hosted-proof', shellSettings: (await read(workspace)).starterSettings }), 201)
    const projectApi = `${portalUrl}/api/orgs/${org}/projects/${project.id}`
    const actor = { ...owner, api: projectApi }
    const archive = await readFile(resolve(directory, 'Acme.Hello.0.1.0.nupkg'))
    const uploaded = await json(await owner.context.request.post(projectApi + '/packages', {
      headers: { ...headers(owner), 'Content-Type': 'application/octet-stream' }, data: archive,
    }))
    async function operation(path) {
      const queued = await json(await post(owner, projectApi + path), 202)
      return waitStatus(actor, queued.id, 'Succeeded')
    }
    const plan = await operation('/plans/' + uploaded.id)
    const build = await operation('/builds/' + plan.id)
    localImages.push('nuplane-local/candidate:' + build.id.replaceAll('-', ''))
    const publish = await operation('/publications/' + build.id)
    const { image, digest } = publish.result
    assert.match(digest, /^sha256:[0-9a-f]{64}$/)
    assert.equal(image, resource.address + '/nuplane/hosted-proof@' + digest)
    localImages.push(image, image.split('@')[0] + ':candidate-' + build.id.replaceAll('-', ''))
    target.allow(image)

    const api = projectApi + '/deployments'
    const cargo = portalUrl + '/?' + new URLSearchParams({ view: 'harbor-review', organization: org, project: project.id,
      facility: 'yard', publication: publish.id, digest })
    const scope = page.getByRole('complementary', { name: 'Hosted Berth', exact: true })
    const observation = scope.getByRole('region', { name: 'Provider observation' })
    const details = scope.getByRole('region', { name: 'Deployment operation' })
    const snapshot = () => read(api)
    const input = { connectionId: fixture.connectionId, publicationId: publish.id, image }
    const mutating = []
    page.on('request', request => {
      if (request.method() === 'POST' && request.url() === api) mutating.push(request.url())
    })
    async function clickPost(button, path, status) {
      const [response] = await Promise.all([
        page.waitForResponse(item => item.url() === api + path && item.request().method() === 'POST'), button.click(),
      ])
      return json(response, status)
    }
    async function openReview() {
      await page.goto(cargo)
      await page.getByRole('link', { name: 'Review hosted deployment', exact: true }).click()
      const review = await clickPost(scope.getByRole('button', { name: 'Review target and manifest' }), '/review', 200)
      assert.equal(review.connectionId, fixture.connectionId)
      assert.equal(review.publicationId, publish.id)
      assert.equal(review.image, image)
      assert.equal(review.digest, digest)
      assert.equal(review.target.app, 'fixture-berth')
      assert.equal(review.previousRevision, target.revision)
      assert.ok(review.ticket)
      return review
    }
    const finish = (id, status) => until(async () => (await snapshot()).operations.find(item => item.id === id && item.status === status),
      'Hosted operation did not reach ' + status, 35_000)

    const before = await snapshot()
    assert.equal(before.target.app, 'fixture-berth')
    assert.equal(before.observation.revision, target.revision)
    assert.equal(before.observation.image, args.initialImage)
    assert.equal(before.observation.state, 'Serving')
    assert.deepEqual(before.operations, [])
    assert.equal((await outsider.context.request.get(api)).status(), 404)
    assert.equal((await developer.context.request.get(api)).status(), 403)
    assert.equal((await post(developer, api + '/review', input)).status(), 403)
    assert.equal((await post(outsider, api + '/review', input)).status(), 404)
    assert.equal((await post(owner, api + '/review', { ...input, image: image.split('@')[0] + ':latest' })).status(), 409)
    await memberPage.goto(cargo)
    await memberPage.getByRole('region', { name: 'Cargo Yard', exact: true }).waitFor()
    assert.equal(await memberPage.getByRole('link', { name: 'Review hosted deployment' }).count(), 0)

    const obsolete = await openReview()
    assert.deepEqual(target.calls, [])
    assert.deepEqual(mutating, [])
    await target.externalRoll()
    assert.notEqual(obsolete.previousRevision, target.revision)
    assert.equal((await post(owner, api, obsolete)).status(), 409)
    assert.deepEqual((await snapshot()).operations, [])

    const review = await openReview()
    assert.equal((await post(developer, api, review)).status(), 403)
    assert.equal((await post(outsider, api, review)).status(), 404)
    assert.equal((await owner.context.request.post(api, { data: review })).status(), 400)
    assert.equal((await post(owner, api, { ...review, image: args.initialImage })).status(), 409)
    await page.setViewportSize({ width: 1440, height: 960 })
    const confirm = scope.getByRole('button', { name: 'Confirm hosted deployment' })
    await confirm.scrollIntoViewIfNeeded()
    await page.screenshot({ path: resolve(directory, 'hosted-berth-review.png') })
    const accepted = await clickPost(confirm, '', 202)
    const served = await finish(accepted.id, 'Succeeded')
    assert.equal(served.image, image)
    assert.equal(served.publicationId, publish.id)
    assert.equal(served.digest, digest)
    assert.equal(served.revision, target.revision)
    assert.equal(target.calls.length, 1)
    assert.equal(target.calls[0].operation, accepted.id)
    assert.equal((await json(await post(owner, api, review), 202)).id, accepted.id)
    const observed = (await snapshot()).observation
    assert.equal(observed.state, 'Serving')
    assert.equal(observed.health, 'Healthy')
    assert.equal(observed.image, image)
    assert.equal(observed.revision, served.revision)
    assert.equal(observed.endpoint, target.endpoint)
    assert.equal(observed.drift, false)
    const response = await target.readEndpoint(observed.endpoint)
    assert.deepEqual(response, { status: 200, revision: served.revision, body: 'Hello from the Nuplane developer portal.' })

    await observation.getByText(served.revision, { exact: true }).waitFor()
    await details.getByText(accepted.id, { exact: true }).waitFor()
    const endpointLink = observation.getByRole('link', { name: 'Open hosted endpoint' })
    assert.equal(await endpointLink.getAttribute('href'), target.endpoint)
    const appLink = scope.getByRole('link', { name: 'GET /demo/hello', exact: true })
    await appLink.waitFor()
    const appUrl = await appLink.getAttribute('href')
    assert.equal(appUrl, new URL('/demo/hello', observed.endpoint).href)
    assert.deepEqual(await target.readEndpoint(appUrl), response)
    const record = page.url()
    assert.equal(new URL(record).searchParams.get('operation'), accepted.id)
    await page.screenshot({ path: resolve(directory, 'hosted-berth-serving.png') })
    await page.reload()
    await observation.getByText(served.revision, { exact: true }).waitFor()
    const blueprintResponse = projectApi + '/publications/' + publish.id + '/blueprint?deployment=' + accepted.id
    assert.deepEqual((await read(blueprintResponse)).deployment, { id: accepted.id, status: 'Succeeded', revision: served.revision })
    assert.equal((await developer.context.request.get(blueprintResponse)).status(), 403)
    assert.equal((await outsider.context.request.get(blueprintResponse)).status(), 404)
    assert.equal((await owner.context.request.get(blueprintResponse.replace(project.id, owner.project.id))).status(), 404)
    assert.equal((await owner.context.request.get(blueprintResponse.replace(publish.id, randomUUID()))).status(), 404)
    const otherBlueprint = args.initialProjectApi + '/publications/' + args.initialPublication + '/blueprint'
    assert.equal((await read(otherBlueprint)).publicationId, args.initialPublication)
    assert.equal((await owner.context.request.get(otherBlueprint + '?deployment=' + accepted.id)).status(), 404)
    const blueprintWrites = []
    const watchWrites = request => {
      if (request.url().startsWith(portalUrl + '/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method()))
        blueprintWrites.push(request.url())
    }
    page.on('request', watchWrites)
    await scope.getByRole('link', { name: 'Open Blueprint' }).click()
    const trace = new URL(page.url()).searchParams
    assert.equal(trace.get('view'), 'blueprint')
    assert.equal(trace.get('operation'), publish.id)
    assert.equal(trace.get('deployment'), accepted.id)
    const receipt = page.getByRole('complementary', { name: 'Hosted deployment inspector' })
    await receipt.getByText(served.revision, { exact: true }).waitFor()
    await receipt.getByText(accepted.id, { exact: true }).waitFor()
    await receipt.getByRole('link', { name: 'Inspect hosted Berth' }).click()
    await details.getByText(accepted.id, { exact: true }).waitFor()
    page.off('request', watchWrites)
    assert.deepEqual(blueprintWrites, [])
    await page.goto(cargo)
    await page.goto(record)
    await details.getByText(accepted.id, { exact: true }).waitFor()
    assert.equal(target.calls.length, 1)
    assert.deepEqual(mutating, [api])
    assert.equal((await snapshot()).operations.length, 1)

    target.setOffline(true)
    assert.equal((await snapshot()).observation.state, 'Unavailable')
    assert.ok(!(await snapshot()).observation.canReview)
    await page.reload()
    await details.getByText(accepted.id, { exact: true }).waitFor()
    assert.equal(await observation.getByRole('link', { name: 'Open hosted endpoint' }).count(), 0)
    target.setOffline(false)

    await target.externalRoll()
    assert.equal((await snapshot()).observation.drift, true)
    await openReview()
    target.rejectNext()
    const failed = await clickPost(confirm, '', 202)
    assert.ok((await finish(failed.id, 'Failed')).error)
    assert.equal(target.calls.length, 2)
    assert.equal((await snapshot()).observation.image, args.initialImage)
    await details.getByText(failed.id, { exact: true }).waitFor()
    await details.getByText('The controlled hosted target rejected the deployment.', { exact: true }).waitFor()
    await target.failRevision()
    const unhealthy = (await snapshot()).observation
    assert.equal(unhealthy.state, 'NotReady')
    assert.equal(unhealthy.canReview, true)
    assert.equal(unhealthy.endpoint, null)
    const recovery = await openReview()
    await scope.getByText('Failed revision to replace', { exact: true }).waitFor()
    await target.failRevision()
    assert.equal((await post(owner, api, recovery)).status(), 409)
    assert.equal(target.calls.length, 2)
    await openReview()
    const replacement = await clickPost(confirm, '', 202)
    const recovered = await finish(replacement.id, 'Succeeded')
    assert.equal(recovered.revision, target.revision)
    assert.equal((await snapshot()).observation.state, 'Serving')
    await scope.getByRole('link', { name: 'GET /demo/hello', exact: true }).waitFor()
    assert.equal((await target.readEndpoint(appUrl)).revision, recovered.revision)
    assert.equal(target.calls.length, 3)
    console.log('Hosted Berth: signed target review, rejected changed revision, owner-only apply, exact served digest over TLS, drift, provider error and read-only recovery passed.')
  } finally {
    await page.close()
    await memberPage.close()
    await target.close()
  }
}
