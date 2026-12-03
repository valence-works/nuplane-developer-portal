import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export async function checkProfileSettings(actor, run, directory) {
  const { api, context, csrfToken } = actor
  const headers = { 'X-CSRF': csrfToken }
  const archive = resolve(directory, 'configuration-check.nupkg')
  run(['python3', '-c', `
from sys import argv
from zipfile import ZipFile
with ZipFile(argv[1], 'w') as package:
    package.writestr('Acme.ConfigurationCheck.nuspec', '<package><metadata><id>Acme.ConfigurationCheck</id><version>1.0.0</version><authors>Test</authors><description>Profile settings check</description></metadata></package>')
    package.writestr('lib/net10.0/_._', '')
    package.writestr('elsa-package.json', '''{"schemaVersion":"1.0","features":[
      {"id":"Acme.Required","extensions":{"cshellsFeatureName":"Required"},"settings":[
        {"name":"Count","jsonType":"integer","clrType":"System.Int32","required":true,"validation":{"required":true}},
        {"name":"Enabled","jsonType":"boolean","required":false,"defaultValue":false,"extensions":{"nullable":false}},
        {"name":"Maybe","jsonType":"string","extensions":{"nullable":true}},
        {"name":"Label","jsonType":"string"},
        {"name":"Items","jsonType":"array"},
        {"name":"Token","jsonType":"string","secret":true,"required":true,"defaultValue":"fixture-sensitive-default"},
        {"name":"Unresolved","jsonType":"integer","required":true,"extensions":{"nullable":false}}
      ]}
    ]}''')
`, archive])
  const uploaded = await context.request.post(api + '/packages', {
    headers: { ...headers, 'Content-Type': 'application/octet-stream' }, data: await readFile(archive),
  })
  assert.equal(uploaded.status(), 200, await uploaded.text())
  const { id } = await uploaded.json()
  const getProfile = () => context.request.get(api + '/profile').then(response => response.json())
  const previous = await getProfile()
  const metadata = await context.request.get(api + '/packages/' + id + '/features')
  const [feature] = await metadata.json()
  assert.equal(feature.settings.find(s => s.name === 'Count').required, true)
  assert.equal(feature.settings.find(s => s.name === 'Unresolved').requirementUnknown, true)
  assert.equal(feature.settings.find(s => s.name === 'Enabled').defaultSource, null)
  assert.ok(!(await metadata.text()).includes('fixture-sensitive-default'))

  const review = shellSettings => context.request.post(api + '/profile/plans', {
    headers, data: { packageIds: [id], shellSettings, projectRevision: previous.projectRevision, profilePlanId: previous.profilePlanId },
  })
  const profile = features => ({ CShells: { Shells: { north: { Features: features } } } })
  for (const [source, error] of [
    [profile({ Required: true }), /Count requires an authored value/],
    [profile({ Required: { Count: null } }), /Count requires a non-empty value/],
    [profile([{ name: 'Required', Settings: { cOuNt: 'overflow' } }]), /Count requires an integer/],
    [profile({ Required: { Count: 2147483648 } }), /Count requires an integer/],
    [profile({ Required: { Count: 0, Enabled: null } }), /Enabled requires a boolean/],
    [profile({ Required: { Count: '0', Token: 'fixture-secret' } }), /Token is supplied at runtime/],
    [{ 'CShells:Shells:north:Configuration:Required:Token': 'fixture-secret' }, /Token is supplied at runtime/],
    [{ Required: { Token: 'fixture-secret' } }, /Token is supplied at runtime/],
  ]) {
    const response = await review(source)
    assert.equal(response.status(), 400, await response.text())
    assert.match((await response.json()).error, error)
    assert.ok(!(await response.text()).includes('fixture-secret'))
  }
  assert.deepEqual(await getProfile(), previous)
  const sparse = {
    CShells: { Shells: {
      north: { Configuration: { Required: { Count: 'not effective' } }, Features: [
        { nAmE: 'Required', Settings: { cOuNt: '0', Enabled: false, Maybe: null, Label: '', Items: [], Unknown: { x: 1 } } },
      ] },
      south: { Features: { Required: false, Unknown: { Keep: ['value'] } } },
    } },
  }
  const historical = previous.planId ? await context.request.get(api + '/operations/' + previous.planId + '/inputs') : null
  const original = historical?.ok() ? await historical.body() : null
  const accepted = await review(sparse)
  assert.equal(accepted.status(), 202, await accepted.text())
  const saved = await getProfile()
  assert.deepEqual(JSON.parse(saved.shellSettings), sparse)
  if (original) assert.deepEqual(await (await context.request.get(api + '/operations/' + previous.planId + '/inputs')).body(), original)
}

export async function proveJint({ actor, portalUrl, directory, source, until, run, localImages }) {
  const { page, context, api, project } = actor
  const archives = (await readdir(source)).filter(file => file.endsWith('.nupkg')).sort()
  const selected = 'Elsa.Expressions.JavaScript.Jint.4.0.24-preview.nupkg'
  assert.ok(archives.includes(selected))
  const digest = 'f8a754d4cd533872cbc8b6b282fbe4908dceb4a0e47488005c03d47225877d5c17c2063b5897a5925b0d4976e714528297e0209cfa3ea3a9e8e182e35f26827d'
  assert.equal(createHash('sha512').update(await readFile(resolve(source, selected))).digest('hex'), digest)
  const profile = portalUrl + '?view=profile&project=' + project.id
  await page.goto(profile)
  await page.getByText('Project library and archives', { exact: true }).click()
  const supporting = archives.filter(file => file !== selected).map(file => resolve(source, file))
  for (const file of [resolve(source, selected), ...supporting, resolve(directory, 'Acme.Hello.0.1.0.nupkg')]) {
    const uploaded = page.waitForResponse(response => response.url() === api + '/packages' && response.request().method() === 'POST')
    await page.getByLabel('Package archive', { exact: true }).setInputFiles(file)
    await page.getByRole('button', { name: /Import archive into project library/ }).click()
    const response = await uploaded
    assert.equal(response.status(), 200)
    const packageId = file.split('/').at(-1).match(/^(.+?)\.\d+\.\d+\.\d+/)[1].toLowerCase()
    await page.getByRole('button', { name: 'Remove ' + packageId, exact: true }).waitFor()
    await page.waitForFunction(() => document.querySelector('input[type=file]').value === '')
  }
  const sections = page.getByRole('navigation', { name: 'Build plan sections' })
  await sections.getByRole('button', { name: 'Features' }).click()
  const jitter = page.getByRole('checkbox', { name: 'JavaScript Jint engine' })
  await jitter.focus()
  await jitter.press('Space')
  const jintCard = page.getByRole('heading', { name: 'JavaScript Jint engine', exact: true }).locator('..')
  await jintCard.getByText('Using defaults', { exact: true }).waitFor()
  await page.reload()
  await jitter.waitFor()
  assert.ok(await jitter.isChecked())
  await page.setViewportSize({ width: 390, height: 900 })
  await page.evaluate(() => window.scrollTo(0, 0))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.screenshot({ path: resolve(directory, 'jint-after-mobile.png') })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: resolve(directory, 'jint-after.png'), fullPage: true })
  await sections.getByRole('button', { name: 'Manifest' }).click()
  const posted = page.waitForResponse(response => response.url() === api + '/profile/plans' && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Resolve build manifest' }).click()
  const submitted = await posted
  assert.equal(submitted.status(), 202)
  await page.waitForURL(url => url.searchParams.has('operation'))
  const plan = new URL(page.url()).searchParams.get('operation')
  const operation = async id => (await context.request.get(api + '/operations/' + id)).json()
  const finished = async id => {
    const record = await until(async () => {
      const current = await operation(id)
      return ['Failed', 'Succeeded'].includes(current.status) && current
    }, 'Operation did not finish: ' + id, 180_000)
    assert.equal(record.status, 'Succeeded', record.error)
    return record
  }
  await finished(plan)
  const bundle = resolve(directory, 'jint-inputs.zip')
  await writeFile(bundle, await (await context.request.get(api + '/operations/' + plan + '/inputs')).body())
  const settings = JSON.parse(run(['unzip', '-p', bundle, 'shells.json']))
  assert.equal(settings.CShells.Shells.demo.Features.JavaScriptJintEngine, true)
  const sources = JSON.parse(run(['unzip', '-p', bundle, 'package-sources.json']))
  const jint = sources.find(item => item.id === 'elsa.expressions.javascript.jint')
  assert.equal(Buffer.from(jint.sha512, 'base64').toString('hex'), digest)
  const buildResponse = page.waitForResponse(response => response.url() === api + '/builds/' + plan && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Build image', exact: true }).click()
  assert.equal((await buildResponse).status(), 202)
  await page.waitForURL(url => url.searchParams.has('operation') && url.searchParams.get('operation') !== plan)
  const build = new URL(page.url()).searchParams.get('operation')
  localImages.push('nuplane-local/candidate:' + build.replaceAll('-', ''))
  await finished(build)
  await page.goto(portalUrl + '?project=' + project.id + '&operation=' + build)
  await page.getByRole('button', { name: 'Publish candidate' }).waitFor()
  await page.screenshot({ path: resolve(directory, 'jint-verified-build.png'), fullPage: true })
  await page.goto(profile + '&operation=' + plan + '&section=features')
  await page.getByRole('button', { name: 'Configure JavaScript Jint engine' }).click()
  const statements = page.getByLabel('Max statements', { exact: true })
  assert.equal(await statements.inputValue(), '')
  await statements.fill('0')
  await sections.getByRole('button', { name: 'Features' }).click()
  await jintCard.getByText('1 override', { exact: true }).waitFor()
  await jitter.uncheck()
  await page.reload()
  await jitter.check()
  await page.getByRole('button', { name: 'Configure JavaScript Jint engine' }).click()
  assert.equal(await statements.inputValue(), '0')
  await page.screenshot({ path: resolve(directory, 'jint-override.png'), fullPage: true })
  await page.getByRole('button', { name: 'Reset Max statements' }).click()
  assert.equal(await statements.inputValue(), '')
  await statements.fill('100')
  await statements.clear()
  await page.getByRole('button', { name: 'Set Execution timeout to null' }).click()
  await page.getByText('Shell settings JSON', { exact: true }).click()
  const raw = page.getByLabel('Profile shell settings JSON')
  const jintInput = async () => JSON.parse(await raw.inputValue()).CShells.Shells.demo.Features.JavaScriptJintEngine
  assert.deepEqual(await jintInput(), { ExecutionTimeout: null })
  await page.getByRole('button', { name: 'Reset Execution timeout' }).click()
  assert.deepEqual(await jintInput(), {})
  const corrected = await raw.inputValue()
  await raw.fill('{')
  await sections.getByRole('button', { name: 'Manifest' }).click()
  await page.getByRole('button', { name: 'Resolve build manifest' }).click()
  await page.getByRole('alert').getByText('Check the shell settings JSON in Configuration before reviewing.').waitFor()
  await sections.getByRole('button', { name: 'Configuration' }).click()
  assert.equal(await raw.inputValue(), '{')
  await raw.fill(corrected.replace(/"Configuration": \{/, '"Configuration":{"UnknownLargeInteger":9007199254740993,'))
  await page.reload()
  await statements.fill('12')
  await page.getByRole('button', { name: 'Reset Max statements' }).click()
  await page.getByText('Shell settings JSON', { exact: true }).click()
  assert.match(await raw.inputValue(), /"UnknownLargeInteger":\s*9007199254740993/)
  await sections.getByRole('button', { name: 'Manifest' }).click()
  const reReview = page.waitForResponse(response => response.url() === api + '/profile/plans' && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Resolve build manifest' }).click()
  assert.equal((await reReview).status(), 202)
  await page.waitForURL(url => url.searchParams.has('operation') && url.searchParams.get('operation') !== plan)
  const resetPlan = new URL(page.url()).searchParams.get('operation')
  await finished(resetPlan)
  const inputs = await context.request.get(api + '/operations/' + resetPlan + '/inputs')
  assert.equal(inputs.status(), 200)
  const resetBundle = resolve(directory, 'jint-reset-inputs.zip')
  await writeFile(resetBundle, await inputs.body())
  const resetSettings = run(['unzip', '-p', resetBundle, 'shells.json'])
  assert.match(resetSettings, /"UnknownLargeInteger":\s*9007199254740993/)
  assert.deepEqual(JSON.parse(resetSettings).CShells.Shells.demo.Features.JavaScriptJintEngine, {})
  await writeFile(resolve(directory, 'jint-receipt.json'), JSON.stringify({ plan, build, resetPlan, digest, settings }, null, 2))
}
