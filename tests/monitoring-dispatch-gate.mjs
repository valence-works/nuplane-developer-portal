import http from 'node:http'
import assert from 'node:assert/strict'

// Hold the real runner's response on loopback. Docker has already completed the operation.
// Only the test worker uses this transport. Portal reads and owner changes go directly to their services.
export async function monitoringDispatchGate(runnerUrl) {
  let gate, unavailable
  const server = http.createServer((incoming, outgoing) => {
    if (unavailable && incoming.url.endsWith(unavailable)) {
      incoming.resume()
      outgoing.writeHead(503).end()
      return
    }
    const upstream = http.request(new URL(incoming.url,runnerUrl), { method:incoming.method, headers:incoming.headers }, async response => {
      const current = gate
      if (!current || !incoming.url.endsWith(current.suffix)) {
        outgoing.writeHead(response.statusCode,response.headers)
        response.pipe(outgoing)
        return
      }
      const chunks = []
      for await (const chunk of response) chunks.push(chunk)
      const body = Buffer.concat(chunks)
      if (gate === current && response.statusCode === 200 && JSON.parse(body).state === current.state) {
        current.arrive()
        await current.released
      }
      outgoing.writeHead(response.statusCode,response.headers).end(body)
    })
    upstream.on('error', () => outgoing.writeHead(502).end())
    incoming.pipe(upstream)
  })
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve))
  return {
    url:'http://127.0.0.1:' + server.address().port + '/',
    hold(suffix,state) {
      assert.equal(gate,undefined)
      let arrive, release, timer
      const arrived = new Promise((resolve,reject) => {
        arrive = resolve
        timer = setTimeout(() => reject(new Error('Missing runner response: ' + suffix + ' ' + state)),65000)
      })
      const released = new Promise(resolve => { release = resolve })
      gate = {suffix,state,arrive,released}
      return { arrived, release() { clearTimeout(timer); gate = undefined; release() } }
    },
    unavailable(suffix) {
      assert.equal(unavailable,undefined)
      unavailable = suffix
      return () => { unavailable = undefined }
    },
    close() { server.closeAllConnections(); server.close() },
  }
}
