import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, utimes, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = resolve(root, '.artifacts/tests')
await mkdir(output, { recursive: true })
const artifacts = await mkdtemp(resolve(output, 'berth-'))
const org = randomUUID()
const project = randomUUID()
const launch = { id: randomUUID(), publicationId: randomUUID(), containerPort: 5000, appPath: '/v2/' }
const key = randomBytes(24).toString('hex')
const compact = value => value.replaceAll('-', '')
const name = `packboat-${compact(org)}-${compact(project)}-${compact(launch.id)}`
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
const socket = createServer().listen(0, '127.0.0.1')
await once(socket, 'listening')
const origin = `http://127.0.0.1:${socket.address().port}`
await new Promise(resolve => socket.close(resolve))
const berth = `${origin}/berths/${org}/${project}`
const assemblies = resolve(root, 'src/Runner/bin/Debug/net10.0')
let registry
let destination
let runner
let instance
let unrelated

async function until(read, description) {
  const end = Date.now() + 30000
  while (Date.now() < end) {
    if (await read()) return
    await delay(100)
  }
  throw Error('Timed out waiting for ' + description)
}

async function startRunner(host) {
  const env = { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: origin,
    Runner__Token: key, Runner__Registry: destination, Portal__Artifacts: artifacts,
    Logging__LogLevel__Default: 'Warning' }
  if (host) {
    delete env.DOCKER_CONTEXT
    env.DOCKER_HOST = host
  }
  runner = spawn('dotnet', [resolve(assemblies, 'Nuplane.Portal.Runner.dll')], { cwd: assemblies, env, stdio: 'ignore' })
  await until(() => fetch(origin + '/health').then(r => r.ok, () => false), 'local runner')
}

async function stopRunner() {
  if (!runner || runner.exitCode !== null || runner.signalCode !== null) return
  const exit = once(runner, 'exit')
  runner.kill('SIGTERM')
  await exit
}

async function send(path, method = 'GET', body) {
  return fetch(berth + path, { method, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body) })
}

const runnerHeaders = { Authorization: 'Bearer ' + key }
async function retained(path = '', base = berth) {
  const response = await fetch(base + '/launches' + path, { headers: runnerHeaders })
  const text = await response.text()
  assert.equal(response.status, 200, text)
  return JSON.parse(text)
}

async function checkHistoryLimit(image) {
  // Seed the existing disk format in another project, without executing 24 containers.
  const historyProject = randomUUID()
  const scope = `${origin}/berths/${org}/${historyProject}`
  const directory = resolve(artifacts, compact(org), compact(historyProject))
  const archives = resolve(directory, 'berth-history')
  await mkdir(archives, { recursive: true })
  const ids = []
  for (let i = 0; i < 23; i++) {
    const id = randomUUID()
    ids.push(id)
    const file = resolve(archives, compact(id) + '.json')
    await writeFile(file, JSON.stringify({ launch: { ...launch, id, appPath: '/archive/' + i }, image, status: 'Failed', error: 'Attempt ' + i }))
    // Legacy archives have no timestamp field. Their mtimes set a unique recency order.
    const time = new Date(Date.UTC(2020, 0, 1, 0, i))
    await utimes(file, time, time)
  }
  // The latest pointer wins even when its mtime predates the archives.
  const currentFile = resolve(directory, 'berth.json')
  await writeFile(currentFile, JSON.stringify({ launch, image, status: 'Stopped' }))
  const olderTime = new Date(Date.UTC(2019, 0, 1))
  await utimes(currentFile, olderTime, olderTime)
  assert.equal((await retained('/' + launch.id, scope)).run.status, 'Stopped')
  const records = await retained('', scope)
  assert.deepEqual(records.map(record => record.run.launch.id), [launch.id, ...ids.slice(-19).reverse()])
  assert.equal(records[0].isLatest, true)
  assert.ok(records.slice(1).every(record => record.isLatest === false))
  const oldest = await retained('/' + ids[0], scope)
  assert.equal(oldest.isLatest, false)
  assert.equal(oldest.run.launch.appPath, '/archive/0')
  assert.equal(oldest.run.error, 'Attempt 0')
}

async function observe(status) {
  let current
  await until(async () => {
    const response = await send('')
    assert.equal(response.status, 200)
    current = (await response.json()).run
    return current?.status === status
  }, status)
  return current
}

const route = '/' + launch.id
try {
  registry = docker('run', '-d', '-p', '127.0.0.1::5000', 'registry:2')
  destination = docker('port', registry, '5000/tcp')
  await until(() => fetch('http://' + destination + '/v2/').then(r => r.ok, () => false), 'test registry')
  const tag = destination + '/fixture:local'
  // Serve a known local fixture using the same registry binary/configuration as the test service.
  // A fresh scratch image also works on engines with lazy or partial upstream image indexes.
  const fixture = resolve(artifacts, 'fixture')
  await mkdir(fixture)
  docker('cp', registry + ':/bin/registry', resolve(fixture, 'registry'))
  docker('cp', registry + ':/etc/docker/registry/config.yml', resolve(fixture, 'config.yml'))
  await writeFile(resolve(fixture, 'Dockerfile'), 'FROM scratch\nCOPY registry /registry\nCOPY config.yml /config.yml\nENTRYPOINT ["/registry","serve","/config.yml"]\n')
  docker('build', '--network=none', '-q', '-t', tag, fixture)
  docker('push', tag)
  const manifest = 'http://' + destination + '/v2/fixture/manifests/'
  const headers = { Accept: 'application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json' }
  const digest = (await fetch(manifest + 'local', { headers })).headers.get('docker-content-digest')
  assert.match(digest, /^sha256:[0-9a-f]{64}$/)
  const image = destination + '/fixture@' + digest

  await startRunner()
  assert.equal((await fetch(berth)).status, 401)
  const journal = resolve(artifacts, compact(org), compact(project), 'berth.json')
  assert.deepEqual(await retained(), [])
  assert.equal((await send('/launches' + route)).status, 404)
  await assert.rejects(readFile(journal), { code: 'ENOENT' })
  const absent = { launch: { id: randomUUID(), publicationId: randomUUID(), containerPort: 5123, appPath: '/failed-pull' },
    image: destination + '/fixture@sha256:' + '0'.repeat(64) }
  assert.equal((await send('', 'POST', absent)).status, 202)
  const failure = await observe('Failed')
  assert.equal(failure.containerId, null)
  assert.equal(failure.image, absent.image)
  assert.deepEqual(failure.launch, absent.launch)
  assert.match(failure.error, /pull/)
  assert.equal((await send('/' + absent.launch.id + '/logs')).status, 404)

  for (const path of ['/launches', '/launches/' + absent.launch.id]) {
    assert.equal((await fetch(berth + path)).status, 401)
    assert.equal((await fetch(berth + path, { headers: { Authorization: 'Bearer invalid' } })).status, 401)
  }
  assert.deepEqual(await retained('/' + absent.launch.id), { isLatest: true, run: failure })

  // A non-Packboat container occupying the generated name must never be adopted or removed.
  const collision = { ...launch, id: randomUUID(), containerPort: 5001, appPath: '/failed-create' }
  const collisionName = `packboat-${compact(org)}-${compact(project)}-${compact(collision.id)}`
  unrelated = docker('create', '--name', collisionName, image)
  assert.equal((await send('', 'POST', { launch: collision, image })).status, 202)
  const rejected = await observe('Failed')
  assert.match(rejected.error, /create/)
  assert.equal(rejected.containerId, null)
  assert.equal((await send('/' + collision.id + '/remove', 'POST')).status, 409)
  assert.equal(docker('inspect', '--format', '{{.State.Status}}', unrelated), 'created')

  // Both retries use the reviewed key; Docker creates only one named instance.
  const body = { launch, image }
  const accepted = await Promise.all([send('', 'POST', body), send('', 'POST', body)])
  assert.deepEqual(accepted.map(r => r.status), [202, 202])
  assert.equal((await accepted[0].json()).launch.id, launch.id)
  const running = await observe('Running')
  instance = running.containerId
  assert.equal(instance, docker('inspect', '--format', '{{.Id}}', name))
  const started = docker('inspect', '--format', '{{.State.StartedAt}}', instance)
  assert.equal(running.health, null)
  const endpoint = `http://127.0.0.1:${running.hostPort}/v2/`
  await until(() => fetch(endpoint).then(r => r.ok, () => false), 'digest-pinned HTTP service')
  assert.match((await (await send(route + '/logs')).json()).text, /listening/i)
  assert.equal((await send('', 'POST', { ...body, launch: { ...launch, appPath: '/changed' } })).status, 409)
  assert.equal((await send(route + '/remove', 'POST')).status, 409)
  const archive = [{ isLatest: false, run: rejected }, { isLatest: false, run: failure }]
  const current = { isLatest: true, run: running }
  assert.deepEqual(await retained(), [current, ...archive])
  assert.deepEqual(await retained(route), current)
  assert.deepEqual(await retained('/' + collision.id), archive[0])
  assert.deepEqual(await retained('/' + absent.launch.id), archive[1])
  for (const foreign of [`${origin}/berths/${randomUUID()}/${project}`, `${origin}/berths/${org}/${randomUUID()}`]) {
    assert.deepEqual(await retained('', foreign), [])
    assert.equal((await fetch(foreign + '/launches/' + absent.launch.id, { headers: runnerHeaders })).status, 404)
  }
  assert.equal((await send('', 'POST', absent)).status, 409)
  assert.equal(docker('inspect', '--format', '{{.State.StartedAt}}', instance), started)

  await stopRunner()
  // A pre-upgrade journal can say Starting while Docker already runs the container.
  const legacy = { launch, image, status: 'Starting' }
  await writeFile(journal, JSON.stringify(legacy))
  await startRunner('unix://' + resolve(artifacts, 'unavailable.sock'))
  assert.equal((await send('')).status, 503)
  const freshBerth = `${origin}/berths/${org}/${randomUUID()}`
  assert.equal((await fetch(freshBerth, { headers: { Authorization: 'Bearer ' + key } })).status, 503)
  assert.equal((await send('', 'POST', body)).status, 503)
  assert.deepEqual(await retained('', freshBerth), [])
  const persisted = await retained(route)
  assert.equal(persisted.isLatest, true)
  assert.equal(persisted.run.status, 'Starting')
  assert.equal(persisted.run.image, image)
  assert.deepEqual(persisted.run.launch, launch)
  assert.equal(persisted.run.containerId, null)
  assert.deepEqual(await retained(), [persisted, ...archive])
  assert.deepEqual(await retained('/' + absent.launch.id), archive[1])
  assert.equal(await readFile(journal, 'utf8'), JSON.stringify(legacy))
  await checkHistoryLimit(image)

  await stopRunner()
  await startRunner()
  // Even when Docker is available, a journal GET returns the stored observation. Only
  // the live Berth GET should reconcile this legacy Starting record against the daemon.
  assert.deepEqual(await retained(route), persisted)
  assert.equal(await readFile(journal, 'utf8'), JSON.stringify(legacy))
  assert.equal(docker('inspect', '--format', '{{.State.StartedAt}}', instance), started)
  assert.equal((await observe('Running')).containerId, instance)
  assert.equal((await send(route + '/stop', 'POST')).status, 202)
  assert.equal((await observe('Stopped')).containerId, instance)
  assert.equal(docker('inspect', '--format', '{{.State.Status}}', instance), 'exited')
  assert.equal((await send('', 'POST', { ...body, launch: { ...launch, id: randomUUID() } })).status, 409)
  assert.equal((await send(route + '/restart', 'POST')).status, 202)
  assert.equal((await observe('Running')).containerId, instance)
  docker('kill', instance)
  assert.equal((await observe('Exited')).exitCode, 137)
  assert.equal((await send(route + '/remove', 'POST')).status, 202)
  const removed = await observe('Removed')
  assert.equal(removed.containerId, null)
  assert.equal(docker('ps', '-aq', '--filter', 'id=' + instance), '')
  assert.deepEqual(await retained(), [{ isLatest: true, run: removed }, ...archive])
  assert.deepEqual(await retained('/' + absent.launch.id), archive[1])
  assert.equal((await (await send('', 'POST', body)).json()).status, 'Removed')
  assert.equal((await send('', 'POST', absent)).status, 409)
  assert.equal((await fetch(manifest + digest, { headers, method: 'HEAD' })).status, 200)
  console.log('Read-only recovery passed: exact scoped records, newest-first bounded legacy history, archived replay rejection, and unchanged observations through offline/online restarts.')
  console.log('Real Docker passed: exact digest, failed pull, concurrent replay, HTTP endpoint, logs, offline and legacy journal recovery, retained stop, same-instance restart, external exit, explicit removal and retained registry image.')
} finally {
  await stopRunner()
  // Only test-created targets are removed. A registry fixture declares an anonymous data volume.
  if (!instance) instance = docker('ps', '-aq', '--filter', `name=^${name}$`)
  if (instance && docker('ps', '-aq', '--filter', 'id=' + instance)) docker('rm', '-fv', instance)
  if (unrelated) docker('rm', '-fv', unrelated)
  if (destination) {
    const tag = destination + '/fixture:local'
    if (docker('image', 'ls', '-q', tag)) docker('image', 'rm', tag)
  }
  if (registry) docker('rm', '-fv', registry)
}
