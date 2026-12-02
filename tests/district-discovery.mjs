import assert from 'node:assert/strict'
import { resolve } from 'node:path'

export async function proveDistrictDiscovery(developer, second, portalUrl, directory) {
  const state = await developer.context.storageState()
  const context = await developer.context.browser().newContext({ storageState: { ...state, origins: [] }, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const writes = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(request.method())) writes.push(request.method())
  })
  const { project } = developer
  const world = portalUrl + '/?' + new URLSearchParams({ view: 'world', organization: project.organizationId, project: project.id })
  try {
    await page.goto(world)
    async function add(name, linkedId) {
      await page.getByRole('button', { name: 'Create environment', exact: true }).first().click()
      await page.getByLabel('Environment name').fill(name)
      await page.getByLabel('Project', { exact: true }).selectOption(linkedId)
      await page.getByRole('button', { name: 'Create preview island' }).click()
      await page.getByRole('button', { name, exact: true }).waitFor()
      const location = new URL(page.url()).searchParams
      assert.equal(location.get('project'), linkedId)
      return location.get('environment')
    }
    const firstIsland = await add('Workshop development', project.id)
    const secondIsland = await add('Managed delivery', second.id)
    const sharedIsland = await add('Workshop preview', project.id)
    assert.equal(new Set([firstIsland, secondIsland, sharedIsland]).size, 3)
    const navigation = page.getByRole('navigation', { name: 'Packboat' })
    for (const [label, environment, linkedProject] of [['Managed delivery', secondIsland, second], ['Workshop preview', sharedIsland, project], ['Workshop development', firstIsland, project]]) {
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.getByRole('button', { name: 'Enter Harbor' }).click()
      await page.getByRole('region', { name: 'Harbor map' }).waitFor()
      const location = new URL(page.url()).searchParams
      assert.equal(location.get('environment'), environment)
      assert.equal(location.get('project'), linkedProject.id)
      await page.locator('button[data-project-id="' + linkedProject.id + '"]').waitFor()
      await navigation.getByRole('link', { name: 'World' }).click()
    }
    await page.screenshot({ path: resolve(directory, 'district-environment-links.png') })
    await page.getByRole('button', { name: 'Enter Harbor' }).click()
    const harborUrl = page.url()
    const visible = await (await context.request.get(portalUrl + '/api/projects')).json()
    assert.ok(visible.some(item => item.id === project.id) && visible.some(item => item.id === second.id))
    // The test replaces only the visible-project list to exercise UI scale. All real
    // resources, authorizations, and Berth reads continue using this isolated portal.
    const extra = Array.from({ length: 1000 }, (_, i) => ({ ...project,
      id: 'ffffffff-0000-4000-8000-' + String(i).padStart(12, '0'), name: 'Directory project ' + String(i).padStart(4, '0') }))
    const list = url => url.pathname === '/api/projects'
    await page.route(list, route => route.fulfill({ json: [...visible, ...extra] }))
    await page.reload()
    await page.getByRole('button', { name: 'Layout', exact: true }).click()
    const layout = page.getByRole('region', { name: 'Harbor layout' })
    await layout.getByText('More projects (1000)', { exact: true }).click()
    const overflow = layout.locator('.pb-project-directory')
    assert.equal(await overflow.getByRole('link').count(), 12)
    assert.equal(await page.locator('.pb-project-shortcuts a').count(), 12)
    await overflow.getByRole('button', { name: 'Next projects' }).click()
    await overflow.getByText('13–24 of 1000', { exact: true }).waitFor()
    await overflow.getByRole('searchbox').fill(extra[999].id)
    const link = overflow.getByRole('link', { name: extra[999].name })
    await link.waitFor()
    assert.equal(new URL(await link.getAttribute('href'), page.url()).searchParams.get('project'), extra[999].id)
    assert.equal(await page.locator('button[data-project-id]').count(), 2)
    await page.screenshot({ path: resolve(directory, 'district-large-inventory.png') })
    await page.unroute(list)
    const unavailable = new URL(harborUrl)
    unavailable.searchParams.set('facility','workshop')
    unavailable.searchParams.set('resource', extra[999].id)
    await page.goto(unavailable.href)
    await page.getByText('The requested facility is unavailable.').waitFor()
    assert.equal(await page.getByText(extra[999].name, { exact: true }).count(), 0)
    assert.deepEqual(writes, [])
    console.log('District discovery passed: three local environments linked to two authorized projects, two physical workshops, 1,000 controlled overflow projects, unavailable project link and zero API writes.')
  } finally { await context.close() }
}
