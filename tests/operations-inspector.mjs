import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function proveOperationsInspector({owner, developer, outsider, portalUrl, directory}) {
  const org = owner.project.organizationId
  const headers = { 'X-CSRF': owner.csrfToken }
  const api = portalUrl + '/api/orgs/' + org
  const config = await (await owner.context.request.get(api + '/workspace')).json()
  async function register(kind, name, address) {
    const response = await owner.context.request.post(api + '/workspace/resources', { headers, data:{kind,name,address} })
    assert.equal(response.status(),201,'Create the test resource')
    return (await response.json()).id
  }
  const baseImageId = await register('BaseImage','Inventory base',config.suggestedBaseImage)
  const registryId = await register('Registry','Inventory registry',config.developmentRegistry)
  const additional = await owner.context.request.post(api + '/workspace/projects', {
    headers, data:{name:'Inventory production',shellSettings:'{}',repository:'inventory/production',baseImageId,registryId},
  })
  assert.equal(additional.status(),201,'Create the second image project')
  const project = await additional.json()
  async function create(path, data) {
    const response = await owner.context.request.put(api + '/system/' + path + '/' + randomUUID(), {
      headers, data:{expectedRevision:0,...data},
    })
    assert.equal(response.status(),201,'Create the test '+ path)
    return response.json()
  }
  const service = await create('services', {name:'Inventory service'})
  for (const [name, projectId] of [['Staging',owner.project.id],['Production',project.id]]) {
    const env = await create('environments', { name })
    await create('placements', {serviceId:service.id,environmentId:env.id,projectId,hostedDeploymentId:null})
  }
  await verifyOperationsInspector({owner, developer, outsider, portalUrl, directory, organizationId:org, service})
}

export async function verifyOperationsInspector({owner, developer, outsider, portalUrl, directory, organizationId, service}) {
  const api = portalUrl + '/api/orgs/' + organizationId + '/system'
  const response = await developer.context.request.get(api)
  assert.equal(response.status(), 200)
  const data = await response.json()
  const scope = name => data.environments.find(environment => environment.name===name)
  const placed = name => data.placements.find(p => p.serviceId===service.id && p.environmentId===scope(name).id)
  const staging = placed('Staging'), production = placed('Production')
  assert.notEqual(staging.projectId,production.projectId)
  const missingResponse = await owner.context.request.put(api + '/environments/' + randomUUID(), {
    headers:{'X-CSRF':owner.csrfToken}, data:{expectedRevision:0,name:'No Inventory placement'},
  })
  assert.equal(missingResponse.status(),201)
  const missing = await missingResponse.json()
  const run = JSON.parse(await readFile(new URL('../docs/reviews/connected-services/observation.json', import.meta.url), 'utf8'))
  const recorded = await owner.context.request.post(api + '/connected-service-runs', {
    headers:{'X-CSRF':owner.csrfToken}, data:run,
  })
  assert.equal(recorded.status(),201,'Record the archived observation')
  const credentials = await developer.context.storageState()
  const context = await developer.context.browser().newContext({storageState:{...credentials,origins:[]},
    viewport:{width:1440,height:940},reducedMotion:'reduce'})
  const page = await context.newPage()
  const writes = [], errors = []
  page.on('request',req => {
    if (new URL(req.url()).pathname.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(req.method())) writes.push(req.method())
  })
  page.on('pageerror',error => errors.push(error.message))
  const node = 'service:' + service.id
  const url = (view, placement = staging, more = {}) => portalUrl + '/?' + new URLSearchParams({
    view, organization:organizationId, project:placement.projectId, mapEnvironment:placement.environmentId, mapNode:node,...more,
  })
  const inspector = page.getByRole('complementary',{name:'Dependency inspector'})
  const realization = inspector.getByRole('region',{name:'Environment placement'})
  const environments = page.getByRole('combobox',{name:'Environment',exact:true})
  const surfaces = page.getByRole('navigation',{name:'Resource views'})
  const top = page.getByRole('navigation',{name:'Packboat'})
  async function expectPlacement(placement) {
    await inspector.getByRole('heading',{name:service.name,exact:true}).waitFor()
    await realization.getByText(placement.id,{exact:true}).waitFor()
    await realization.getByText(data.environments.find(e=>e.id===placement.environmentId).name,{exact:true}).waitFor()
    assert.equal(await environments.inputValue(),placement.environmentId)
    assert.equal(new URL(page.url()).searchParams.get('mapNode'),node)
  }
  const screenshot = name => page.screenshot({path:join(directory,'operations-'+name+'.png'),fullPage:true,animations:'disabled'})
  try {
    await page.goto(url('business-map'))
    await expectPlacement(staging)
    await screenshot('business-map')
    await top.getByRole('link',{name:'Workbench',exact:true}).click()
    await expectPlacement(staging)
    await page.getByRole('heading',{name:'Releases',exact:true}).waitFor()
    await environments.focus()
    await environments.selectOption(production.environmentId)
    await expectPlacement(production)
    assert.equal(new URL(page.url()).searchParams.get('project'),production.projectId)
    assert.equal(await environments.evaluate(node => node === document.activeElement),true)
    await screenshot('workbench')
    await page.goBack()
    await expectPlacement(staging)
    await page.goForward()
    await expectPlacement(production)
    await top.getByRole('link',{name:'Harbor',exact:true}).click()
    await expectPlacement(production)
    await page.getByRole('region',{name:'Artisan Harbor',exact:true}).waitFor()
    const harborUrl = page.url()
    await page.reload()
    await expectPlacement(production)
    assert.equal(page.url(),harborUrl)
    await page.locator('.harbor-mesh').evaluate(async el => {
      const urls = [...el.querySelectorAll('img,svg image')].map(img=>img.getAttribute('src') || img.getAttribute('href'))
      await Promise.all([...new Set(urls.filter(url=>url && !url.startsWith('#')))].map(async url=>{
        const img=new Image(); img.src=url; await img.decode()
      }))
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    })
    await screenshot('harbor')
    await page.getByRole('link',{name:'Connected services',exact:true}).click()
    await page.getByRole('button',{name:'Inspect heartbeat #'+run.heartbeats[1].id,exact:true}).click()
    const historyUrl = page.url()
    const history = page.getByRole('region',{name:'Incident assessment'})
    await history.getByText('Expected stop',{exact:true}).first().waitFor()
    await top.getByRole('link',{name:'Workbench',exact:true}).click()
    await history.getByText('Expected stop',{exact:true}).first().waitFor()
    assert.equal(new URL(page.url()).searchParams.get('observation'),run.runId)
    assert.equal(new URL(page.url()).searchParams.get('heartbeat'),String(run.heartbeats[1].id))
    await page.goBack()
    await history.getByText('Expected stop',{exact:true}).first().waitFor()
    assert.equal(page.url(),historyUrl)
    await page.getByRole('link',{name:'Return to Harbor',exact:true}).click()
    await expectPlacement(production)

    await page.setViewportSize({width:320,height:780})
    await expectPlacement(production)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Harbor context overflowed')
    await page.evaluate(() => window.scrollTo(0,0))
    await page.screenshot({path:join(directory,'operations-compact-harbor.png'),animations:'disabled'})
    await surfaces.getByRole('link',{name:'Business map',exact:true}).click()
    const placementLink = page.locator('[data-map-node="placement:' + production.id + '"] a')
    await placementLink.focus()
    await page.keyboard.press('Enter')
    const heading = inspector.getByRole('heading',{name:service.name+' · Production',exact:true})
    await heading.waitFor()
    assert.equal(await heading.evaluate(el=>document.activeElement===el),true)
    await environments.selectOption(missing.id)
    await inspector.getByRole('heading',{name:service.name,exact:true}).waitFor()
    await realization.getByText('No placement is configured for this service in this environment.').waitFor()
    assert.equal(new URL(page.url()).searchParams.get('mapNode'),node)
    await surfaces.getByRole('link',{name:'Workbench Releases',exact:true}).click()
    await page.getByText('There is no image project to open for this service in the selected environment.').waitFor()
    assert.equal(await page.getByRole('heading',{name:'Releases',exact:true}).count(),0)
    await environments.selectOption(staging.environmentId)
    await expectPlacement(staging)

    await page.goto(url('harbor-review',staging,{project:production.projectId}))
    await page.getByRole('link',{name:'Open selected image project'}).waitFor()
    assert.equal(await page.getByRole('region',{name:'Artisan Harbor',exact:true}).count(),0)
    await page.getByRole('link',{name:'Open selected image project'}).click()
    await expectPlacement(staging)
    await page.goto(url('releases',staging,{mapNode:'service:'+randomUUID()}))
    await page.getByRole('heading',{name:'Resource unavailable'}).waitFor()
    assert.equal(await inspector.count(),0)
    await page.getByRole('link',{name:'Clear resource selection'}).click()
    await page.getByRole('heading',{name:'Releases',exact:true}).waitFor()

    const interrupt = route => route.fulfill({status:503,body:'Unavailable'})
    await context.route(api,interrupt)
    await page.goto(url('harbor-review'))
    await page.getByRole('alert').filter({hasText:'The configured resources could not be refreshed.'}).waitFor()
    assert.equal(await inspector.count(),0)
    await context.unroute(api,interrupt)
    await page.getByRole('button',{name:'Retry reading resources'}).click()
    await expectPlacement(staging)
    const otherPage = await outsider.context.newPage()
    try {
      await otherPage.goto(url('harbor-review'))
      await otherPage.getByText('This project is unavailable.').waitFor()
      assert.equal(await otherPage.getByText(service.id,{exact:true}).count(),0)
    } finally { await otherPage.close() }
    assert.deepEqual(writes,[])
    assert.deepEqual(errors,[])
    console.log('Shared operations inspector: authenticated environment and project alignment, exact links, Back/Forward, keyboard focus, reflow, unavailable selection, and retry. Zero browser API writes.')
  } finally { await context.close() }
}
