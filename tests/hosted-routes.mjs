import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publishedApplicationRoutes } from '../src/Web/src/harbor/hostedRoutes.ts'

const endpoint = 'https://app.example.test:8443/provider-path'
const route = (path, method = 'GET') => ({ path, method, shell: 'public', feature: 'Web' })

test('unique, concrete GET declarations use the exact provider HTTPS origin', () => {
  const result = publishedApplicationRoutes([route('/demo/hello'), route('/demo/hello'), route('/write', 'POST'), route('/hello%20world')], endpoint)
  assert.deepEqual(result, [{ path: '/demo/hello', href: 'https://app.example.test:8443/demo/hello' },
    { path: '/hello%20world', href: 'https://app.example.test:8443/hello%20world' }])
})

test('absolute, ambiguous, escaping, and incomplete declarations never become navigation', () => {
  const paths = ['//outside.test/path', 'https://outside.test', '/%2Foutside.test', '/%252foutside.test', '/%5coutside.test', '/../../outside',
    '/demo/%2e%2e/outside', '/demo//hello', '/demo#hello', '/demo?next=x', '/demo/%zz', '/demo/{id}', '/demo/:id', '/demo/*', '/demo/%0a']
  assert.deepEqual(publishedApplicationRoutes(paths.map(path => route(path)), endpoint), [])
  for (const invalid of ['http://app.example.test', 'https://user:password@app.example.test', 'javascript:alert(1)', ''])
    assert.deepEqual(publishedApplicationRoutes([route('/demo/hello')], invalid), [])
})
