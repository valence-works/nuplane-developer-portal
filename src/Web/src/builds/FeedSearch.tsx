import { useEffect, useRef, useState } from 'react'
import { request, type StoredPackage } from '../api'

export type PackageChoice = Pick<StoredPackage, 'id' | 'packageId' | 'version'>
export interface Feed { id: string; name: string }
interface Hit { id: string; version: string; description?: string }
interface Matches { feedId: string; name: string; packages: Hit[]; error?: string }

export function FeedSearch({ base, feeds, token, initialQuery, add, disabled, onBusy }: {
  base: string; feeds: Feed[]; token: string; initialQuery?: string; add?: (value: PackageChoice) => void; disabled: boolean; onBusy?: (value: boolean) => void
}) {
  const [q, setQ] = useState(initialQuery ?? '')
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState(true)
  const [matches, setMatches] = useState<Matches[]>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [choice, setChoice] = useState<{ feed: Feed; id: string; versions: string[]; version: string }>()
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    const abort = new AbortController()
    setMatches(undefined); setError(''); setLoading(false)
    if (!q.trim() || !feeds.length) return
    setLoading(true)
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ q: q.trim(), prerelease: String(preview) })
      if (source) query.set('feedId', source)
      request<Matches[]>(base + '/feeds/search?' + query, { signal: abort.signal }).then(setMatches,
        reason => { if (!abort.signal.aborted) setError(reason.message) }).finally(() => { if (!abort.signal.aborted) setLoading(false) })
    }, 250)
    return () => { clearTimeout(timer); abort.abort() }
  }, [q, source, preview, base, feeds.length])
  async function choose(feed: Feed, id: string, suggested?: string) {
    setChoice(undefined); setError(''); setBusy(true); onBusy?.(true)
    try {
      const all = await request<string[]>(base + '/feed/versions?' + new URLSearchParams({ feedId: feed.id, packageId: id }))
      const versions = all.filter(v => preview || !v.includes('-'))
      if (!versions.length) throw Error('This package has no matching versions.')
      if (alive.current) setChoice({ feed, id, versions, version: suggested && versions.includes(suggested) ? suggested : versions[0] })
    } catch (reason) { if (alive.current) setError((reason as Error).message) }
    finally { if (alive.current) { setBusy(false); onBusy?.(false) } }
  }
  async function importPackage() {
    if (!choice || !add) return
    setError(''); setBusy(true); onBusy?.(true)
    try {
      const pkg = await request<PackageChoice>(base + '/packages/from-feed', { method: 'POST',
        headers: { 'X-CSRF': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedId: choice.feed.id, packageId: choice.id, version: choice.version }) })
      if (alive.current) { add(pkg); setChoice(undefined) }
    } catch (reason) { if (alive.current) setError((reason as Error).message) }
    finally { if (alive.current) { setBusy(false); onBusy?.(false) } }
  }
  return <section className="grid min-w-0 gap-3" aria-label="Find packages">
    <h3>Find packages</h3>
    {!feeds.length ? <p className="text-sm text-muted">No package feeds are available to this project.</p> :
      <fieldset disabled={busy || disabled} className="grid min-w-0 gap-2">
        <label className="grid gap-1">Package source<select value={source} onChange={e => { setSource(e.target.value); setChoice(undefined) }}>
          <option value="">All available feeds</option>{feeds.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label className="grid gap-1">Search package feeds<input type="search" className="field" placeholder="Package name or keyword" maxLength={100}
          value={q} onChange={e => { setQ(e.target.value); setChoice(undefined) }} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={preview} onChange={e => { setPreview(e.target.checked); setChoice(undefined) }} />Include prerelease versions</label>
        {loading && <p role="status">Searching feeds…</p>}
        {matches?.map(group => <div key={group.feedId} className="grid gap-1">
          <strong>{group.name}</strong>
          {group.error && <p className="text-sm">{group.error}</p>}
          {!group.error && !group.packages.length && <p className="text-sm text-muted">No matching packages.</p>}
          {group.packages.map(hit => <button type="button" className="secondary grid text-left wrap-anywhere" key={hit.id}
            onClick={() => void choose({ id: group.feedId, name: group.name }, hit.id, hit.version)}>
            <strong>{hit.id}</strong><span>{hit.version}</span>{hit.description && <small>{hit.description}</small>}</button>)}
          {!group.packages.length && /^[a-z0-9_][a-z0-9_.-]*$/i.test(q.trim()) && <button className="secondary" type="button"
            onClick={() => void choose({ id: group.feedId, name: group.name }, q.trim())}>Look up exact ID {q.trim()}</button>}
        </div>)}
        {choice && <div className="grid gap-2 rounded border border-line p-3"><strong>{choice.id}</strong><span>{choice.feed.name}</span>
          <label className="grid gap-1">Package version<select value={choice.version} onChange={e => setChoice({ ...choice, version: e.target.value })}>
            {choice.versions.map(v => <option key={v}>{v}</option>)}</select></label>
          {add && <button type="button" className="primary" onClick={() => void importPackage()}>Add to profile</button>}</div>}
      </fieldset>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>
}
