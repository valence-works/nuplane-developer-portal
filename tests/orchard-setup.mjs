import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

export async function completeOrchardSetup(endpoint, siteName) {
  const form = await fetch(endpoint)
  const html = await form.text()
  assert.match(html, /name="UserName"/)
  assert.doesNotMatch(html, /name="(?:DatabaseProvider|RecipeName)"/)
  const token = html.match(/<input[^>]*name="__RequestVerificationToken"[^>]*value="([^"]+)"/)?.[1]
  assert.ok(token, 'The Orchard setup page must provide its own antiforgery token')
  const cookies = form.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
  const password = randomBytes(32).toString('base64url') + 'aA1!'
  const fields = new URLSearchParams({ __RequestVerificationToken: token, SiteName: siteName, SiteTimeZone: 'Etc/UTC',
    UserName: 'orchardproof', Email: 'proof@example.invalid', Password: password, PasswordConfirmation: password, Secret: '' })
  const result = await fetch(endpoint, { method: 'POST', headers: { Cookie: cookies }, body: fields, redirect: 'manual' })
  assert.ok([200, 302, 303].includes(result.status), 'The isolated Orchard setup should complete')
  await result.body?.cancel()
}
