import { randomBytes } from 'node:crypto'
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
  let current = describe(initialContainer)
  let approved
  let reject = false
  let offline = false

  function describe(id) {
    return { id, revision: 'fixture-' + id.slice(0, 12), origin: 'http://127.0.0.1:' + publishedPort(id, 8080) }
  }
  async function serving(cell) {
    const response = await fetch(cell.origin + '/demo/hello', { signal: AbortSignal.timeout(2000) })
    return response.ok && (await response.text()) === 'Hello from the Nuplane developer portal.'
  }
  async function launch(image) {
    const next = describe(container('-p', '127.0.0.1::8080', image))
    await until(() => serving(next), 'Fixture deployment did not serve its exact image', 25_000)
    current = next
  }

  const ingress = https.createServer({ key: await readFile(key), cert: certificate }, async (request, response) => {
    if (request.method !== 'GET' || !['/', '/demo/hello'].includes(request.url)) return response.writeHead(404).end()
    try {
      if (!current.origin) return response.writeHead(503).end()
      const result = await fetch(current.origin + '/demo/hello', { signal: AbortSignal.timeout(2000) })
      response.writeHead(result.status, { 'Content-Type': 'text/plain', 'X-Fixture-Revision': current.revision }).end(await result.text())
    } catch { response.writeHead(502).end() }
  })
  const endpoint = 'https://' + await listen(ingress) + '/'
  const control = createServer(async (request, response) => {
    if (request.headers.authorization !== 'Bearer ' + token) return response.writeHead(401).end()
    function json(status, data) { response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data)) }
    try {
      if (request.method === 'GET' && request.url === '/observation') {
        if (offline) return json(503, {})
        const image = docker('inspect', '--format', '{{.Config.Image}}', current.id)
        const ready = Boolean(current.origin) && await serving(current)
        return json(200, { state: ready ? 'Serving' : 'NotReady', revision: current.revision, image,
          health: ready ? 'Healthy' : 'Unhealthy', endpoint: ready ? endpoint : null,
          version: ready || current.failed ? current.id : null })
      }
      if (request.method !== 'POST' || request.url !== '/deployments') return json(404, {})
      const body = []
      for await (const chunk of request) body.push(chunk)
      const { operation, input } = JSON.parse(Buffer.concat(body))
      if (!approved || input.image !== approved || input.previousVersion !== current.id) return json(409, {})
      calls.push({ operation, input })
      if (reject) { reject = false; return json(502, {}) }
      await launch(approved)
      return json(200, { revision: current.revision, image: approved })
    } catch { json(500, {}) }
  })
  const controlOrigin = 'http://' + await listen(control) + '/'
  return { token, controlOrigin, calls, endpoint, get revision() { return current.revision },
    allow(image) { approved = image }, rejectNext() { reject = true }, setOffline(value) { offline = value },
    externalRoll() { return launch(initialImage) },
    async failRevision() {
      const id = container('--entrypoint', 'dotnet', initialImage, '/missing-fixture-application.dll')
      await until(() => Number(docker('inspect', '--format', '{{.State.ExitCode}}', id)) > 0, 'Fixture revision did not fail')
      current = { id, revision: 'fixture-' + id.slice(0, 12), origin: null, failed: true }
    },
    readEndpoint(url) {
      if (new URL(url).origin !== new URL(endpoint).origin) throw new Error('Expected the controlled TLS ingress.')
      return new Promise((ok, fail) => https.get(url, { ca: certificate }, response => {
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
