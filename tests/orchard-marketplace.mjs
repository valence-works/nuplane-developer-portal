import assert from 'node:assert/strict'
import { completeOrchardSetup } from './orchard-setup.mjs'
import { resolve } from 'node:path'

export async function proveOrchardMarketplace({ owner, other, portalUrl, provider, docker, until, containers, volumes, directory }) {
  const org = owner.project.organizationId
  const root = portalUrl + '/api/orgs/' + org + '/runtime'
  const descriptor = root + '/templates/orchard-core'
  assert.equal((await other.context.request.get(descriptor)).status(), 404)
  const infoResponse = await owner.context.request.get(descriptor)
  assert.equal(infoResponse.status(), 200)
  const info = await infoResponse.json()
  assert.equal(info.storageState, 'New')
  const page = await owner.context.newPage()
  await page.setViewportSize({width:1440, height:960})
  const writes = []
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().startsWith(root)) writes.push(request.url())
  })
  try {
    await page.goto(portalUrl + '/?' + new URLSearchParams({ view: 'marketplace', organization: org }))
    await page.getByRole('navigation', { name: 'Marketplace sections' }).getByRole('link', { name: 'Applications' }).click()
    await page.getByRole('link', { name: 'Inspect template' }).click()
    const detail = page.getByRole('complementary', { name:'Orchard Core CMS inspector' })
    await detail.getByText(info.databasePath, { exact:true }).waitFor()
    await page.reload()
    await detail.getByText(info.digest, { exact:true }).waitFor()
    const button = detail.getByRole('button', { name:'Review Orchard deployment' })
    assert.deepEqual(writes, [])
    if (!info.compatible) {
      await detail.getByText('This image requires ' + info.platform, { exact:false }).waitFor()
      assert.equal(await button.isDisabled(), true)
      return
    }
    const resolving = page.waitForResponse(response => response.url() === descriptor + '/review' && response.request().method() === 'POST')
    await button.click()
    const review = page.getByRole('complementary', { name:'Review Orchard deployment inspector' })
    await review.getByText(info.digest, { exact:true }).waitFor()
    assert.deepEqual(writes, [descriptor + '/review'])
    assert.equal(docker('volume', 'ls', '-q', '--filter', 'name=^' + info.volumeName + '$'), '')
    const resolution = await resolving
    const reviewedDraft = { ...resolution.request().postDataJSON(), review: await resolution.json(), containerPort: info.containerPort, appPath: info.appPath }
    for (const edit of [{ name: 'Updated site' }, { containerPort: info.containerPort + 1 }]) {
      const altered = await owner.context.request.post(root + '/berth', { headers: { 'X-CSRF': owner.csrfToken }, data: { ...reviewedDraft, ...edit } })
      assert.equal(altered.status(), 400)
      assert.match((await altered.json()).error, /inputs changed/)
    }
    assert.equal(docker('volume', 'ls', '-q', '--filter', 'name=^' + info.volumeName + '$'), '')
    if (provider !== 'Sqlite') return
    const reviewed = page.waitForRequest(request => request.url() === root + '/berth' && request.method() === 'POST')
    await review.getByRole('button', { name:'Confirm Orchard deployment' }).click()
    const accepted = (await reviewed).postDataJSON()
    assert.equal(accepted.review.template.volumeName, info.volumeName)
    assert.equal(accepted.review.template.storageState, 'New')
    // Each run owns a newly created organization; cleanup also checks the reviewed volume claim.
    volumes.push({name:info.volumeName, id:accepted.review.template.volumeId, org})
    containers.unshift('packboat-' + org.replaceAll('-', '') + '-' + '0'.repeat(32) + '-' + accepted.id.replaceAll('-', ''))
    const berth = page.getByRole('complementary', { name:'Organization Berth inspector' })
    const link = berth.getByRole('link', { name:'Open app' })
    await link.waitFor({ timeout:180000 })
    const endpoint = await link.getAttribute('href')
    const setup = await until(async () => {
      const response = await fetch(endpoint).catch(() => undefined)
      return response?.ok && (await response.text()).includes('SiteName')
    }, 'Reviewed Orchard container did not serve its setup form', 90000)
    assert.ok(setup)
    await completeOrchardSetup(endpoint, 'Harbor Journal')
    await berth.getByText('HTTP probe · Healthy', {exact:true}).waitFor({timeout:90000})
    await berth.getByRole('button', {name:'Config'}).click()
    await berth.getByText(info.volumeName, { exact:true }).waitFor()
    const map = await page.getByRole('region', {name:'Organization deployment harbor'}).boundingBox()
    assert.ok(map && map.y + map.height <= page.viewportSize().height, 'The template inspector stretched the map outside the viewport')
    await page.screenshot({path:resolve(directory, 'orchard-berth.png'), animations:'disabled'})
    await berth.getByRole('button', {name:'Stop container'}).click()
    await berth.getByText('Stopped', {exact:true}).waitFor()
    await berth.getByRole('button', {name:'Remove container'}).click()
    await berth.getByText(/and its site data will be retained/).waitFor()
    await berth.getByRole('button', {name:'Confirm removal'}).click()
    await until(async () => (await (await owner.context.request.get(root + '/berth')).json()).run?.status === 'Removed', 'Orchard container was not removed')
    assert.equal((await (await owner.context.request.get(descriptor)).json()).storageState, 'Retained')
    console.log('Orchard Marketplace: reviewed exact image and storage, launched the upstream setup page and retained the named volume after removal.')
  } finally { await page.close() }
}
