import { createHash } from 'node:crypto'
import { appendFile, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { loginAction, origin, realmLogout, requestAllowed, validateActivation, validateFixture } from './hosted-staging-qa-policy.mjs'

const desktop = { width: 1440, height: 980 }
const narrow = { width: 320, height: 780 }
const steps = []
let step = 'Read activation and protected fixture configuration'
let release
let browser
let proxy
let context
let failedAt
let signOut = 'Not reached'
let phase = 'walkthrough'
let unexpectedRequest = false
let submittedLogin = false
let realmSignOut = false

function requireCheck(ok) {
  if (!ok) throw new Error('Checkpoint failed')
}

async function checkpoint(label, verify) {
  step = label
  await verify()
  steps.push(label)
}

async function getReleaseAsset(asset) {
  const response = await fetch(origin + asset.path, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  requireCheck(response.ok)
  const bytes = Buffer.from(await response.arrayBuffer())
  requireCheck(createHash('sha256').update(bytes).digest('hex') === asset.sha256)
}

// Keep all browser traffic, including any requests outside the inspected page, on the staging host.
async function startProxy() {
  const hostname = new URL(origin).hostname
  const sockets = new Set()
  const server = createServer((_request, response) => response.writeHead(403).end())
  server.on('connection', socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
  })
  server.on('connect', (request, downstream, head) => {
    if (request.url !== hostname + ':443') {
      downstream.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    const upstream = connect(443, hostname)
    upstream.on('error', () => downstream.destroy())
    downstream.on('close', () => upstream.destroy())
    upstream.on('connect', () => {
      downstream.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      downstream.pipe(upstream).pipe(downstream)
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return {
    address: 'http://127.0.0.1:' + server.address().port,
    close() {
      for (const socket of sockets) socket.destroy()
      server.close()
    },
  }
}

async function inspectRequests(page, fixture) {
  const cdp = await context.newCDPSession(page)
  // Chromium pauses each redirect hop. The policy runs before any request goes upstream.
  cdp.on('Fetch.requestPaused', async ({ requestId, request }) => {
    try {
      const url = new URL(request.url)
      const allowed = requestAllowed(url, request.method, phase, fixture)
      if (!allowed) {
        if (url.origin === origin) unexpectedRequest = true
        await cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
        return
      }
      if (url.pathname === loginAction && request.method === 'POST') submittedLogin = true
      if (url.pathname === realmLogout) realmSignOut = true
      await cdp.send('Fetch.continueRequest', { requestId })
    } catch {
      if (!page.isClosed()) {
        unexpectedRequest = true
        await cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {})
      }
    }
  })
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] })
}

async function readSessionScope(page, { organizationId, projectId, projectName }) {
  // Extract only the facts needed for isolation. The browser keeps cookies and the CSRF token.
  return page.evaluate(async ({ organizationId, projectId, projectName }) => {
    async function read(path) {
      const response = await fetch(path, { redirect: 'error', cache: 'no-store' })
      if (!response.ok) return null
      return response.json()
    }
    const [session, organizations, projects] = await Promise.all([
      read('/api/session'), read('/api/organizations'), read('/api/projects'),
    ])
    return session?.canProvisionOrganizations === false &&
      organizations?.length === 1 && organizations[0].id === organizationId && organizations[0].role === 'Owner' &&
      projects?.length === 1 && projects[0].id === projectId && projects[0].organizationId === organizationId &&
      projects[0].name === projectName
  }, { organizationId, projectId, projectName })
}

async function verifySizes(page, ...locators) {
  for (const viewport of [desktop, narrow]) {
    await page.setViewportSize(viewport)
    for (const locator of locators) await locator.waitFor({ state: 'visible' })
    requireCheck(await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() =>
      requestAnimationFrame(() => resolve(document.documentElement.scrollWidth <= window.innerWidth))))))
  }
  await page.setViewportSize(desktop)
}

async function inspectWorkspace(page, fixture) {
  const main = page.getByRole('main')
  const workspace = page.getByRole('navigation', { name: 'Workspace', exact: true })
  const tabs = page.getByRole('navigation', { name: 'Project workspace', exact: true })
  const link = (parent, name) => parent.getByRole('link', { name, exact: true })
  const heading = (parent, name) => parent.getByRole('heading', { name, exact: true })
  const projects = link(workspace, 'Projects')

  await checkpoint('Organization Access and the approved project', async () => {
    await link(workspace, 'Organization access').click()
    await verifySizes(page, heading(main, 'Organization access'))
    await projects.click()
    const project = link(main, fixture.projectName)
    await verifySizes(page, heading(main, 'Projects'), project)
    const href = new URL(await project.getAttribute('href'), origin)
    requireCheck(href.origin === origin && href.searchParams.get('organization') === fixture.organizationId &&
      href.searchParams.get('project') === fixture.projectId)
    await project.click()
  })

  await checkpoint('Workbench project navigation and Build Plan, Builds, and Candidates views', async () => {
    const workbench = link(page.getByRole('navigation', { name: 'Packboat', exact: true }), 'Workbench')
    await workbench.click()
    for (const [label, rendered] of [
      ['Build plan', main.getByRole('region', { name: 'Operation details' })],
      ['Builds', main.getByText('No image builds yet. Builds appear here after a plan is submitted for building.', { exact: true })],
      ['Candidates', main.getByText('No candidates yet. Publish a verified image build to create one.', { exact: true })],
    ]) {
      const tab = link(tabs, label)
      await tab.click()
      await verifySizes(page, heading(main, fixture.projectName), tab.and(page.locator('[aria-current="page"]')), rendered)
    }
  })

  async function openPlacement(environment, placement, placementId, action) {
    await link(workspace, 'Environments').click()
    await link(main, 'Open environment ' + environment).click()
    const inspector = page.getByRole('complementary', { name: 'Dependency inspector', exact: true })
    const placementLink = link(inspector, placement)
    const href = new URL(await placementLink.getAttribute('href'), origin)
    requireCheck(href.origin === origin && href.searchParams.get('organization') === fixture.organizationId &&
      href.searchParams.get('mapNode') === 'placement:' + placementId)
    await placementLink.click()
    const inspect = link(inspector, action)
    const destination = new URL(await inspect.getAttribute('href'), origin)
    requireCheck(destination.origin === origin && destination.searchParams.get('organization') === fixture.organizationId &&
      destination.searchParams.get('placement') === placementId)
    await inspect.click()
  }

  await checkpoint('Workbench placement review with destination, artifact, storage, and readiness', async () => {
    await openPlacement(fixture.reviewEnvironment, fixture.reviewPlacement, fixture.reviewPlacementId, 'Review Essentials deployment')
    const panel = main.getByRole('region', { name: 'Placement deployment review', exact: true })
    const title = 'Review deployment to ' + fixture.reviewEnvironment
    phase = 'review'
    try {
      await panel.getByRole('button', { name: title, exact: true }).click()
      await verifySizes(page, heading(panel, title), heading(panel, 'Destination'), heading(panel, 'Artifact'),
        heading(panel, 'Storage and bindings'), heading(panel, 'Readiness'))
    } finally {
      phase = 'walkthrough'
    }
  })

  await checkpoint('Existing placement receipt with separate application HTTP and container health', async () => {
    await openPlacement(fixture.receiptEnvironment, fixture.receiptPlacement, fixture.receiptPlacementId, 'Open placement deployment')
    const receipt = main.getByRole('region', { name: 'Placement deployment receipt', exact: true })
    await verifySizes(page, heading(receipt, fixture.receiptEnvironment + ' placement'),
      receipt.getByText(/^Application HTTP readiness · /),
      receipt.getByText(/^Container health: /),
      receipt.getByText('Launch ID', { exact: true }))
  })

  await checkpoint('Guided onboarding choices and unsaved custom project form', async () => {
    await projects.click()
    await main.getByRole('button', { name: 'New project', exact: true }).click()
    const choices = main.getByRole('region', { name: 'Project starting point', exact: true })
    const custom = choices.getByRole('button', { name: 'Build a custom image', exact: true })
    await verifySizes(page, heading(choices, 'What do you want to run?'), heading(choices, 'Start from a template'),
      heading(choices, 'Use an existing image'), custom)
    await custom.click()
    await verifySizes(page, main.getByLabel('Project name', { exact: true }),
      main.getByRole('button', { name: 'Create project', exact: true }))
    await main.getByRole('button', { name: 'Cancel', exact: true }).click()
    requireCheck(await readSessionScope(page, fixture))
  })
}

try {
  const activation = JSON.parse(await readFile(new URL('../.github/staging-qa-run.json', import.meta.url), 'utf8'))
  const fixture = JSON.parse(process.env.PACKBOAT_QA_FIXTURE ?? 'null')
  const username = process.env.PACKBOAT_QA_USERNAME
  const password = process.env.PACKBOAT_QA_PASSWORD
  delete process.env.PACKBOAT_QA_USERNAME
  delete process.env.PACKBOAT_QA_PASSWORD
  requireCheck(validateActivation(activation) && validateFixture(fixture) && username && password)
  release = activation.releaseCommit

  await checkpoint('Live homepage and both expected release asset hashes', async () => {
    const homepage = await fetch(origin, { redirect: 'error', signal: AbortSignal.timeout(15000) })
    requireCheck(homepage.ok)
    const html = await homepage.text()
    requireCheck(html.includes('"' + activation.javascript.path + '"') &&
      html.includes('"' + activation.stylesheet.path + '"'))
    await Promise.all([getReleaseAsset(activation.javascript), getReleaseAsset(activation.stylesheet)])
  })

  step = 'Start isolated Chromium with staging-only network access'
  const require = createRequire(new URL('../src/Web/package.json', import.meta.url))
  const { chromium } = require('playwright')
  proxy = await startProxy()
  browser = await chromium.launch({
    chromiumSandbox: true,
    proxy: { server: proxy.address, bypass: '<-loopback>' },
    args: ['--disable-quic'],
  })
  context = await browser.newContext({ viewport: desktop, serviceWorkers: 'block' })
  await context.routeWebSocket('**/*', websocket => websocket.close())
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  context.on('page', popup => { if (popup !== page) void popup.close().catch(() => {}) })
  await inspectRequests(page, fixture)

  try {
    await checkpoint('Ordinary same-host Keycloak sign-in', async () => {
      phase = 'login'
      await page.goto(origin)
      await page.getByRole('link', { name: 'Sign in', exact: true }).click()
      await page.waitForURL(url => url.origin === origin &&
        [loginAction, '/realms/nuplane/protocol/openid-connect/auth'].includes(url.pathname))
      const form = page.locator('#kc-form-login')
      const action = new URL(await form.getAttribute('action'), origin)
      requireCheck(action.origin === origin && action.pathname === loginAction &&
        await form.getAttribute('method') === 'post')
      await form.locator('#username').fill(username)
      await form.locator('#password').fill(password)
      await form.locator('#kc-login').click()
      await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor()
      requireCheck(submittedLogin && new URL(page.url()).origin === origin)
      phase = 'walkthrough'
    })
    await checkpoint('Identity is scoped to the synthetic organization and project', async () => {
      requireCheck(await readSessionScope(page, fixture))
    })
    await inspectWorkspace(page, fixture)
  } catch {
    failedAt = step
  } finally {
    if (submittedLogin) {
      signOut = 'Unverified'
      try {
        phase = 'logout'
        // Return to the ordinary signed-in chrome if a workspace checkpoint failed.
        await page.goto(origin)
        await page.getByRole('button', { name: 'Sign out', exact: true }).click()
        await page.getByRole('link', { name: 'Sign in', exact: true }).waitFor()
        const status = await page.evaluate(async () => (await fetch('/api/session', { redirect: 'error', cache: 'no-store' })).status)
        requireCheck(realmSignOut && status === 401)
        signOut = 'Passed (realm logout and session HTTP 401)'
      } catch {
        failedAt ??= 'Ordinary sign-out'
      }
    }
  }
  if (unexpectedRequest) failedAt ??= 'Browser attempted a request outside the staging fixture policy'
} catch {
  failedAt ??= step
} finally {
  await context?.close().catch(() => {})
  await browser?.close().catch(() => {})
  proxy?.close()
}

const lines = [
  '## Packboat hosted staging QA',
  '',
  'Release asset expectation: ' + (release ?? 'unavailable'),
  'Result: ' + (failedAt ? 'Failed at ' + failedAt : 'Passed'),
  'Sign-out: ' + signOut,
  '',
  ...steps.map(label => '- Passed: ' + label),
]
const summary = lines.join('\n') + '\n'
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary)
process.stdout.write(summary)
process.exitCode = failedAt ? 1 : 0
