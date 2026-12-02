import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

export async function proveConnectedSystem({ owner, developer, outsider, portalUrl, directory, hosted }) {
  const organizationId = owner.project.organizationId
  const projectId = owner.project.id
  const root = portalUrl + '/api/orgs/' + organizationId + '/system'
  const headers = actor => ({ 'X-CSRF': actor.csrfToken })
  const put = (actor, path, data) => actor.context.request.put(root + path, { data, headers: headers(actor) })
  const detach = (actor, id, revision) => actor.context.request.delete(root + '/placements/' + id + '?expectedRevision=' + revision, { headers: headers(actor) })
  const nameInput = (name, expectedRevision = 0) => ({ name, expectedRevision })
  async function json(response, status = 200) {
    assert.equal(response.status(), status, await response.text())
    return response.json()
  }
  async function read(actor = owner) {
    const response = await actor.context.request.get(root)
    assert.equal(response.headers()['cache-control'], 'no-store')
    return json(response)
  }
  function edge(kind, sourceKind, sourceId, targetKind, targetId) {
    return { kind, source: { kind: sourceKind, id: sourceId }, target: { kind: targetKind, id: targetId } }
  }
  function assertEdges(system, expected) {
    const identity = link => [link.kind, link.source.kind, link.source.id, link.target.kind, link.target.id].join('/')
    const byIdentity = (a,b) => identity(a).localeCompare(identity(b))
    assert.deepEqual([...system.relationships].sort(byIdentity), [...expected].sort(byIdentity))
  }
  const empty = await read()
  assert.equal(empty.organizationId, organizationId)
  assert.equal(empty.canManage, true)
  assert.deepEqual([empty.environments, empty.services, empty.placements], [[], [], []])
  assert.deepEqual(await read(), empty)
  assert.ok(empty.projects.some(project => project.id === projectId))
  assert.ok(empty.projects.some(project => project.feedId && project.registryId))
  const workspace = await json(await owner.context.request.get(portalUrl + '/api/orgs/' + organizationId + '/workspace'))
  const referenceIds = new Set(workspace.projects.flatMap(project => [project.feedId, project.registryId]).filter(Boolean))
  assert.deepEqual(empty.resources.map(row => row.id).sort(), [...referenceIds].sort())
  for (const resource of empty.resources) {
    const configured = workspace.resources.find(row => row.id === resource.id)
    assert.deepEqual(resource, { id: configured.id, name: configured.name, kind: configured.kind })
  }
  const projectEdges = workspace.projects.flatMap(project => [
    ...(project.feedId ? [edge('UsesPackageFeed', 'Project', project.id, 'Feed', project.feedId)] : []),
    ...(project.registryId ? [edge('PublishesToRegistry', 'Project', project.id, 'Registry', project.registryId)] : []),
  ])
  assertEdges(empty, projectEdges)
  assert.equal((await fetch(root, { redirect: 'manual' })).status, 401)
  assert.equal((await outsider.context.request.get(root)).status(), 404)
  const serviceId = randomUUID()
  const servicePath = '/services/' + serviceId
  assert.equal((await put(developer, servicePath, nameInput('Inventory'))).status(), 403)
  assert.equal((await put(outsider, servicePath, nameInput('Inventory'))).status(), 404)
  assert.equal((await owner.context.request.put(root + servicePath, { data: nameInput('Inventory') })).status(), 400)
  assert.equal((await put(owner, servicePath, nameInput('   '))).status(), 400)
  assert.equal((await put(owner, servicePath, { name: 'No revision' })).status(), 400)

  // Simultaneous retries must converge on one identity and one configuration revision.
  const retries = await Promise.all([put(owner, servicePath, nameInput('Inventory API')), put(owner, servicePath, nameInput('Inventory API'))])
  assert.deepEqual(retries.map(reply => reply.status()).sort(), [200, 201])
  const created = await retries[0].json()
  assert.equal(created.revision, 1)
  assert.match(created.updatedUtc, /Z$/)
  assert.equal((await put(owner, '/services/' + randomUUID(), nameInput('INVENTORY API'))).status(), 409)
  const service = await json(await put(owner, servicePath, nameInput('Inventory service', 1)))
  assert.equal(service.id, serviceId)
  assert.equal(service.revision, 2)
  assert.deepEqual(await json(await put(owner, servicePath, nameInput(service.name, 1))), service)
  assert.equal((await put(owner, servicePath, nameInput('Stale rename', 1))).status(), 409)

  const environments = []
  for (const name of ['Staging', 'Production']) {
    const id = randomUUID()
    environments.push(await json(await put(owner, '/environments/' + id, nameInput(name)), 201))
  }
  const input = (environment, project, hostedDeploymentId = null, expectedRevision = 0) => ({
    serviceId, environmentId: environment.id, projectId: project, hostedDeploymentId, expectedRevision,
  })
  const first = randomUUID()
  const firstPath = '/placements/' + first
  const source = input(environments[0], projectId)
  assert.equal((await put(owner, firstPath, { ...source, projectId: outsider.project.id })).status(), 404)
  assert.equal((await put(owner, firstPath, { ...source, serviceId: randomUUID() })).status(), 404)
  assert.equal((await put(owner, firstPath, { ...source, environmentId: randomUUID() })).status(), 404)
  assert.equal((await put(owner, firstPath, { ...source, hostedDeploymentId: hosted.receipt.id })).status(), 404)
  const placed = await json(await put(owner, firstPath, source), 201)
  assert.equal(placed.id, first)
  assert.equal(placed.deployment, null)
  assert.deepEqual(await json(await put(owner, firstPath, source)), placed)
  assert.equal((await put(owner, '/placements/' + randomUUID(), source)).status(), 409)
  assert.equal((await put(owner, firstPath, { ...source, environmentId: environments[1].id, expectedRevision: placed.revision })).status(), 409)

  // Detach removes only the declaration. An old PUT cannot silently reattach the retired identity.
  assert.equal((await detach(developer, first, 1)).status(), 403)
  assert.equal((await detach(outsider, first, 1)).status(), 404)
  assert.equal((await detach(owner, first, 2)).status(), 409)
  assert.equal((await detach(owner, first, 1)).status(), 204)
  assert.equal((await detach(owner, first, 1)).status(), 204)
  assert.equal((await put(owner, firstPath, source)).status(), 409)
  const detached = await read()
  assert.deepEqual(detached.placements, [])
  assertEdges(detached, projectEdges)
  const placements = [await json(await put(owner, '/placements/' + randomUUID(), source), 201)]
  const secondId = randomUUID()
  const secondPath = '/placements/' + secondId
  const target = input(environments[1], hosted.project.id)
  assert.equal((await put(owner, secondPath, { ...target, hostedDeploymentId: hosted.failedId })).status(), 404)
  assert.equal((await put(owner, secondPath, { ...target, hostedDeploymentId: target.projectId })).status(), 404)
  const configured = await json(await put(owner, secondPath, target), 201)
  const exact = { ...target, hostedDeploymentId: hosted.receipt.id, expectedRevision: configured.revision }
  const receipt = await json(await put(owner, secondPath, exact))
  assert.equal(receipt.id, secondId)
  assert.equal(receipt.revision, 2)
  assert.deepEqual(receipt.deployment, { id: hosted.receipt.id, image: hosted.receipt.image, digest: hosted.receipt.digest,
    revision: hosted.receipt.revision, publicationId: hosted.receipt.publicationId, completedUtc: hosted.receipt.completedUtc })
  assert.deepEqual(await json(await put(owner, secondPath, exact)), receipt)
  assert.equal((await put(owner, secondPath, { ...target, expectedRevision: 1 })).status(), 409)
  assert.equal((await put(developer, secondPath, { ...target, expectedRevision: 2 })).status(), 403)
  assert.equal((await detach(developer, secondId, 2)).status(), 403)
  placements.push(receipt)
  const member = await read(developer)
  assert.equal(member.canManage, false)
  assert.equal(member.placements.find(row => row.id === secondId).deployment, null)
  assert.equal(JSON.stringify(member).includes(hosted.receipt.id), false)
  assert.deepEqual(member.resources, empty.resources)
  const expected = [...projectEdges, ...placements.flatMap(p => [
    edge('HasPlacement', 'Service', p.serviceId, 'Placement', p.id),
    edge('AssignedToEnvironment', 'Placement', p.id, 'Environment', p.environmentId),
    edge('UsesImageProject', 'Placement', p.id, 'Project', p.projectId),
  ])]
  assertEdges(member, expected)
  const final = await read()
  assertEdges(final, expected)
  assert.deepEqual(final.placements.sort((a, b) => a.id.localeCompare(b.id)), [...placements].sort((a, b) => a.id.localeCompare(b.id)))
  assert.deepEqual(final.services, [service])
  assert.deepEqual(final.environments.map(e => e.id).sort(), environments.map(e => e.id).sort())
  assert.deepEqual(final.projects, empty.projects)
  console.log('Connected system: explicit identities, scoped configured relationships, retry and stale-write handling, owner-only recorded deployment, and detach without runtime mutation passed.')
  return { owner, developer, outsider, portalUrl, directory, organizationId, projectId, environments, service, placements }
}
