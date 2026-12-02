import assert from 'node:assert/strict'
import { resolve } from 'node:path'

export async function composeProfile(page, portalUrl, projectId, evidence, decisionFeedId) {
  const posts = []
  const track = r => { if (r.method() === 'POST' && /\/(?:plans|builds|publications)(?:\/|$)/.test(r.url())) posts.push(r.url()) }
  page.on('request', track)
  try {
    await page.goto(portalUrl + '?view=harbor-review&facility=supply&project=' + projectId)
    await page.getByLabel('Search package feeds').fill('decisions')
    const hit = page.getByRole('button', { name: /Acme.Decisions 1.0.0-preview/ })
    await hit.waitFor()
    await page.getByLabel('Package source').selectOption(decisionFeedId)
    await page.getByLabel('Include prerelease versions').uncheck()
    await page.getByText('No matching packages.', { exact: true }).waitFor()
    await page.getByLabel('Include prerelease versions').check()
    await hit.click()
    await page.getByRole('button', { name: 'Add to profile', exact: true }).click()
    await page.getByRole('button', { name: 'Remove acme.decisions' }).waitFor()
    await page.getByRole('link', { name: 'Open packages' }).click()
    await page.getByRole('link', { name: 'Edit profile' }).click()
    await page.getByRole('button', { name: 'Remove acme.hello' }).waitFor()
    await page.getByRole('button', { name: 'Remove acme.decisions' }).waitFor()
    await page.getByRole('checkbox', { name: 'Hello endpoint' }).uncheck()
    await page.getByRole('checkbox', { name: 'Hello endpoint' }).check()
    await page.getByLabel('Greeting text').fill('Hello from the composed profile.')
    await page.reload()
    assert.equal(await page.getByLabel('Greeting text').inputValue(), 'Hello from the composed profile.')
    await page.screenshot({ path: resolve(evidence, 'multi-package-profile.png'), fullPage: true })
    assert.deepEqual(posts, [])
    await page.getByRole('button', { name: 'Review profile build plan' }).click()
    await page.waitForURL(url => url.searchParams.has('operation') && !url.searchParams.has('view'))
    assert.equal(posts.length, 1)
  } finally { page.off('request', track) }
}
