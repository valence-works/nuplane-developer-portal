import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export async function proveHostedRegistration({ owner, developer, outsider, portalUrl, project, projectApi, target, registryId, fixture, directory, until }) {
  const org = owner.project.organizationId
  const inventory = projectApi + '/deployments'
  const path = inventory + '/registration'
  const request = (actor, url, data) => actor.context.request.post(url, { data, headers: { 'X-CSRF': actor.csrfToken } })
  const read = async () => {
    const response = await owner.context.request.get(inventory)
    assert.equal(response.status(), 200)
    return response.json()
  }
  const initial = await read()
  assert.equal(initial.registration, null)
  assert.equal(initial.registry.provisioningOperationId, registryId)
  assert.equal(initial.observation.canRegister, true)
  const expectedOperations = initial.operations
  const deploymentCount = target.calls.length
  const provisioningCalls = await readFile(fixture.callsFile, 'utf8')
  const page = await owner.context.newPage()
  const scope = page.getByRole('region', { name: 'Existing provider resource' })
  const review = scope.getByRole('region', { name: 'Registration review' })
  const reviewButton = scope.getByRole('button', { name: 'Review resource registration' })
  const confirm = review.getByRole('button', { name: 'Confirm local registration' })
  const confirmationPosts = []
  page.on('request', req => {
    if (req.method() === 'POST' && req.url() === path) confirmationPosts.push(req.url())
  })
  const route = portalUrl + '/?' + new URLSearchParams({ view: 'releases', organization: org, project: project.id })
  async function click(button, url, expected) {
    const [response] = await Promise.all([page.waitForResponse(item => item.url() === url && item.request().method() === 'POST'), button.click()])
    assert.equal(response.status(), expected, await response.text())
    return response.json()
  }
  try {
    await page.goto(route)
    await scope.getByText('Discovered through provider observation', { exact: true }).waitFor()
    await scope.getByText(/Packboat-provisioned registry/).waitFor()
    await click(reviewButton, path + '/review', 200)
    await review.getByRole('button', { name: 'Cancel registration' }).click()
    assert.equal((await read()).registration, null)
    assert.deepEqual(confirmationPosts, [])
    const original = await click(reviewButton, path + '/review', 200)
    assert.equal(original.target.resourceId, initial.target.resourceId)
    assert.equal(original.organizationId, org)
    for (const [actor, expected] of [[developer, 403], [outsider, 404]]) {
      assert.equal((await request(actor, path + '/review')).status(), expected)
      assert.equal((await request(actor, path, original)).status(), expected)
    }
    assert.equal((await owner.context.request.post(path, { data: original })).status(), 400)
    assert.equal((await request(owner, path.replace(project.id, owner.project.id), original)).status(), 409)
    assert.equal((await request(owner, path, { ...original, target: { ...original.target, app: 'another' } })).status(), 409)
    target.stopFixtureDeployment()
    await click(confirm, path, 409)
    await scope.getByRole('alert').filter({ hasText: /changed after review/ }).waitFor()
    const stopped = await read()
    assert.equal(stopped.registration, null)
    assert.equal(stopped.observation.revision, null)
    assert.equal(stopped.observation.canReview, false)
    assert.equal(stopped.observation.canRegister, true)

    const current = await click(reviewButton, path + '/review', 200)
    target.setOffline(true)
    assert.equal((await request(owner, path, current)).status(), 409)
    assert.equal((await request(owner, path + '/review')).status(), 409)
    assert.equal((await read()).registration, null)
    target.setOffline(false)

    // Revoke the grant while the original authorized provider response is in flight.
    const holding = target.holdRead()
    const confirming = owner.context.request.post(path, { data: current,
      headers: { 'X-CSRF': owner.csrfToken, 'X-Packboat-Fixture-Hold': '1' } })
    try {
      await holding.arrived()
      await fixture.configure(outsider.project.organizationId, 'westus', target)
      await until(async () => !(await read()).target, 'The fixture connection remained authorized')
    } finally { holding.resume() }
    assert.equal((await confirming).status(), 409)
    assert.equal((await request(owner, path, current)).status(), 409)
    assert.equal((await request(owner, path + '/review')).status(), 404)
    await fixture.configure(org, 'westus', target)
    await until(async () => (await read()).target, 'The fixture connection was not restored')
    await page.reload()
    const approved = await click(reviewButton, path + '/review', 200)
    await review.scrollIntoViewIfNeeded()
    await page.screenshot({ path: resolve(directory, 'resource-registration-review.png') })
    const record = await click(confirm, path, 201)
    assert.equal(record.id, approved.id)
    assert.equal(record.fromProjectId, project.id)
    assert.ok(record.actor && Date.parse(record.registeredUtc) >= Date.parse(record.observedUtc))
    assert.deepEqual((await read()).registration, record)
    const earlierReview = await request(owner, path, current)
    assert.equal(earlierReview.status(), 200)
    assert.deepEqual(await earlierReview.json(), record)
    await scope.getByText('Registered with Packboat', { exact: true }).waitFor()
    await page.reload()
    await scope.getByText(record.id, { exact: true }).waitFor()
    await scope.scrollIntoViewIfNeeded()
    await page.screenshot({ path: resolve(directory, 'resource-registration-record.png') })
    target.setOffline(true)
    assert.deepEqual((await read()).registration, record)
    assert.equal((await read()).observation.state, 'Unavailable')
    const replay = await request(owner, path, approved)
    assert.equal(replay.status(), 200)
    assert.deepEqual(await replay.json(), record)
    assert.equal((await request(owner, path, current)).status(), 409)
    target.setOffline(false)
    assert.equal((await request(owner, path + '/review')).status(), 409)
    assert.deepEqual((await read()).operations, expectedOperations)
    assert.equal(target.calls.length, deploymentCount)
    assert.equal(await readFile(fixture.callsFile, 'utf8'), provisioningCalls)
    console.log('Existing Container App: controlled provider discovery, Workbench review/cancel, stopped target registration, stale and inaccessible target rejection, durable local receipt, and zero provider mutations passed.')
  } finally { target.setOffline(false); await page.close() }
}
