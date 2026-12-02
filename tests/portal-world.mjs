import assert from 'node:assert/strict'

// Run in the developer's authenticated browser. World layout and sample recipes
// must never issue an infrastructure command, even when linked to a real project.
export async function provePortalWorld(context, project, portalUrl) {
  const page = await context.newPage()
  const writes = []
  page.on('request', req => {
    if (new URL(req.url()).pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method() + ' ' + req.url())
  })
  try {
    await page.goto(portalUrl + '/?' + new URLSearchParams({ view: 'world', organization: project.organizationId, project: project.id }))
    const top = page.getByRole('navigation', { name: 'Packboat' })
    await page.getByRole('heading', { name: 'Your world starts here' }).waitFor()
    await page.getByRole('button', { name: 'Create environment', exact: true }).first().click()
    await page.getByLabel('Environment name').fill('Development')
    await page.getByLabel('Project', { exact: true }).selectOption(project.id)
    await page.getByRole('button', { name: 'Create preview island' }).click()
    const island = page.getByRole('button', { name: 'Development', exact: true })
    await island.waitFor()
    const id = new URL(page.url()).searchParams.get('environment')
    assert.ok(id)
    await page.reload()
    await island.waitFor()
    await page.getByRole('button', { name: 'Enter Harbor' }).click()
    await page.getByRole('region', { name: 'Harbor map' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('project'), project.id)
    await top.getByRole('link', { name: 'World' }).click()
    await island.waitFor()
    assert.equal(new URL(page.url()).searchParams.get('environment'), id)
    await top.getByRole('link', { name: 'Marketplace' }).click()
    const filter = page.getByRole('searchbox', { name: 'Search ingredients' })
    await filter.fill('unmatched ingredient')
    await page.getByRole('heading', { name: 'No matching ingredients' }).waitFor()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    const add = page.getByRole('button', { name: 'Include Elsa 4 in recipe' })
    await add.focus()
    await add.press('Space')
    await page.getByRole('button', { name: 'Review draft recipe' }).click()
    await page.getByRole('heading', { name: 'Recipe review' }).waitFor()
    await page.getByRole('button', { name: 'Edit recipe' }).click()
    await page.getByRole('button', { name: 'Remove Elsa 4 from recipe' }).click()
    await page.getByRole('heading', { name: 'Your recipe is empty' }).waitFor()
    await page.getByRole('link', { name: 'Package library' }).click()
    await page.getByRole('heading', { name: 'Package library' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('project'), project.id)
    assert.deepEqual(writes, [])
  } finally { await page.close() }
}
