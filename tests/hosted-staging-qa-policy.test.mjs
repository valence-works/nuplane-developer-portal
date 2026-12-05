import assert from 'node:assert/strict'
import test from 'node:test'
import { loginAction, origin, realmLogout, requestAllowed, reviewPath, validateActivation, validateFixture } from './hosted-staging-qa-policy.mjs'

const fixture = {
  organizationId: '00000000-0000-0000-0000-000000000001',
  projectId: '00000000-0000-0000-0000-000000000002',
  reviewPlacementId: '00000000-0000-0000-0000-000000000003',
  receiptPlacementId: '00000000-0000-0000-0000-000000000004',
  projectName: 'Synthetic image',
  reviewEnvironment: 'QA review',
  reviewPlacement: 'Essentials review',
  receiptEnvironment: 'QA receipt',
  receiptPlacement: 'Essentials receipt',
  expectedReview: {
    application: 'Synthetic Essentials',
    engineId: '00000000-0000-0000-0000-000000000005',
    targetId: '00000000-0000-0000-0000-000000000006',
    digest: 'sha256:' + 'd'.repeat(64),
    storageStatus: 'Retained',
    volumeName: 'qa-volume',
    mountPath: '/app/data',
  },
  expectedReceipt: {
    launchId: '00000000-0000-0000-0000-000000000007',
    httpReadiness: 'Healthy',
    containerHealth: 'starting',
  },
}
const allowed = (path, method, phase) => requestAllowed(origin + path, method, phase, fixture)

test('fixture and release inputs fail closed', () => {
  assert.ok(validateFixture(fixture))
  assert.ok(!validateFixture({ ...fixture, projectId: '../other' }))
  assert.ok(!validateFixture({ ...fixture, receiptPlacementId: fixture.reviewPlacementId }))
  assert.ok(!validateFixture({ ...fixture, expectedReview: undefined }))
  assert.ok(!validateFixture({ ...fixture, expectedReview: { ...fixture.expectedReview, digest: 'latest' } }))
  assert.ok(!validateFixture({ ...fixture, expectedReview: { ...fixture.expectedReview, mountPath: 'relative' } }))
  assert.ok(!validateFixture({ ...fixture, expectedReceipt: undefined }))
  assert.ok(!validateFixture({ ...fixture, expectedReceipt: { ...fixture.expectedReceipt, launchId: 'latest' } }))
  assert.ok(!validateFixture({ ...fixture, expectedReceipt: { ...fixture.expectedReceipt, containerHealth: 'Healthy' } }))
  const activation = {
    releaseCommit: 'a'.repeat(40),
    javascript: { path: '/assets/index-aBc123.js', sha256: 'b'.repeat(64) },
    stylesheet: { path: '/assets/index-CDe123.css', sha256: 'c'.repeat(64) },
  }
  assert.ok(validateActivation(activation))
  assert.ok(!validateActivation({ ...activation, javascript: { ...activation.javascript, path: '//example.test/a.js' } }))
  assert.ok(!validateActivation({ ...activation, stylesheet: { ...activation.stylesheet, sha256: 'wrong' } }))
})

test('login and logout only allow the expected staging endpoints during those steps', () => {
  assert.ok(allowed(loginAction + '?session_code=opaque', 'POST', 'login'))
  assert.ok(allowed('/signin-oidc', 'POST', 'login'))
  assert.ok(allowed('/auth/logout', 'POST', 'logout'))
  assert.ok(allowed(realmLogout, 'GET', 'logout'))
  assert.ok(!allowed(loginAction, 'POST', 'walkthrough'))
  assert.ok(!allowed('/auth/logout', 'POST', 'login'))
  assert.ok(!allowed('/realms/master/login-actions/authenticate', 'POST', 'login'))
  for (const address of ['http://staging.packboat.dev', 'https://staging.packboat.dev.example.test',
    'https://example.test', 'https://staging.packboat.dev:8443', 'https://name@staging.packboat.dev']) {
    assert.ok(!requestAllowed(address + loginAction, 'POST', 'login', fixture))
  }
})

test('only the configured synthetic org and project can be read; only exact non-saving review is allowed', () => {
  const scoped = '/api/orgs/' + fixture.organizationId
  assert.ok(allowed('/api/organizations', 'GET', 'walkthrough'))
  assert.ok(allowed(scoped + '/projects/' + fixture.projectId + '/operations/live', 'GET', 'walkthrough'))
  assert.ok(!allowed(scoped + '/projects/' + fixture.reviewPlacementId, 'GET', 'walkthrough'))
  assert.ok(!allowed('/api/orgs/' + fixture.projectId + '/workspace', 'GET', 'walkthrough'))
  assert.ok(allowed(reviewPath(fixture), 'POST', 'review'))
  assert.ok(!allowed(reviewPath(fixture), 'POST', 'walkthrough'))
  assert.ok(!allowed(reviewPath(fixture).replace(fixture.reviewPlacementId, fixture.receiptPlacementId), 'POST', 'review'))
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.ok(!allowed(scoped + '/workspace/projects', method, 'walkthrough'))
    assert.ok(!allowed(scoped + '/runtime/placements/' + fixture.reviewPlacementId + '/berth', method, 'review'))
  }
})
