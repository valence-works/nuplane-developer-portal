import { useEffect, useState } from 'react'
import { request, type Project } from '../api'
import { FeedSearch, type Feed, type PackageChoice } from './FeedSearch'
import { FeatureSettings, removeFeatures, type Feature, type PackageFeatures } from './FeatureSettings'

interface Draft { packageIds: string[]; shellSettings: string }
interface Profile extends Draft { planId: string | null; profilePlanId: string | null; projectRevision: number; feeds: Feed[] }

export function ProfileEditor({ project, subject, token, planId, initialQuery, reviewed }: {
  project: Project; subject?: string | null; token: string; planId?: string; initialQuery?: string; reviewed: (id: string) => void
}) {
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`
  const key = JSON.stringify(['packboat.profile', subject, base])
  const [profile, setProfile] = useState<Profile>()
  const [library, setLibrary] = useState<PackageChoice[]>([])
  const [draft, setDraft] = useState<Draft>()
  const [groups, setGroups] = useState<PackageFeatures[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, retry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    setError(''); setProfile(undefined); setDraft(undefined)
    Promise.all([request<Profile>(base + '/profile' + (planId ? '?planId=' + encodeURIComponent(planId) : ''), { signal: abort.signal }),
      request<PackageChoice[]>(base + '/packages', { signal: abort.signal })]).then(([source, packages]) => {
      let initial: Draft = { packageIds: source.packageIds, shellSettings: source.shellSettings }
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
        if (saved && saved.planId === source.planId && saved.revision === source.projectRevision &&
          typeof saved.draft?.shellSettings === 'string' && Array.isArray(saved.draft.packageIds) &&
          saved.draft.packageIds.every((id: string) => packages.some(row => row.id === id))) initial = saved.draft
      } catch { /* Start from the reviewed inputs when tab storage is unavailable. */ }
      if (!abort.signal.aborted) { setLibrary(packages); setProfile(source); setDraft(initial) }
    }, reason => { if (!abort.signal.aborted) setError(reason.message) })
    return () => abort.abort()
  }, [base, key, planId, project.revision, revision])

  const selectedIds = draft?.packageIds
  useEffect(() => {
    if (!selectedIds) return
    const abort = new AbortController()
    setGroups(undefined)
    Promise.all(selectedIds.map(async id => {
      const pkg = library.find(p => p.id === id)!
      try {
        const features = await request<Feature[]>(base + '/packages/' + id + '/features', { signal: abort.signal })
        return { name: pkg.packageId, features: features.filter(f => typeof f.id === 'string' && f.id) }
      } catch (reason) { return { name: pkg.packageId, features: [], error: (reason as Error).message } }
    })).then(value => { if (!abort.signal.aborted) setGroups(value) })
    return () => abort.abort()
  }, [base, selectedIds, library])
  function update(next: Draft) {
    setDraft(next)
    try { sessionStorage.setItem(key, JSON.stringify({ planId: profile?.planId, revision: profile?.projectRevision, draft: next })) }
    catch { /* The in-memory draft can still be reviewed. */ }
  }
  function add(pkg: PackageChoice) {
    if (!draft) return
    if (!library.some(p => p.id === pkg.id)) setLibrary(list => [...list, pkg])
    const same = draft.packageIds.find(id => library.find(p => p.id === id)?.packageId.toLowerCase() === pkg.packageId.toLowerCase())
    update({ ...draft, packageIds: same ? draft.packageIds.map(id => id === same ? pkg.id : id) : [...draft.packageIds, pkg.id] })
  }
  function remove(pkg: PackageChoice) {
    if (!draft || !groups) return
    const others = new Set(groups.filter(g => g.name !== pkg.packageId).flatMap(g => g.features.map(f => f.id.toLowerCase())))
    const retired = groups.find(g => g.name === pkg.packageId)?.features.map(f => f.id).filter(id => !others.has(id.toLowerCase())) ?? []
    update({ packageIds: draft.packageIds.filter(id => id !== pkg.id), shellSettings: removeFeatures(draft.shellSettings, retired) })
  }
  async function upload(file?: File) {
    if (!file) return
    setBusy(true); setError('')
    try {
      add(await request<PackageChoice>(base + '/packages', { method: 'POST', headers: { 'X-CSRF': token, 'Content-Type': 'application/octet-stream' }, body: file }))
    } catch (reason) { setError((reason as Error).message) }
    finally { setBusy(false) }
  }
  async function review() {
    if (!profile || !draft) return
    const from = location.href
    setBusy(true); setError('')
    try {
      const shellSettings = JSON.parse(draft.shellSettings)
      if (!shellSettings || Array.isArray(shellSettings) || typeof shellSettings !== 'object') throw Error('Enter a JSON object for shell settings.')
      const plan = await request<{ id: string }>(base + '/profile/plans', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token },
        body: JSON.stringify({ packageIds: draft.packageIds, shellSettings, projectRevision: profile.projectRevision, profilePlanId: profile.profilePlanId }) })
      try { sessionStorage.removeItem(key) } catch { /* Draft is saved in the plan. */ }
      if (location.href === from) reviewed(plan.id)
    } catch (reason) { setError(reason instanceof SyntaxError ? 'Check the shell settings JSON before reviewing.' : (reason as Error).message) }
    finally { setBusy(false) }
  }
  if (!draft || !profile) return error ? <div role="alert">{error} <button type="button" className="secondary" onClick={() => retry(v => v + 1)}>Retry</button></div>
    : <p role="status">Loading profile…</p>
  const available = library.filter(p => !draft.packageIds.includes(p.id))
  return <div className="grid min-w-0 gap-5">
    <FeedSearch base={base} feeds={profile.feeds} token={token} initialQuery={initialQuery} disabled={busy} add={add} onBusy={setBusy}/>
    <section className="grid gap-2" aria-label="Profile packages"><h3>Profile packages</h3>
      {!draft.packageIds.length && <p className="text-sm text-muted">Choose a package from a feed or the project library.</p>}
      {draft.packageIds.map(id => {
        const pkg = library.find(p => p.id === id)!
        return <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2" key={id}>
          <div className="min-w-0 wrap-anywhere"><strong>{pkg.packageId}</strong> <code>{pkg.version}</code></div>
          <button type="button" className="secondary" disabled={busy || !groups} aria-label={'Remove ' + pkg.packageId}
            onClick={() => remove(pkg)}>Remove</button></div>
      })}
      {available.length > 0 && <label className="grid gap-1">Add from project library<select value="" disabled={busy} onChange={e => add(library.find(p => p.id === e.target.value)!)}>
        <option value="" disabled>Select a package version</option>{available.map(p => <option key={p.id} value={p.id}>{p.packageId} {p.version}</option>)}</select></label>}
      <label className="grid gap-1">Add a package archive<input type="file" accept=".nupkg" disabled={busy}
        onChange={event => { void upload(event.target.files?.[0]); event.target.value = '' }} /></label>
    </section>
    <form className="grid gap-4" onSubmit={e => { e.preventDefault(); void review() }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        {groups ? <FeatureSettings groups={groups} settings={draft.shellSettings} onChange={shellSettings => update({ ...draft, shellSettings })}/>
          : <p role="status">Reading package features…</p>}
        <button className="primary justify-self-start" disabled={!draft.packageIds.length || !groups}>Review profile build plan</button>
      </fieldset>
    </form>
    {error && <p className="notice" role="alert">{error}</p>}
  </div>
}
