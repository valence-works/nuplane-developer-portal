import assert from 'node:assert/strict'
import { resolve } from 'node:path'

export async function proveBlueprintReturn(developer, portalUrl, planId, buildId, publicationId, directory) {
  const { project, context, api } = developer
  const read = async url => {
    const response = await context.request.get(url)
    assert.equal(response.status(), 200)
    return response.json()
  }
  const [plan, build, published] = await Promise.all([planId, buildId, publicationId].map(id => read(api + '/operations/' + id)))
  assert.equal(build.parentId, plan.id)
  assert.equal(published.parentId, build.id)
  assert.equal(build.packageId, plan.packageId)
  assert.ok(plan.result.plan.packages.some(pkg => pkg.id === 'Acme.Hello' && pkg.version === '0.1.0' && pkg.sha512))
  assert.match(published.result.digest, /^sha256:[0-9a-f]{64}$/)
  const page = await context.newPage()
  const writes = []
  page.on('request', req => {
    if (new URL(req.url()).pathname.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(req.method())) writes.push(req.method())
  })
  const route = (view, operation) => portalUrl + '/?' + new URLSearchParams({ view, organization: project.organizationId, project: project.id, operation })
  try {
    await page.goto(route('workshop',planId))
    const details = page.getByRole('region', { name: 'Operation details' })
    await details.getByRole('heading', { name: 'Build Manifest', exact: true }).waitFor()
    await details.getByText('Acme.Hello', { exact: false }).first().waitFor()
    await details.screenshot({ path: resolve(directory, 'blueprint-return-manifest.png') })
    await page.goto(route('builds',buildId))
    await details.getByRole('heading', { name: 'Build record', exact: true }).waitFor()
    await page.getByRole('link', { name: 'Review source plan', exact: true }).click()
    assert.equal(new URL(page.url()).searchParams.get('operation'), planId)
    await page.getByRole('link', { name: 'Show plan in Harbor', exact: true }).click()
    const workshop = page.getByRole('complementary', { name: project.name + ' inspector' })
    await workshop.getByText(planId, { exact: true }).waitFor()
    await workshop.getByRole('link', { name: 'Open workbench' }).click()
    assert.equal(new URL(page.url()).searchParams.get('project'), project.id)
    assert.equal(new URL(page.url()).searchParams.get('operation'), planId)
    assert.deepEqual(writes, [])
    console.log('Blueprint discovery passed: package hash, source plan, build/publication parent chain, exact Workshop manifest and read-only Harbor round trip.')
  } finally { await page.close() }
}
