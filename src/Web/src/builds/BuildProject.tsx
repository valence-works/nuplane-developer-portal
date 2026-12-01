import { useEffect, useState, type ReactNode } from 'react'
import { request, type Project, type StoredPackage } from '../api'
import { LiveWork, ProgressBadge, QueueMessage, useLiveWork } from './LiveWork'
import { AutomaticBuildWatch } from './AutomaticBuildWatch'

export function BuildProject({ project, token, view, operationId: id, onSelect, packageAction, releaseAction, projectPicker, canBuild, canPublish }: {
  project: Project; token: string; view: 'project' | 'packages'; operationId: string | null;
  onSelect: (id: string) => void; packageAction: ReactNode; releaseAction: (id?: string) => ReactNode
  projectPicker: ReactNode; canBuild: boolean; canPublish: boolean
}) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [logId, setLogId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`

  const [feed, setFeed] = useState<{ enabled: boolean; name: string | null }>()
  const [packages, setPackages] = useState<StoredPackage[]>()
  const [libraryError, setLibraryError] = useState('')
  const [packageRevision, setPackageRevision] = useState(0)
  const [feedPackage, setFeedPackage] = useState('')
  const [feedVersion, setFeedVersion] = useState('')
  const [versions, setVersions] = useState<string[]>()

  useEffect(() => {
    const requestScope = new AbortController()
    void request<{ enabled: boolean; name: string | null }>(`${base}/feed`, { signal: requestScope.signal })
      .then(setFeed, () => undefined)
    return () => requestScope.abort()
  }, [base, project.revision])

  useEffect(() => {
    if (view !== 'packages') {
      setFile(undefined)
      return
    }
    const abort = new AbortController()
    request<StoredPackage[]>(`${base}/packages`, { signal: abort.signal }).then(values => {
      setLibraryError('')
      setPackages(values)
    }, reason => { if (!abort.signal.aborted) setLibraryError(reason instanceof Error ? reason.message : 'Could not load packages.') })
    return () => abort.abort()
  }, [base, view, packageRevision])

  const logsOpen = view === 'project' && id !== null && logId === id
  const { snapshot, selectedId: receivedId, connection, reconnect } = useLiveWork(base, id, logsOpen)
  const operation = snapshot?.selected?.id === id ? snapshot?.selected : undefined
  const operationUnavailable = connection === 'live' && receivedId === id && !operation
  const log = logsOpen && operation ? snapshot?.log : null
  const logPlaceholder = operation?.status === 'Succeeded' || operation?.status === 'Failed'
    ? 'No log output.' : 'Waiting for log output…'

  function select(nextId: string) {
    if (id !== nextId) setLogId(null)
    onSelect(nextId)
  }

  async function post(path: string, upload?: File) {
    return request<{ id: string }>(base + path, {
      method: 'POST',
      headers: upload ? { 'X-CSRF': token, 'Content-Type': 'application/octet-stream' } : { 'X-CSRF': token },
      body: upload,
    })
  }

  async function run(action: () => Promise<{ id: string }>) {
    const from = location.href
    setBusy(true)
    setError('')
    try {
      const next = await action()
      if (location.href === from) select(next.id)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Request failed.') }
    finally { setBusy(false) }
  }

  async function findVersions() {
    setBusy(true)
    setError('')
    setVersions(undefined)
    try {
      const available = await request<string[]>(`${base}/feed/versions?${new URLSearchParams({ packageId: feedPackage })}`)
      setVersions(available)
      if (available.length) setFeedVersion(available[0])
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not read package versions.') }
    finally { setBusy(false) }
  }

  const plan = operation?.result?.plan
  const stalePlan = plan && (operation?.result?.projectRevision ?? 0) !== project.revision
  const image = operation?.kind === 'Publish' ? operation.result?.image : undefined
  const registry = image?.split('/')[0]
  const registryLogin = registry?.endsWith('.azurecr.io') ? `az acr login --name ${registry.split('.')[0]}\n` : ''
  if (view === 'packages') return <div className="grid min-w-0 gap-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1>Packages</h1><p className="mt-1 text-sm text-muted wrap-anywhere">{project.name}</p></div>
      {projectPicker}
    </header>
    {canBuild && <div className="workspace-columns">
      <section className="panel min-w-0">
        <h2>Upload a NuGet package</h2>
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault()
          if (file) void run(async () => {
            const packageVersion = await post('/packages', file)
            setPackageRevision(count => count + 1)
            return post(`/plans/${packageVersion.id}`)
          })
        }}>
          <label className="grid min-w-0 gap-1">Package archive
            <input type="file" accept=".nupkg" onChange={event => setFile(event.target.files?.[0])} />
          </label>
          <button className="primary" disabled={!file || busy}>Review build plan</button>
        </form>
      </section>
      {feed?.enabled && <section className="panel min-w-0">
        <h2>Use a package from the connected feed</h2>
        <p className="mt-1 text-sm text-muted wrap-anywhere">{feed.name}</p>
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault()
          void run(async () => {
            const pkg = await request<{ id: string }>(`${base}/packages/from-feed`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token },
              body: JSON.stringify({ packageId: feedPackage, version: feedVersion }),
            })
            setPackageRevision(count => count + 1)
            return post(`/plans/${pkg.id}`)
          })
        }}>
          <label className="grid gap-1">Package ID<input className="field" name="packageId" maxLength={100} required value={feedPackage}
            onChange={event => { setFeedPackage(event.target.value); setVersions(undefined) }} /></label>
          <button className="secondary" type="button" disabled={busy || !feedPackage.trim()} onClick={() => void findVersions()}>Find versions</button>
          <label className="grid gap-1">Version<input className="field" name="version" maxLength={100} required value={feedVersion}
            onChange={event => setFeedVersion(event.target.value)} /></label>
          <button className="primary" disabled={busy || !feedPackage.trim() || !feedVersion.trim()}>Review feed build plan</button>
        </form>
        {versions && (versions.length > 0 ? <label className="mt-3 grid max-w-xs gap-1">Available versions
          <select value={versions.includes(feedVersion) ? feedVersion : ''} onChange={event => setFeedVersion(event.target.value)}>
            <option value="" disabled>Select a version</option>{versions.map(value => <option key={value}>{value}</option>)}
          </select>
        </label> : <p className="mt-3 text-sm text-muted" role="status">This package has no published versions.</p>)}
      </section>}
    </div>}
    {error && <p className="notice" role="alert">{error}</p>}
    <section className="panel min-w-0" aria-label="Package library">
      <h2>Package library</h2>
      {libraryError ? <p className="notice mt-3" role="alert">{libraryError}</p> : packages ?
        packages.length > 0 ? <ul className="mt-2 divide-y divide-line">
          {packages.map(pkg => <li key={pkg.id} className="grid gap-2 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="mr-auto wrap-anywhere">{pkg.packageId} <code>{pkg.version}</code></strong>
              {canBuild && <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => post(`/plans/${pkg.id}`))}
                aria-label={`Plan from ${pkg.packageId} ${pkg.version}`}>Plan from package</button>}
            </div>
            <p className="wrap-anywhere text-sm text-muted">{pkg.sourceFeed || 'Uploaded archive'}</p>
            <code className="wrap-anywhere text-xs text-muted" aria-label="SHA-512 checksum">SHA-512 {pkg.sha512}</code>
          </li>)}
        </ul> : <p className="mt-2">No packages in this project yet.</p> : <p className="mt-2" role="status">Loading packages…</p>}
    </section>
  </div>

  return <div className="grid min-w-0 gap-5">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <h1 className="min-w-0 wrap-anywhere">{project.name}</h1>
      <div className="flex flex-wrap gap-2">{releaseAction()}{canBuild && packageAction}</div>
    </header>
    {error && <p className="notice" role="alert">{error}</p>}
    <AutomaticBuildWatch base={base} token={token} />
    <div className={id ? 'workspace-build workspace-build-selected' : 'workspace-build'}>
      {id && <section className="panel grid min-w-0 grid-cols-1 gap-3" aria-label="Operation details">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{operation?.kind === 'Publish' ? 'Published candidate' : operation?.kind === 'Build' ? 'Build record' : 'Build plan'}</h2>
          <span aria-live="polite" data-testid="operation-status">
            {operation?.result?.automaticReviewReason ? 'Needs explicit build' : operation
              ? <ProgressBadge status={operation.status} stage={operation.stage} /> : operationUnavailable ? 'Operation unavailable' : 'Loading…'}
          </span>
        </div>
        {operation && <div className="text-sm text-muted empty:hidden"><QueueMessage status={operation.status} /></div>}
        {operation?.error && <p className="notice" role="alert">{operation.error}</p>}
        {operation?.automaticBaselineId && operation.kind !== 'Publish' && <p className="text-sm text-muted">
          Automatic build using <button type="button" className="font-semibold text-brand" onClick={() => select(operation.automaticBaselineId!)}>the verified explicit baseline</button>.
        </p>}
        {operation?.result?.automaticReviewReason && <div className="grid gap-3">
          <p className="notice">{operation.result.automaticReviewReason}</p>
          {!!operation.result.dependencyChanges?.length && <ul aria-label="Dependency changes" className="divide-y divide-line">
            {operation.result.dependencyChanges.map(change => <li key={change.packageId} className="flex flex-wrap gap-2 py-2">
              <strong>{change.packageId}</strong> <code>{change.previousVersion ?? 'Absent'} → {change.proposedVersion ?? 'Absent'}</code>
              {change.archiveChanged && <span>Archive contents changed</span>}
            </li>)}
          </ul>}
        </div>}
        {canBuild && operation?.automaticBaselineId && operation.kind !== 'Publish' &&
          (operation.status === 'Failed' || operation.result?.automaticReviewReason) &&
          <button type="button" className="primary justify-self-start" disabled={busy}
            onClick={() => void run(() => post(`/plans/${operation.packageId}`))}>Review explicit build</button>}
        {plan && <>
          <p>Platform <code>{plan.platform}</code></p>
          <p>Base digest <code className="wrap-anywhere">{plan.baseImageDigest}</code></p>
          {operation?.result?.destination && <p>Destination <code className="wrap-anywhere">{operation.result.destination}</code></p>}
          {stalePlan && <p className="notice">Project settings changed. Review a new plan before building.</p>}
          <ul className="divide-y divide-line">
            {plan.packages.map(pkg => <li key={pkg.id} className="wrap-anywhere py-2"><strong>{pkg.id}</strong> <code>{pkg.version}</code></li>)}
          </ul>
          <div className="flex flex-wrap gap-3">
            <a className="secondary" href={`${base}/operations/${id}/inputs`}>Download build inputs</a>
            {canBuild && !operation?.automaticBaselineId && <button className="primary" disabled={busy || stalePlan}
              onClick={() => void run(() => post(`/builds/${id}`))}>Build image</button>}
          </div>
        </>}
        {operation?.kind === 'Build' && operation.status === 'Succeeded' && <>
          <p className="text-success">Host started offline and configured shells activated.</p>
          {canPublish && <button className="primary justify-self-start" disabled={busy}
            onClick={() => void run(() => post(`/publications/${id}`))}>Publish candidate</button>}
        </>}
        {image && <div>
          <div className="mb-3">{releaseAction(operation?.id)}</div>
          <p className="mb-2 font-semibold">Run locally</p>
          <pre data-testid="candidate-commands">{`${registryLogin}docker pull ${image}\ndocker run --rm -p 127.0.0.1:8080:8080 ${image}`}</pre>
          <a className="secondary mt-3 inline-block" href="http://127.0.0.1:8080/demo/hello" target="_blank" rel="noreferrer">
            Open sample endpoint
          </a>
        </div>}
        {operation && <details key={id} open={logsOpen} onToggle={event => setLogId(event.currentTarget.open ? id : null)}>
          <summary>View operation logs</summary>
          <div className="mt-2 grid grid-cols-1 gap-2">
            <pre aria-label="Live operation log" className="max-h-72 overflow-auto">{log ? log.text || logPlaceholder : 'Loading log…'}</pre>
            <a className="justify-self-start text-sm font-semibold text-brand" href={`${base}/operations/${id}/logs`} target="_blank" rel="noreferrer">
              {log?.truncated ? 'Showing the latest output. Open full log' : 'Open full log'}
            </a>
          </div>
        </details>}
      </section>}
      <LiveWork items={snapshot?.items} connection={connection} selectedId={id} onSelect={select} onReconnect={reconnect} />
    </div>
  </div>
}
