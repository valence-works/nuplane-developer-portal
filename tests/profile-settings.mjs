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
  if (!process.argv.includes('--profile-settings')) return
  const sparse = {
    cShElLs: { sHeLlS: {
      north: { Configuration: { Required: { Count: 'not effective' } }, Features: [
        { nAmE: 'Required', Settings: { cOuNt: '0', Enabled: false, Maybe: null, Label: '', Items: [], Unknown: { x: 1 } } },
      ] },
      south: { Features: { Required: false, Unknown: { Keep: ['value'] } } },
    } },
  }
  const accepted = await review(sparse)
  assert.equal(accepted.status(), 202, await accepted.text())
  const saved = await getProfile()
  assert.deepEqual(JSON.parse(saved.shellSettings), sparse)
}

export async function proveJint({ actor, portalUrl, directory, source, until, run, localImages, before }) {
  const { page, context, api, project, csrfToken } = actor
  const archives = (await readdir(source)).filter(file => file.endsWith('.nupkg')).sort()
  const selected = 'Elsa.Expressions.JavaScript.Jint.4.0.24-preview.nupkg'
  assert.ok(archives.includes(selected))
  const digest = 'f8a754d4cd533872cbc8b6b282fbe4908dceb4a0e47488005c03d47225877d5c17c2063b5897a5925b0d4976e714528297e0209cfa3ea3a9e8e182e35f26827d'
  assert.equal(createHash('sha512').update(await readFile(resolve(source, selected))).digest('hex'), digest)
  const profile = portalUrl + '?view=profile&project=' + project.id
  await page.goto(profile)
  await page.getByLabel('Add a package archive').waitFor()
  for (const file of archives) {
    const uploaded = page.waitForResponse(response => response.url() === api + '/packages' && response.request().method() === 'POST')
    await page.getByLabel('Add a package archive').setInputFiles(resolve(source, file))
    const response = await uploaded
    assert.equal(response.status(), 200)
  }
  const jitter = page.getByRole('checkbox', { name: 'JavaScript Jint engine' })
  await jitter.focus()
  await jitter.press('Space')
  const maxInputBytes = page.getByLabel('Max input bytes', { exact: true })
  await maxInputBytes.waitFor()
  assert.equal(await maxInputBytes.getAttribute('required') !== null, before)
  if (before) {
    await page.getByRole('button', { name: 'Review profile build plan' }).click()
    assert.equal(await maxInputBytes.evaluate(input => input.validity.valueMissing), true)
    await page.screenshot({ path: resolve(directory, 'jint-before.png'), fullPage: true })
    return
  }
  await page.getByText('Shell settings JSON', { exact: true }).click()
  const shellSettings = page.getByLabel('Profile shell settings JSON')
  const settings = JSON.parse(await shellSettings.inputValue())
  delete settings.CShells.Shells.demo.Features.Hello
  assert.equal(settings.CShells.Shells.demo.Features.JavaScriptJintEngine, true)
  await shellSettings.fill(JSON.stringify(settings, null, 2))
  await page.reload()
  assert.ok(await jitter.isChecked())
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.screenshot({ path: resolve(directory, 'jint-after-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: resolve(directory, 'jint-after.png'), fullPage: true })
  const posted = page.waitForResponse(response => response.url() === api + '/profile/plans' && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Review profile build plan' }).click()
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
  assert.deepEqual(JSON.parse(run(['unzip', '-p', bundle, 'shells.json'])), settings)
  const buildResponse = await context.request.post(api + '/builds/' + plan, { headers: { 'X-CSRF': csrfToken } })
  assert.equal(buildResponse.status(), 202, await buildResponse.text())
  const { id: build } = await buildResponse.json()
  localImages.push('nuplane-local/candidate:' + build.replaceAll('-', ''))
  await finished(build)
  await page.goto(portalUrl + '?project=' + project.id + '&operation=' + build)
  await page.getByRole('button', { name: 'Publish candidate' }).waitFor()
  await page.screenshot({ path: resolve(directory, 'jint-verified-build.png'), fullPage: true })
  await writeFile(resolve(directory, 'jint-receipt.json'), JSON.stringify({ plan, build, digest, settings }, null, 2))
}
