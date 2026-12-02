import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { completeOrchardSetup } from './orchard-setup.mjs'

const { chromium } = createRequire(new URL('../src/Web/package.json', import.meta.url))('playwright')
const monitoring = new URL('../src/Persistence/Templates/monitoring/', import.meta.url)
const template = JSON.parse(await readFile(new URL('http-history-v1.json', monitoring)))
const probe = await readFile(new URL('endpoint-relay.py', monitoring), 'utf8')
const bridge = await readFile(new URL('http-binding.py', monitoring), 'utf8')
const images = {
  postgres: 'postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9',
  orchard: 'orchardproject/orchardcore-cms-linux@sha256:e07ef83b08db727bcfb024b9ed5a1f3650c0146835498a29206fa5a0c89756d2',
  kuma: { amd64: 'sha256:42cb991ea7745dfe700576731794746bc625b7a694ebd2eb0c7e75cd3c120a2f',
    arm64: 'sha256:40531fec1d263ba23e07325de2fe32a21a9631e058e2393de9afd5f92a0dacc7' }
}
const id = randomUUID()
const stem = 'pb-qualification-' + id
const dir = await mkdtemp(join(tmpdir(), 'packboat-connected-apps-'))
const evidence = new URL('../.artifacts/connected-applications/' + id + '/', import.meta.url)
await mkdir(evidence, { recursive: true })
const containers = new Set(), volumes = [], networks = [], sockets = new Set()
function docker(args, env = {}) {
  // Avoid including application settings or the inherited environment in errors.
  try { return execFileSync('docker', args, { env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
  catch { throw Error('Docker operation failed: ' + args.slice(0, 2).join(' ')) }
}
function start(args, env) { const result = docker(['run', '-d', '--label', 'io.packboat.qualification=' + id, ...args], env); containers.add(result); return result }
function remove(container) { docker(['rm', '-f', container]); containers.delete(container) }
function volume(suffix) { const name = docker(['volume', 'create', '--label', 'io.packboat.qualification=' + id, stem + '-' + suffix]); volumes.push(name); return name }
const mount = (name, path, ro = false) => ['--mount', 'type=volume,source=' + name + ',target=' + path + (ro ? ',readonly' : '')]
async function until(label, action, timeout = 120000) {
  const end = Date.now() + timeout
  do { try { const result = await action(); if (result) return result } catch {} await delay(500) } while (Date.now() < end)
  throw Error('Timed out waiting for ' + label)
}
const arch = docker(['version', '--format', '{{.Server.Arch}}'])
assert.ok(Object.hasOwn(images.kuma, arch))
const python = template.artifact + '@' + template.images['linux/' + arch]
const kumaImage = 'louislam/uptime-kuma@' + images.kuma[arch]
const credentials = randomBytes(32).toString('hex')
const site = 'Connected ' + id
let browser, portForward
try {
  const network = stem + '-application'
  docker(['network','create','--label','io.packboat.qualification=' + id,network]); networks.push(network)
  const pgdata = volume('pg'), appdata = volume('app'), history = volume('kuma'), binding = volume('binding')
  const secret = join(dir, 'password')
  await writeFile(secret, credentials, { mode: 0o444 })
  const pg = () => start(['--network',network,'--network-alias','database',...mount(pgdata,'/var/lib/postgresql/data'),
    '--mount','type=bind,source=' + secret + ',target=/run/secrets/postgres,readonly','-e','POSTGRES_PASSWORD_FILE=/run/secrets/postgres',
    '-e','POSTGRES_DB=orchard',images.postgres])
  let database = pg()
  const sql = query => docker(['exec',database,'psql','-U','postgres','-d','orchard','-Atc',query])
  await until('PostgreSQL 17', () => sql('SHOW server_version').startsWith('17.12'))
  const orchard = () => start(['--platform','linux/amd64','--network',network,'-p','127.0.0.1::80',...mount(appdata,'/app/App_Data'),
    '-e','HOME=/app/App_Data','-e','OrchardCore__Default__DatabaseProvider=Postgres','-e','OrchardCore__Default__RecipeName=Blog',
    '-e','OrchardCore__Default__Features__0=OrchardCore.HealthChecks','-e','OrchardCore__Default__ConnectionString',images.orchard],
    { OrchardCore__Default__ConnectionString: 'Host=database;Database=orchard;Username=postgres;Password=' + credentials })
  let app = orchard()
  const endpoint = () => 'http://' + docker(['port',app,'80/tcp']) + '/'
  async function pageText(url) { const r = await fetch(url,{signal:AbortSignal.timeout(6000)}); return r.ok && await r.text() }
  await until('Orchard setup page', () => pageText(endpoint()))
  await completeOrchardSetup(endpoint(),site)
  const siteReady = () => until('Blog site backed by PostgreSQL',async () => (await pageText(endpoint()))?.includes(site))
  await siteReady()
  const tables = Number(sql("select count(*) from pg_tables where schemaname='public'"))
  assert.ok(tables > 5)
  console.log('Orchard 3.0.1 served its configured Blog, with', tables, 'PostgreSQL application tables.')
  const appNetworks = () => docker(['inspect','--format','{{json .NetworkSettings.Networks}}',app])
  const before = appNetworks()
  const relay = () => start(['--network','container:' + app,'--read-only','--cap-drop','ALL','--security-opt','no-new-privileges',
    ...mount(binding,'/binding'),python,'python','-IBuc',probe,'80','/health/live'])
  let origin = relay()
  const kuma = () => start(['--network','none',...mount(history,'/app/data'),'-e','UPTIME_KUMA_DB_TYPE=sqlite',kumaImage])
  let monitor = kuma()
  const frontend = () => start(['--network','container:' + monitor,'--read-only','--cap-drop','ALL','--security-opt','no-new-privileges',
    ...mount(binding,'/binding',true),python,'python','-IBuc',bridge])
  let local = frontend()
  // Test-driver access to the private dashboard. Only the test host forwards loopback to Kuma's port 3001.
  portForward = net.createServer(socket => {
    sockets.add(socket)
    const child = spawn('docker',['exec','-i',monitor,'node','-e',
      "const s=require('node:net').connect(3001,'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);s.on('error',()=>process.exit(1));s.on('close',()=>process.exit())"],
      {stdio:['pipe','pipe','ignore']})
    socket.pipe(child.stdin); child.stdout.pipe(socket)
    child.stdin.on('error',()=>socket.destroy()); child.on('exit',()=>socket.destroy())
    socket.on('error',()=>{}); socket.on('close',()=>{sockets.delete(socket);child.kill()})
  })
  await new Promise((ok,fail)=>{portForward.once('error',fail);portForward.listen(0,'127.0.0.1',ok)})
  const dashboard='http://127.0.0.1:' + portForward.address().port
  await until('upstream Kuma dashboard',()=>pageText(dashboard))
  browser=await chromium.launch({executablePath:process.env.PORTAL_BROWSER_EXECUTABLE || undefined})
  const page=await browser.newPage({viewport:{width:1280,height:900}})
  await page.goto(dashboard); await page.getByPlaceholder('Username').fill('packboat')
  await page.locator('#floatingPassword').fill(credentials); await page.locator('#repeat').fill(credentials)
  await page.getByRole('button',{name:'Create',exact:true}).click()
  const login=async () => {
    await until('Kuma setup or dashboard',async()=> await page.getByRole('link',{name:/add new monitor/i}).isVisible() || await page.locator('[data-cy="login-button"]').isVisible() || await page.getByRole('button',{name:/log ?in/i}).isVisible())
    if (await page.getByRole('link',{name:/add new monitor/i}).isVisible()) return
    await page.getByPlaceholder('Username').fill('packboat');await page.getByPlaceholder('Password',{exact:true}).fill(credentials)
    await page.getByRole('button',{name:/log ?in/i}).click()
  }
  await login()
  await page.getByRole('link',{name:/add new monitor/i}).click()
  await page.locator('#name').fill('Orchard availability');await page.locator('#url').fill('http://127.0.0.1:9081/probe')
  await page.locator('#interval').fill('20');await page.getByTestId('save-button').click()
  await page.waitForURL(/dashboard\/\d+/)
  // Read only the monitor's own state. Its UI created the check and its scheduler wrote every heartbeat.
  const historySql=statement=>docker(['exec',monitor,'node','-e',
    "const d=new(require('@louislam/sqlite3').Database)('/app/data/kuma.db',1);d.all(process.argv[1],(e,r)=>{if(e)process.exitCode=1;else console.log(JSON.stringify(r));d.close()})",statement])
  async function observed(expected,after=0) { return until('Kuma heartbeat ' + expected,()=>{
    const [row]=JSON.parse(historySql('SELECT id,status FROM heartbeat WHERE monitor_id=1 ORDER BY id DESC LIMIT 1'))
    return row?.status===expected && row.id>after ? row.id : null
  }) }
  async function captureStatus(status, name) {
    await page.getByTestId('monitor-status').filter({hasText:new RegExp('^' + status + '$')}).waitFor()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({path:new URL('monitor-' + name + '.png',evidence).pathname,animations:'disabled'})
  }
  const up=await observed(1)
  await captureStatus('Up','up')
  assert.equal(appNetworks(),before)
  assert.equal(docker(['inspect','--format','{{.HostConfig.NetworkMode}}',monitor]),'none')
  docker(['stop',app]); const down=await observed(0,up)
  await captureStatus('Down','down')
  remove(origin);remove(app);remove(database)
  database=pg();await until('retained PostgreSQL tables',()=>Number(sql("select count(*) from pg_tables where schemaname='public'"))===tables)
  app=orchard();await siteReady();origin=relay()
  const recovered=await observed(1,down)
  remove(local);remove(monitor);monitor=kuma();local=frontend()
  const reopened=await observed(1,recovered)
  assert.equal(JSON.parse(historySql('SELECT COUNT(*) AS n FROM heartbeat WHERE id IN (' + [up,down,recovered].join(',') + ')'))[0].n,3)
  await page.reload();await login();await page.goto(dashboard+'/dashboard/1');await page.getByText('Orchard availability',{exact:true}).last().waitFor()
  await captureStatus('Up','recovered')
  await writeFile(new URL('receipt.json',evidence),JSON.stringify({platform:'linux/'+arch,orchardPlatform:'linux/amd64',images:{postgres:images.postgres,orchard:images.orchard,kuma:kumaImage,relay:python},tables,heartbeatIds:{up,down,recovered,reopened},kumaConfiguration:'upstream dashboard',kumaDatabase:'SQLite',appDatabase:'PostgreSQL'},null,2))
  console.log('Kuma recorded UP, DOWN and UP through the selected endpoint. Replacements retained the Blog, PostgreSQL tables and Kuma history.',evidence.pathname)
} finally {
  await browser?.close()
  for (const socket of sockets) socket.destroy()
  portForward?.close()
  for(const container of [...containers].reverse()) remove(container)
  for(const name of volumes.reverse()) docker(['volume','rm',name])
  for(const name of networks) docker(['network','rm',name])
  await rm(dir,{recursive:true})
}
