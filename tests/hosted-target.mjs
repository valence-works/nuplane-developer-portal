import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import https from 'node:https'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

async function listen(server) {
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  return '127.0.0.1:' + server.address().port
}

export async function createHostedTarget({ directory, docker, container, publishedPort, initialImage, initialContainer, until }) {
  const key = resolve(directory, 'fixture-ingress.key')
  const cert = resolve(directory, 'fixture-ingress.pem')
  execFileSync('openssl', ['req', '-new', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' })
  const certificate = await readFile(cert)
  const token = randomBytes(32).toString('hex')
  const calls = []
  let current = describe(initialContainer, initialImage)
  let approved
  let reject = false
  let offline = false
  let heldRead
  let heldDeployment

  function gate(label) {
    let entered = false
    const release = Promise.withResolvers()
    return {
      async pause() { entered = true; await release.promise },
      arrived: () => until(() => entered, 'The fixture never paused ' + label, 35_000),
      resume: release.resolve,
    }
  }

  async function pauseMarkedRead(request) {
    if (request.headers['x-packboat-fixture-hold'] === '1') await heldRead?.pause()
  }

  function describe(id, image) {
    return { id, image, revision: 'fixture-' + id.slice(0, 12), origin: 'http://127.0.0.1:' + publishedPort(id, 8080) }
  }
  async function serving(cell) {
    const response = await fetch(cell.origin + '/demo/hello', { signal: AbortSignal.timeout(2000) })
    const greeting = cell.image === initialImage ? 'Hello from the composed profile.' : 'Hello from the Nuplane developer portal.'
    return response.ok && (await response.text()) === greeting
  }
  async function launch(image, beforeSwitch) {
    const next = describe(container('-p', '127.0.0.1::8080', image), image)
    await until(() => serving(next), 'Fixture deployment did not serve its exact image', 25_000)
    await beforeSwitch?.pause()
    current = next
    return next
  }

  const ingress = https.createServer({ key: await readFile(key), cert: certificate }, async (request, response) => {
    if (request.method !== 'GET' || !['/', '/demo/hello'].includes(request.url)) return response.writeHead(404).end()
    try {
      const cell = current
      if (!cell.origin) return response.writeHead(503).end()
      const result = await fetch(cell.origin + '/demo/hello', { signal: AbortSignal.timeout(2000) })
      const body = await result.text()
      await pauseMarkedRead(request)
      response.writeHead(result.status, { 'Content-Type': 'text/plain', 'X-Fixture-Revision': cell.revision }).end(body)
    } catch { response.writeHead(502).end() }
  })
  const endpoint = 'https://' + await listen(ingress) + '/'
  const control = createServer(async (request, response) => {
    if (request.headers.authorization !== 'Bearer ' + token) return response.writeHead(401).end()
    function json(status, data) { response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data)) }
    try {
      if (request.method === 'GET' && request.url === '/observation') {
        if (offline) return json(503, {})
        const cell = current
        const image = docker('inspect', '--format', '{{.Config.Image}}', cell.id)
        const ready = Boolean(cell.origin) && await serving(cell)
        await pauseMarkedRead(request)
        return json(200, { state: ready ? 'Serving' : 'NotReady', revision: cell.stopped ? null : cell.revision, image: cell.stopped ? null : image,
          resourceVersion: createHash('sha256').update(cell.id + (cell.stopped ? '/stopped' : '')).digest('hex'),
          health: ready ? 'Healthy' : 'Unhealthy', endpoint: ready ? endpoint : null,
          version: ready || cell.failed ? cell.id : null })
      }
      if (request.method !== 'POST' || request.url !== '/deployments') return json(404, {})
      const body = []
      for await (const chunk of request) body.push(chunk)
      const { operation, input } = JSON.parse(Buffer.concat(body))
      if (!approved || input.image !== approved || input.previousVersion !== current.id) return json(409, {})
      calls.push({ operation, input })
      if (reject) { reject = false; return json(502, {}) }
      const next = await launch(input.image, heldDeployment)
      return json(200, { revision: next.revision, image: input.image })
    } catch { json(500, {}) }
  })
  const controlOrigin = 'http://' + await listen(control) + '/'
  return { token, controlOrigin, calls, endpoint, get revision() { return current.revision },
    allow(image) { approved = image }, rejectNext() { reject = true }, setOffline(value) { offline = value },
    holdRead() { return heldRead = gate('a marked read') },
    holdDeployment() { return heldDeployment = gate('the prepared deployment') },
    externalRoll() { return launch(initialImage) },
    stopFixtureDeployment() {
      if (current.id === initialContainer) throw new Error('Expected the dedicated fixture deployment.');
      docker('stop', current.id)
      current = { ...current, origin: null, stopped: true }
    },
    async failRevision() {
      const id = container('--entrypoint', 'dotnet', initialImage, '/missing-fixture-application.dll')
      await until(() => Number(docker('inspect', '--format', '{{.State.ExitCode}}', id)) > 0, 'Fixture revision did not fail')
      current = { id, revision: 'fixture-' + id.slice(0, 12), origin: null, failed: true }
    },
    readEndpoint(url, headers = {}) {
      if (new URL(url).origin !== new URL(endpoint).origin) throw new Error('Expected the controlled TLS ingress.')
      return new Promise((ok, fail) => https.get(url, { ca: certificate, headers }, response => {
        let body = ''
        response.setEncoding('utf8').on('data', chunk => body += chunk)
        response.once('end', () => ok({ status: response.statusCode, revision: response.headers['x-fixture-revision'], body }))
      }).once('error', fail))
    },
    async close() {
      await Promise.all([control, ingress].map(server => new Promise(ok => {
        server.close(ok)
        server.closeAllConnections()
      })))
    },
  }
}
