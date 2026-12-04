import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const pointer = '/monitoring/placement-observation'

export async function verifyPlacementObservation({
  organization, environment, application, portalUrl, developer, outsider, owner, run, success,
  docker, directory, until, observationGate, authority,
}) {
  const monitor = success.plan.monitor
  const monitorContainer = success.steps.find(step=>step.id==='monitor').providerId
  assert.equal(success.plan.template.version,'2.0.0')
  const system = portalUrl+'/api/orgs/'+organization+'/system'
  const path = system+'/monitoring/environments/'+environment+'/observations/'+monitor
  const read = () => developer.context.request.get(path)
  async function check(state, timeout=30000) {
    return until(async () => {
      const response = await read()
      assert.equal(response.status(),200)
      const value = await response.json()
      assert.deepEqual([value.environment,value.application,value.monitor,value.execution],[environment,application,monitor,success.id])
      return value.state===state && value
    },'Expected placement endpoint '+state,timeout)
  }
  async function whileSuspended(containerId, action) {
    docker('kill','--signal=STOP',containerId)
    try { return await action() }
    finally { docker('kill','--signal=CONT',containerId) }
  }
  const proof = {execution:success.id,environment,application,monitor,platform:success.plan.target.platform}
  const foreign = await outsider.context.request.get(path)
  assert.equal(foreign.status(),404)
  const wrongEnvironment = await developer.context.request.get(path.replace(environment,randomUUID()))
  assert.equal(wrongEnvironment.status(),404)
  proof.responding = await check('Responding')
  assert.equal(proof.responding.httpStatus,200)
  assert.ok(proof.responding.observedAt)

  const page = await developer.context.newPage()
  const writes = []
  page.on('request',req=>{
    if (new URL(req.url()).pathname.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(req.method())) writes.push(req.method())
  })
  const scope = new URLSearchParams({view:'business-map',organization,mapLayer:'resources',mapEnvironment:environment,mapNode:'placement:'+application})
  const panel = page.getByRole('region',{name:'Observed HTTP relationship'})
  const readPanel = status => panel.getByText(status,{exact:true}).waitFor()
  async function capture(name,width) {
    await page.setViewportSize({width,height:940})
    await page.evaluate(async () => {
      window.scrollTo(0,0)
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    })
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
    await page.screenshot({path:join(directory,'monitoring-placement-observation-'+name+'.png'),fullPage:true,animations:'disabled'})
  }
  try {
    await page.goto(portalUrl+'/?'+scope)
    await readPanel('HTTP responding')
    await capture('responding',1440)
    const bookmark = page.url()
    const executionLink = panel.getByRole('link',{name:'Inspect monitoring execution',exact:true})
    await executionLink.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading',{name:'Action receipts',exact:true}).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('execution'),success.id)
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'workspace-main')
    await page.goBack()
    await readPanel('HTTP responding')
    assert.equal(page.url(),bookmark)
    await whileSuspended(run.containerId,async () => {
      proof.degraded = await check('Degraded')
      assert.equal(proof.degraded.httpStatus,503)
      await readPanel('Degraded HTTP dependency')
      await panel.getByText('Dependency impact on the monitored HTTP path.').waitFor()
      assert.equal(await panel.locator('[data-signal="fire"]').count(),0)
      const map = page.getByRole('region',{name:'Configured dependency map'})
      await map.getByRole('link',{name:/Observes Degraded HTTP dependency/}).waitFor()
      assert.equal(await map.locator('[data-signal="smoke"]').count(),1)
      const smoke = panel.locator('[data-signal="smoke"]')
      const toggle = panel.getByRole('button',{name:'Animate endpoint signals'})
      await toggle.focus()
      await page.keyboard.press('Enter')
      assert.equal(await toggle.getAttribute('aria-pressed'),'false')
      assert.equal(await smoke.evaluate(el=>getComputedStyle(el).animationName),'none')
      await capture('degraded',1440)
      await page.reload()
      await readPanel('Degraded HTTP dependency')
      assert.equal(await toggle.getAttribute('aria-pressed'),'false')
      await toggle.focus()
      await page.keyboard.press('Enter')
      assert.equal(await toggle.getAttribute('aria-pressed'),'true')
      await page.emulateMedia({reducedMotion:'reduce'})
      await panel.getByText('Static signals follow your reduced-motion setting.').waitFor()
      assert.equal(await toggle.getAttribute('aria-pressed'),'false')
      assert.equal(await smoke.evaluate(el=>getComputedStyle(el).animationName),'none')
      await capture('compact',320)
    })
    proof.recovered = await check('Responding')
    assert.ok(Date.parse(proof.recovered.observedAt)>Date.parse(proof.degraded.observedAt))
    await readPanel('HTTP responding')

    const clearUnavailable = observationGate.unavailable(pointer)
    try {
      proof.unavailable = await check('Unavailable')
      assert.equal(proof.unavailable.observedAt,null)
      await readPanel('Unavailable')
    } finally { clearUnavailable() }
    await readPanel('HTTP responding')
    await whileSuspended(monitorContainer,async () => {
      const retained = await check('Responding')
      const timestamp = Date.parse(retained.observedAt)
      await until(() => Date.now()-timestamp >= 35000,'Wait near the source freshness boundary',45000)
      const held = observationGate.hold(pointer,'Responding')
      const pending = read()
      try {
        await held.arrived
        await until(() => Date.now()-timestamp > 45000,'The held observation did not age past its freshness window',15000)
      } finally { held.release() }
      const result = await pending
      assert.equal(result.status(),200)
      proof.agedInTransit = await result.json()
      assert.ok(['Stale','Unknown'].includes(proof.agedInTransit.state))
      proof.stale = await check('Stale')
      assert.ok(proof.stale.observedAt)
      await readPanel('Stale')
      assert.equal(await panel.locator('[data-signal]').count(),0)
    })
    await check('Responding')
    assert.deepEqual(writes,[])
  } finally { await page.close() }

  return {
    proof,
    async confirmExpectedStop() {
      proof.expectedStop = await check('ExpectedStop')
      assert.equal(proof.expectedStop.httpStatus,null)
      assert.ok(proof.expectedStop.observedAt)
    },
    async verifyReconnect(restart) {
      await whileSuspended(monitorContainer,async () => {
        await restart()
        proof.earlierGeneration = await check('Unknown')
        assert.equal(proof.earlierGeneration.observedAt,null)
      })
      proof.afterReconnect = await check('Responding')
    },
    async verifyLateReply() {
      const held = observationGate.hold(pointer,'Responding')
      const pending = read()
      try {
        await held.arrived
        const detached = await owner.context.request.delete(system+'/placements/'+monitor+'?expectedRevision=1',{headers:authority})
        assert.equal(detached.status(),204)
      } finally { held.release() }
      proof.lateReplyStatus = (await pending).status()
      assert.equal(proof.lateReplyStatus,404)
      console.log('Placement observation: approved endpoint, degraded path, expected stop, stale and unavailable samples, reconnect generation and discarded late reply passed. Zero inspection writes.')
    },
  }
}
