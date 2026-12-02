export type PublishedEndpoint = { shell: string; feature: string; method: string; path: string }

export function publishedApplicationRoutes(endpoints: readonly PublishedEndpoint[], providerEndpoint: string) {
  let origin: string
  try {
    const url = new URL(providerEndpoint)
    if (url.protocol !== 'https:' || url.username || url.password) return []
    origin = url.origin
  } catch { return [] }

  const links = new Map<string, { path: string; href: string }>()
  for (const { method, path } of endpoints) {
    if (method !== 'GET' || typeof path !== 'string' || !path.startsWith('/') || path.includes('//')) continue
    try {
      // Only offer concrete paths a browser can open. Encoded separators can be
      // interpreted differently across ingress, reverse proxy and application.
      const decoded = decodeURIComponent(path)
      if (/%2f/i.test(path) || /[\u0000-\u001f\u007f\\?#%{}*]/u.test(decoded) ||
        decoded.split('/').some(part => part === '.' || part === '..' || part.startsWith(':'))) continue
      const url = new URL(path, origin)
      if (url.origin === origin) links.set(url.href, { path, href: url.href })
    } catch { /* A malformed declaration has no navigable URL. */ }
  }
  return [...links.values()]
}
