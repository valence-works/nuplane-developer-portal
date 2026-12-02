import { execFileSync, spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import net from 'node:net'
import { pathToFileURL } from 'node:url'

const manifest = JSON.parse(await readFile(new URL('../src/Persistence/Templates/monitoring/uptime-kuma-v1.json',import.meta.url)))

export async function openKumaDashboard(container) {
  if (!/^[a-f0-9]{64}$/.test(container)) throw Error('Use the full Kuma container ID from the action receipt.')
  const [id, image, mode, action, running] = execFileSync('docker',['inspect','--type','container','--format',
    '{{.Id}} {{.Config.Image}} {{.HostConfig.NetworkMode}} {{index .Config.Labels "io.packboat.action"}} {{.State.Running}}',container],
    {encoding:'utf8'}).trim().split(' ')
  if (id !== container || mode !== 'none' || action !== 'monitor' || running !== 'true' ||
      !Object.values(manifest.images).some(digest => image === manifest.artifact + '@' + digest))
    throw Error('The receipt must identify a running Packboat Kuma container on this Docker host.')

  const sockets = new Set()
  const server = net.createServer(socket => {
    sockets.add(socket)
    socket.setTimeout(8000, () => socket.destroy())
    socket.on('error', () => socket.destroy())
    socket.once('close', () => sockets.delete(socket))
    let input = Buffer.alloc(0)
    function authorize(chunk) {
      input = Buffer.concat([input,chunk])
      const end = input.indexOf('\r\n\r\n')
      if (end < 0 && input.length <= 16384) return
      socket.off('data',authorize)
      const headers = input.subarray(0,end).toString('latin1').split('\r\n').slice(1)
      const host = headers.filter(line => /^host:/i.test(line))
      const origin = headers.filter(line => /^origin:/i.test(line))
      const address = '127.0.0.1:' + server.address().port
      if (end < 0 || end > 16384 || host.length !== 1 || host[0].slice(5).trim() !== address ||
          origin.length > 1 || (origin.length === 1 && origin[0].slice(7).trim() !== 'http://' + address)) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        return
      }
      socket.setTimeout(0)
      const child = spawn('docker',['exec','-i',container,'node','-e',
        "const s=require('node:net').connect(3001,'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);s.on('error',()=>process.exit(1));s.on('close',()=>process.exit())"],
        {stdio:['pipe','pipe','ignore']})
      child.stdin.on('error', () => socket.destroy())
      child.on('error', () => socket.destroy())
      child.on('exit', () => socket.destroy())
      socket.once('close', () => child.kill())
      child.stdin.write(input)
      socket.pipe(child.stdin)
      child.stdout.pipe(socket)
    }
    socket.on('data',authorize)
  })
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve))
  return {
    url:'http://127.0.0.1:' + server.address().port,
    close() {
      for (const socket of sockets) socket.destroy()
      return new Promise(resolve => server.close(resolve))
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const dashboard = await openKumaDashboard(process.argv[2] ?? '')
    console.log(dashboard.url)
    process.once('SIGINT', () => void dashboard.close())
    process.once('SIGTERM', () => void dashboard.close())
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
