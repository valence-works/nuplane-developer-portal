import assert from 'node:assert/strict'

// Called while the real worker is paused at an approved, failed execution.
export async function checkMonitoringRecoveryRead({ owner, developer, portalUrl, project, execution }) {
  const org = project.organizationId
  const root = portalUrl + '/api/orgs/' + org + '/system/monitoring/executions/'
  const receipt = root + execution.id
  const page = await developer.context.newPage()
  const ownerPage = await owner.context.newPage()
  const writes = []
  for (const browserPage of [page, ownerPage]) browserPage.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.method())
  })
  const restricted = 'Only the owner who approved this deployment can reconcile and resume it.'
  const submit = browserPage => browserPage.getByRole('button', {name:'Reconcile and resume',exact:true})
  const browserRoute = view => portalUrl + '/?' + new URLSearchParams({ view, organization:org, project:project.id })
  try {
    const memberRead = await developer.context.request.get(receipt)
    assert.equal(memberRead.status(), 200)
    const memberReceipt = await memberRead.json()
    assert.equal(memberReceipt.canResume, false)
    assert.equal(memberReceipt.status, 'Failed')

    await page.route(root + 'open', route => route.fulfill({ status:503, json:{error:'Unavailable'} }), { times:1 })
    await page.goto(browserRoute('harbor-change-preview'))
    const open = page.getByRole('region', {name:'Open monitoring deployments'})
    await open.getByRole('alert').waitFor()
    await open.getByRole('button', {name:'Retry open deployments'}).click()
    const { plan } = execution
    const name = 'Inspect ' + plan.applicationName + ' · ' + plan.environmentName + ' · GET ' + plan.endpoint.path
    const link = open.getByRole('link', {name,exact:true}).and(page.locator('a[href*="execution=' + execution.id + '"]'))
    await link.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', {name:'Action receipts'}).waitFor()
    await page.getByText(restricted, {exact:true}).waitFor()
    assert.equal(await submit(page).count(), 0)
    assert.equal(new URL(page.url()).searchParams.get('execution'), execution.id)

    // Simulate access loss at the next authorized poll. The prior receipt must disappear.
    await page.route(receipt, route => route.fulfill({status:403, json:{}}), { times:1 })
    await page.getByText('This deployment is unavailable or you no longer have access to it.', {exact:true}).waitFor()
    assert.equal(await page.getByRole('heading', {name:'Action receipts'}).count(), 0)
    await page.getByRole('button', {name:'Retry deployment receipt'}).click()
    await page.getByText(restricted, {exact:true}).waitFor()

    // Keep an actual owner session but return the server capability for a reader who did not approve.
    await ownerPage.route(receipt, route => route.fulfill({json:memberReceipt}))
    await ownerPage.goto(browserRoute('deployment-preview') + '&execution=' + execution.id)
    await ownerPage.getByText(restricted, {exact:true}).waitFor()
    assert.equal(await submit(ownerPage).count(), 0)
    assert.deepEqual(writes, [])
  } finally { await Promise.all([page.close(), ownerPage.close()]) }
}
