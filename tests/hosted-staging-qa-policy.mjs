export const origin = 'https://staging.packboat.dev'
export const loginAction = '/realms/nuplane/login-actions/authenticate'
export const realmLogout = '/realms/nuplane/protocol/openid-connect/logout'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const guid = value => typeof value === 'string' && uuid.test(value)
const name = value => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 120

export function validateFixture(fixture) {
  const ids = ['organizationId', 'projectId', 'reviewPlacementId', 'receiptPlacementId']
  const names = ['projectName', 'reviewEnvironment', 'reviewPlacement', 'receiptEnvironment', 'receiptPlacement']
  const review = fixture?.expectedReview
  const receipt = fixture?.expectedReceipt
  return Boolean(fixture && ids.every(key => guid(fixture[key])) &&
    names.every(key => name(fixture[key])) && new Set(ids.map(key => fixture[key])).size === ids.length &&
    review && name(review.application) && guid(review.engineId) && guid(review.targetId) &&
    typeof review.digest === 'string' && /^sha256:[0-9a-f]{64}$/.test(review.digest) &&
    ['New', 'Retained'].includes(review.storageStatus) && name(review.volumeName) &&
    name(review.mountPath) && review.mountPath.startsWith('/') &&
    receipt && guid(receipt.launchId) && ['Healthy', 'Unhealthy', 'Unknown'].includes(receipt.httpReadiness) &&
    ['healthy', 'unhealthy', 'starting', 'Unknown'].includes(receipt.containerHealth))
}

export function validateActivation(activation) {
  return activation && typeof activation.releaseCommit === 'string' && /^[0-9a-f]{40}$/.test(activation.releaseCommit) &&
    /^\/assets\/index-[\w-]+\.js$/.test(activation.javascript?.path ?? '') &&
    /^\/assets\/index-[\w-]+\.css$/.test(activation.stylesheet?.path ?? '') &&
    [activation.javascript, activation.stylesheet].every(asset => /^[0-9a-f]{64}$/.test(asset.sha256 ?? ''))
}

export function reviewPath(fixture) {
  return '/api/orgs/' + fixture.organizationId + '/runtime/placements/' + fixture.reviewPlacementId +
    '/templates/elsa-essentials-development/review'
}

export function requestAllowed(rawUrl, method, phase, fixture) {
  const url = new URL(rawUrl)
  if (url.origin !== origin || url.username || url.password || url.pathname.includes('%')) return false
  const path = url.pathname
  if (phase === 'login') {
    if (method === 'POST' && [loginAction, '/signin-oidc'].includes(path)) return true
    if (method === 'GET' && ['/auth/login', '/signin-oidc', loginAction,
      '/realms/nuplane/protocol/openid-connect/auth'].includes(path)) return true
  }
  if (phase === 'logout') {
    if (method === 'POST' && ['/auth/logout', realmLogout, '/signout-callback-oidc'].includes(path)) return true
    if (method === 'GET' && [realmLogout, '/signout-callback-oidc'].includes(path)) return true
  }
  if (phase === 'review' && method === 'POST' && path === reviewPath(fixture)) return true
  if (method !== 'GET' && method !== 'HEAD') return false
  if (path === '/' || path === '/favicon.ico' || path === '/favicon.svg' || path === '/appearance.js' ||
    path.startsWith('/assets/') || path.startsWith('/resources/')) return true
  if (['/api/session', '/api/organizations', '/api/projects'].includes(path)) return true
  const scoped = '/api/orgs/' + fixture.organizationId + '/'
  if (!path.startsWith(scoped)) return false
  const projectPath = path.slice(scoped.length).match(/^projects\/([^/]+)/)
  return !projectPath || projectPath[1] === fixture.projectId
}
