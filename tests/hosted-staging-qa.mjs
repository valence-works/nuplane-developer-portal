import { createHash } from 'node:crypto'
import { appendFile, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { loginAction, origin, realmLogout, requestAllowed, reviewPath, validateActivation, validateFixture } from './hosted-staging-qa-policy.mjs'

const desktop = { width: 1440, height: 980 }
const narrow = { width: 320, height: 780 }
const steps = []
const limits = []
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
  const limit = await verify()
  if (limit) limits.push(label + ' — ' + limit)
  else steps.push(label)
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

async function readFixtureRole(page, { organizationId, projectId, projectName }) {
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
    const role = organizations?.[0]?.role
    const scoped = session?.canProvisionOrganizations === false &&
      organizations?.length === 1 && organizations[0].id === organizationId && ['Owner', 'Developer'].includes(role) &&
      projects?.length === 1 && projects[0].id === projectId && projects[0].organizationId === organizationId &&
      projects[0].name === projectName
    return scoped ? role : null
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

async function pressAtNarrow(page, control) {
  await page.setViewportSize(narrow)
  await control.waitFor({ state: 'visible' })
  requireCheck(await control.isEnabled())
  await control.focus()
  requireCheck(await control.evaluate(element => document.activeElement === element))
  await control.press('Enter')
}

function expectResponse(page, path, method = 'GET') {
  return page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.origin === origin && url.pathname === path && response.request().method() === method
  })
}

async function checkFacts(panel, facts) {
  for (const [label, expected] of Object.entries(facts)) {
    const term = panel.locator('dt').and(panel.getByText(label, { exact: true }))
    const value = await term.locator('xpath=following-sibling::*[1][self::dd]').innerText()
    requireCheck(value.trim().replace(/\s+/g, ' ') === expected.replace(/\s+/g, ' '))
  }
}

async function inspectWorkspace(page, fixture, role) {
  const main = page.getByRole('main')
  const workspace = page.getByRole('navigation', { name: 'Workspace', exact: true })
  const tabs = page.getByRole('navigation', { name: 'Project workspace', exact: true })
  const link = (parent, name) => parent.getByRole('link', { name, exact: true })
  const heading = (parent, name) => parent.getByRole('heading', { name, exact: true })
  const projects = link(workspace, 'Projects')

  await checkpoint('Organization Access', async () => {
    if (role !== 'Owner') return 'The fixture role lacks Organization Access'
    const [access] = await Promise.all([
      expectResponse(page, '/api/orgs/' + fixture.organizationId + '/access'),
      link(workspace, 'Organization access').click(),
    ])
    if (access.status() === 403) return 'The fixture role was denied membership details'
    requireCheck(access.ok())
    await verifySizes(page, heading(main, 'Organization access'), heading(main, 'Members'))
  })

  await checkpoint('The approved project', async () => {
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
      const current = tab.and(page.locator('[aria-current="page"]'))
      if (label === 'Builds') {
        await pressAtNarrow(page, tab)
        await current.and(page.locator(':focus')).waitFor()
      } else {
        await tab.click()
      }
      await verifySizes(page, heading(main, fixture.projectName), current, rendered)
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
    const path = reviewPath(fixture)
    const [descriptor] = await Promise.all([
      expectResponse(page, path.slice(0, -'/review'.length)),
      openPlacement(fixture.reviewEnvironment, fixture.reviewPlacement, fixture.reviewPlacementId, 'Review Essentials deployment'),
    ])
    if (descriptor.status() === 403) return 'The fixture role was denied the placement template'
    requireCheck(descriptor.ok())
    const panel = main.getByRole('region', { name: 'Placement deployment review', exact: true })
    const title = 'Review deployment to ' + fixture.reviewEnvironment
    const review = panel.getByRole('button', { name: title, exact: true })
    await review.waitFor()
    if (await review.isDisabled() &&
      await panel.getByText('Your access permits inspection of this template.', { exact: true }).isVisible()) {
      return 'The fixture role can inspect the template but cannot generate the review'
    }
    phase = 'review'
    try {
      const [reviewed] = await Promise.all([expectResponse(page, path, 'POST'), pressAtNarrow(page, review)])
      if (reviewed.status() === 403) return 'The fixture role was denied the placement review'
      requireCheck(reviewed.ok())
      const reviewHeading = heading(panel, title)
      await reviewHeading.and(page.locator(':focus')).waitFor()
      const confirm = panel.getByRole('button', { name: 'Confirm deployment to ' + fixture.reviewEnvironment, exact: true })
      await verifySizes(page, reviewHeading, confirm, heading(panel, 'Destination'), heading(panel, 'Artifact'),
        heading(panel, 'Storage and bindings'), heading(panel, 'Readiness'))
      requireCheck(await confirm.isEnabled())
      const expected = fixture.expectedReview
      await checkFacts(panel, {
        Application: expected.application,
        Environment: fixture.reviewEnvironment,
        'Physical target': 'Local Docker · ' + expected.engineId,
        'Placement target': expected.targetId,
        'Deployment digest': expected.digest,
        'Docker volume': expected.volumeName,
        'Storage status': expected.storageStatus,
        'Mounted at': expected.mountPath,
      })
    } finally {
      phase = 'walkthrough'
    }
  })

  await checkpoint('Existing placement receipt with separate application HTTP and container health', async () => {
    const [berth] = await Promise.all([
      expectResponse(page, '/api/orgs/' + fixture.organizationId + '/runtime/placements/' + fixture.receiptPlacementId + '/berth'),
      openPlacement(fixture.receiptEnvironment, fixture.receiptPlacement, fixture.receiptPlacementId, 'Open placement deployment'),
    ])
    if (berth.status() === 403) return 'The fixture role was denied the placement receipt'
    requireCheck(berth.ok())
    const receipt = main.getByRole('region', { name: 'Placement deployment receipt', exact: true })
    const expected = fixture.expectedReceipt
    await verifySizes(page, heading(receipt, fixture.receiptEnvironment + ' placement'),
      receipt.getByText('Application HTTP readiness · ' + expected.httpReadiness, { exact: true }),
      receipt.getByText('Container health: ' + expected.containerHealth, { exact: true }),
      receipt.getByText('Launch ID', { exact: true }))
    await checkFacts(receipt, { 'Launch ID': expected.launchId })
  })

  await checkpoint('Guided onboarding choices and unsaved custom project form', async () => {
    if (role !== 'Owner') return 'The fixture role lacks the New project controls'
    await projects.click()
    await pressAtNarrow(page, main.getByRole('button', { name: 'New project', exact: true }))
    const choices = main.getByRole('region', { name: 'Project starting point', exact: true })
    const choose = heading(choices, 'What do you want to run?')
    await choose.and(page.locator(':focus')).waitFor()
    const custom = choices.getByRole('button', { name: 'Build a custom image', exact: true })
    const stock = link(choices, 'Review Elsa Essentials')
    const existing = link(choices, 'Open image deployments')
    await verifySizes(page, choose, heading(choices, 'Start from a template'), stock,
      link(choices, 'Browse application templates'), heading(choices, 'Use an existing image'), existing, custom)
    for (const [choice, template] of [[stock, 'elsa-essentials-development'], [existing, null]]) {
      const destination = new URL(await choice.getAttribute('href'), origin)
      requireCheck(destination.origin === origin && destination.searchParams.get('organization') === fixture.organizationId &&
        destination.searchParams.get('view') === 'deployments' && destination.searchParams.get('template') === template)
    }
    await pressAtNarrow(page, custom)
    const draft = heading(main, 'New custom project')
    await draft.and(page.locator(':focus')).waitFor()
    const form = main.locator('form').filter({ has: heading(page, 'New custom project') })
    const projectName = form.getByLabel('Project name', { exact: true })
    const base = form.getByLabel('Base image', { exact: true })
    const feed = form.getByLabel('Package feed', { exact: true })
    const publication = form.locator('summary').and(form.getByText('Publication destination', { exact: true }))
    const registry = form.getByLabel('Destination registry', { exact: true })
    const repository = form.getByLabel('Destination repository', { exact: true })
    const save = form.getByRole('button', { name: 'Create project', exact: true })
    await verifySizes(page, draft, projectName, base, feed, publication, save)
    requireCheck(await projectName.evaluate(field => field.required && !field.value))
    requireCheck(await base.evaluate(field => !field.required && !field.value && field.selectedOptions[0]?.text === 'Choose later'))
    requireCheck(await feed.evaluate(field => !field.required && !field.value && field.selectedOptions[0]?.text === 'Use uploaded packages'))
    requireCheck(!await registry.isVisible())
    await pressAtNarrow(page, publication)
    await publication.and(page.locator(':focus')).waitFor()
    await verifySizes(page, registry, repository)
    requireCheck(await registry.evaluate(field => !field.required && !field.value && field.selectedOptions[0]?.text === 'Choose at publication'))
    requireCheck(await repository.evaluate(field => field.disabled && !field.required && !field.value))
    await pressAtNarrow(page, form.getByRole('button', { name: 'Cancel', exact: true }))
    await draft.waitFor({ state: 'detached' })
    requireCheck(await readFixtureRole(page, fixture) === role)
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
    let role
    await checkpoint('Identity is scoped to the synthetic organization and project', async () => {
      role = await readFixtureRole(page, fixture)
      requireCheck(role)
    })
    await inspectWorkspace(page, fixture, role)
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
  'Result: ' + (failedAt ? 'Failed at ' + failedAt : limits.length ? 'Incomplete (fixture access limits)' : 'Passed'),
  'Sign-out: ' + signOut,
  '',
  ...steps.map(label => '- Passed: ' + label),
  ...limits.map(limit => '- Limited: ' + limit),
]
const summary = lines.join('\n') + '\n'
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary)
process.stdout.write(summary)
process.exitCode = failedAt || limits.length ? 1 : 0
