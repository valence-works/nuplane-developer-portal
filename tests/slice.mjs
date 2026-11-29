import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, openSync } from 'node:fs'
import { access, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import net from 'node:net'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(new URL('../src/Web/package.json', import.meta.url))
const { chromium } = require('playwright')
const provider = process.argv[2] ?? 'Sqlite'
assert.ok(['Sqlite', 'SqlServer'].includes(provider))
const tests = resolve(root, '.artifacts/tests')
await mkdir(tests, { recursive: true })
const directory = await mkdtemp(resolve(tests, provider.toLowerCase() + '-'))
const artifacts = resolve(directory, 'artifacts')
await mkdir(artifacts)
const token = randomBytes(24).toString('hex')
const services = []
const containers = []
const localImages = []

function run(args, ensureSuccess = true) {
  const [program, ...rest] = args
  const result = spawnSync(program, rest, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  if (ensureSuccess && result.status !== 0)
    throw new Error(`${program} ${rest[0]} failed: ${result.stderr || result.error?.message || result.stdout}`)
  return result.stdout?.trim() ?? ''
}

function docker(...args) { return run(['docker', ...args]) }

function container(...args) {
  const id = docker('run', '-d', ...args)
  containers.unshift(id)
  return id
}

function publishedPort(containerId, port) {
  return Number(docker('port', containerId, String(port)).match(/:(\d+)$/)?.[1])
}

async function reservePort() {
  const socket = net.createServer()
  await new Promise((done, fail) => {
    socket.once('error', fail)
    socket.listen(0, '127.0.0.1', done)
  })
  const port = socket.address().port
  await new Promise(done => socket.close(done))
  return port
}

function start(project, port, env, name = project) {
  const output = openSync(resolve(directory, `${name}.log`), 'a')
  const app = resolve(root, 'src', project)
  const assembly = resolve(app, 'bin/Debug/net10.0', `Nuplane.Portal${project === 'Portal' ? '' : '.' + project}.dll`)
  const child = spawn('dotnet', [assembly], {
    cwd: app,
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${port}`, ...env },
    stdio: ['ignore', output, output],
  })
  closeSync(output)
  services.unshift(child)
  return child
}

class TerminalOperationError extends Error {}

async function until(action, message, timeout = 90_000) {
  const deadline = Date.now() + timeout
  let last
  do {
    try {
      const value = await action()
      if (value) return value
    } catch (error) {
      if (error instanceof TerminalOperationError) throw error
      last = error
    }
    await delay(250)
  } while (Date.now() < deadline)
  throw new Error(message, { cause: last })
}

function checkHttp(url) {
  return until(async () => (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok, `Endpoint never became ready: ${url}`)
}

async function stop(child, signal) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise(done => child.once('exit', done))
  child.kill(signal)
  await exited
}

const [portalPort, workerPort, runnerPort] = await Promise.all(Array.from({ length: 3 }, reservePort))
const portalUrl = `http://127.0.0.1:${portalPort}`
const runnerUrl = `http://127.0.0.1:${runnerPort}`
let browser
try {
  const keycloakSource = JSON.parse(await readFile(resolve(root, 'src/AppHost/Realms/nuplane-realm.json'), 'utf8'))
  keycloakSource.clients[0].redirectUris = [portalUrl + '/signin-oidc']
  const realm = resolve(directory, 'realm.json')
  await writeFile(realm, JSON.stringify(keycloakSource))
  const keycloak = container('-p', '127.0.0.1::8080', '-v', realm + ':/opt/keycloak/data/import/nuplane-realm.json:ro',
    'quay.io/keycloak/keycloak:26.5.6', 'start-dev', '--import-realm')
  const registry = container('-p', '127.0.0.1::5000', 'registry:2')
  const issuer = `http://127.0.0.1:${publishedPort(keycloak, 8080)}/realms/nuplane`
  const repositoryHost = `127.0.0.1:${publishedPort(registry, 5000)}`

  let connection = `Data Source=${resolve(directory, 'portal.db')};Foreign Keys=True`
  if (provider === 'SqlServer') {
    const secret = 'Qa_' + randomBytes(16).toString('hex') + '!2'
    const sql = container('--platform', 'linux/amd64', '-p', '127.0.0.1::1433',
      '-e', 'ACCEPT_EULA=Y', '-e', 'MSSQL_SA_PASSWORD=' + secret,
      'mcr.microsoft.com/mssql/server:2022-CU18-ubuntu-22.04')
    await until(() => run(['docker', 'exec', sql, '/opt/mssql-tools18/bin/sqlcmd', '-S', 'localhost',
      '-U', 'sa', '-P', secret, '-C', '-Q', 'select 1'], false).includes('(1 rows affected)'), 'SQL Server did not start')
    connection = `Server=127.0.0.1,${publishedPort(sql, 1433)};Database=NuplanePortal;User Id=sa;Password=${secret};TrustServerCertificate=true`
  }
  const common = {
    ConnectionStrings__Portal: connection, Portal__Database: provider, Portal__Artifacts: artifacts,
    Runner__Token: token, Logging__LogLevel__Default: 'Warning',
    Logging__LogLevel__Microsoft_EntityFrameworkCore_Database_Command: 'Warning',
  }
  await checkHttp(issuer + '/.well-known/openid-configuration')
  start('Runner', runnerPort, { ...common, Runner__Registry: repositoryHost })
  await checkHttp(runnerUrl + '/health')
  start('Portal', portalPort, {
    ...common, Identity__Authority: issuer, Identity__ClientSecret: 'nuplane-local-development',
    Portal__Seed: 'true', ASPNETCORE_WEBROOT: resolve(root, 'src/Web/dist'),
  })
  await checkHttp(portalUrl + '/health')
  const marker = resolve(directory, 'accepted-before-crash.txt')
  const workerEnv = { ...common, Runner__Endpoint: runnerUrl + '/' }
  const worker = start('Worker', workerPort, { ...workerEnv, Testing__PauseDispatchFile: marker })
  await checkHttp(`http://127.0.0.1:${workerPort}/health`)

  run(['dotnet', 'pack', 'src/HelloFeature', '-o', directory, '--nologo'])
  browser = await chromium.launch({ executablePath: process.env.PORTAL_BROWSER_EXECUTABLE || undefined })
  async function login(username, expectedOrganization) {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(portalUrl)
    await page.getByRole('link', { name: 'Sign in', exact: true }).click()
    await page.locator('#username').fill(username)
    await page.locator('#password').fill('nuplane-local-only')
    await page.locator('#kc-login').click()
    try {
      await page.getByRole('heading', { name: 'hello-host' }).waitFor({ timeout: 10_000 })
    } catch (error) {
      throw new Error('After sign-in: ' + (await page.locator('body').innerText()).slice(0, 1000), { cause: error })
    }
    const projects = await (await context.request.get(portalUrl + '/api/projects')).json()
    assert.deepEqual(projects.map(project => project.organization), [expectedOrganization])
    const { csrfToken } = await (await context.request.get(portalUrl + '/api/session')).json()
    const project = projects[0]
    const api = `${portalUrl}/api/orgs/${project.organizationId}/projects/${project.id}`
    return { context, page, project, api, csrfToken }
  }

  assert.equal((await fetch(portalUrl + '/api/projects')).status, 401)
  const acme = await login('acme-dev', 'Acme Engineering')
  const contoso = await login('contoso-dev', 'Contoso Engineering')
  const opId = page => new URL(page.url()).searchParams.get('operation')
  const waitStatus = (actor, id, status = 'Succeeded') => until(async () => {
    const response = await actor.context.request.get(actor.api + '/operations/' + id)
    if (!response.ok()) return
    const operation = await response.json()
    if (operation.status === 'Failed') throw new TerminalOperationError(operation.error ?? 'Operation failed')
    return operation.status === status ? operation : null
  }, `Operation ${id} did not reach ${status}`)
  const waitNewOperation = (actor, prior) =>
    until(() => opId(actor.page) && opId(actor.page) !== prior && opId(actor.page), 'Browser did not navigate to the operation')

  await acme.page.getByLabel('Package archive').setInputFiles(resolve(directory, 'Acme.Hello.0.1.0.nupkg'))
  await acme.page.getByRole('button', { name: 'Review build plan' }).click()
  const planId = await waitNewOperation(acme, null)
  const plan = await waitStatus(acme, planId)
  assert.ok(plan.result.plan.packages.some(pkg => pkg.id.toLowerCase() === 'acme.hello' && pkg.version === '0.1.0'))
  assert.match(plan.result.plan.baseImageDigest, /@sha256:[a-f0-9]{64}$/)
  assert.equal((await acme.context.request.get(acme.api + '/operations/' + planId + '/inputs')).status(), 200)
  for (const target of [acme.api, contoso.api]) {
    for (const suffix of ['', '/logs', '/inputs'])
      assert.equal((await contoso.context.request.get(target + '/operations/' + planId + suffix)).status(), 404)
    assert.equal((await contoso.context.request.post(target + '/builds/' + planId,
      { headers: { 'X-CSRF': contoso.csrfToken } })).status(), 404)
  }
  assert.equal((await acme.context.request.post(acme.api + '/builds/' + planId)).status(), 400)

  await acme.page.getByRole('button', { name: 'Build image' }).click()
  const buildId = await waitNewOperation(acme, planId)
  const executionId = await until(async () => {
    const value = (await readFile(marker, 'utf8')).trim()
    return /^[a-f0-9]{32}$/.test(value) && value
  }, 'The worker did not reach the crash failpoint')
  const id = value => value.replaceAll('-', '')
  const jobs = resolve(artifacts, id(acme.project.organizationId), id(acme.project.id), 'jobs')
  const jobDir = resolve(jobs, id(buildId))
  const runnerResponse = await fetch(`${runnerUrl}/jobs/${acme.project.organizationId}/${acme.project.id}/${buildId}`,
    { headers: { Authorization: 'Bearer ' + token } })
  assert.equal(runnerResponse.status, 200)
  assert.equal((await runnerResponse.json()).executionId, executionId)
  assert.equal(executionId, id(buildId))
  assert.equal((await waitStatus(acme, buildId, 'Queued')).externalExecutionId, null)
  await until(async () => { await access(resolve(jobDir, 'started.json')); return true }, 'The runner did not start the build')
  const started = await readFile(resolve(jobDir, 'started.json'), 'utf8')

  await stop(worker, 'SIGKILL')
  start('Worker', workerPort, workerEnv, 'Worker-restarted')
  await acme.page.reload()
  const build = await waitStatus(acme, buildId)
  assert.equal(build.externalExecutionId, executionId)
  assert.equal(await readFile(resolve(jobDir, 'started.json'), 'utf8'), started)
  assert.equal((await readdir(jobs)).length, 2)
  assert.equal((await contoso.context.request.get(acme.api + '/operations/' + buildId + '/logs')).status(), 404)

  await acme.page.getByRole('button', { name: 'Publish candidate' }).click()
  const publishId = await waitNewOperation(acme, buildId)
  const publication = await waitStatus(acme, publishId)
  const image = publication.result.image
  assert.match(image, /@sha256:[a-f0-9]{64}$/)
  localImages.push(image, image.split('@')[0] + ':candidate-' + id(buildId), 'nuplane-local/candidate:' + id(buildId))
  await acme.page.getByTestId('candidate-commands').waitFor()
  assert.ok((await acme.page.getByTestId('candidate-commands').textContent()).includes(image))

  docker('pull', image)
  const sample = container('-p', '127.0.0.1::8080', image)
  const endpoint = `http://127.0.0.1:${publishedPort(sample, 8080)}/demo/hello`
  const output = await until(async () => {
    const response = await fetch(endpoint)
    return response.ok && await response.text()
  }, 'The published digest did not serve its sample HTTP route')
  assert.equal(output, 'Hello from the Nuplane developer portal.')
  console.log(`${provider}: real sign-in, tenant isolation, worker kill/recovery, one runner execution, and digest-pinned HTTP response passed.`)
} finally {
  await browser?.close()
  for (const child of services) await stop(child, 'SIGKILL')
  for (const containerId of containers) run(['docker', 'rm', '-f', containerId], false)
  for (const image of localImages) run(['docker', 'image', 'rm', image], false)
  console.log('Test logs: ' + directory)
}
