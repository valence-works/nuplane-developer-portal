import { useEffect, useState } from 'react'
import { request, type Project } from '../api'
import { LiveWork, ProgressBadge, QueueMessage, useLiveWork } from './LiveWork'

export function BuildProject({ project, token }: { project: Project; token: string }) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [logsOpen, setLogsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [id, setId] = useState(() => {
    const query = new URLSearchParams(location.search)
    return query.get('project') === project.id ? query.get('operation')?.toLowerCase() ?? null : null
  })
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`

  const [feedEnabled, setFeedEnabled] = useState(false)

  useEffect(() => {
    const requestScope = new AbortController()
    void request<{ enabled: boolean }>(`${base}/feed`, { signal: requestScope.signal })
      .then(response => setFeedEnabled(response.enabled), () => undefined)
    return () => requestScope.abort()
  }, [base])

  const { snapshot, selectedId: receivedId, connection, reconnect } = useLiveWork(base, id, logsOpen)
  const operation = snapshot?.selected?.id === id ? snapshot?.selected : undefined
  const operationUnavailable = connection === 'live' && receivedId === id && !operation
  const log = logsOpen && operation ? snapshot?.log : null
  const logPlaceholder = operation?.status === 'Succeeded' || operation?.status === 'Failed'
    ? 'No log output.' : 'Waiting for log output…'

  function select(nextId: string) {
    const query = new URLSearchParams({ project: project.id, operation: nextId })
    history.replaceState(null, '', `${location.pathname}?${query}`)
    if (id === nextId) return
    setLogsOpen(false)
    setId(nextId)
  }

  async function post(path: string, upload?: File) {
    return request<{ id: string }>(base + path, {
      method: 'POST',
      headers: upload ? { 'X-CSRF': token, 'Content-Type': 'application/octet-stream' } : { 'X-CSRF': token },
      body: upload,
    })
  }

  async function run(action: () => Promise<{ id: string }>) {
    setBusy(true)
    setError('')
    try {
      const next = await action()
      select(next.id)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Request failed.') }
    finally { setBusy(false) }
  }

  const plan = operation?.result?.plan
  const image = operation?.kind === 'Publish' ? operation.result?.image : undefined
  const registry = image?.split('/')[0]
  const registryLogin = registry?.endsWith('.azurecr.io') ? `az acr login --name ${registry.split('.')[0]}\n` : ''
  return <div className="grid grid-cols-1 gap-5">
    <div>
      <p className="mb-1 text-sm font-semibold text-brand">{project.organization} / Image projects</p>
      <h1>{project.name}</h1>
    </div>
    <section className="panel">
      <h2>Upload a NuGet package</h2>
      <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault()
        if (file) void run(async () => {
          const packageVersion = await post('/packages', file)
          return post(`/plans/${packageVersion.id}`)
        })
      }}>
        <label className="grid gap-1">Package archive
          <input type="file" accept=".nupkg" onChange={event => setFile(event.target.files?.[0])} />
        </label>
        <button className="primary" disabled={!file || busy}>Review build plan</button>
      </form>
    </section>
    {feedEnabled && <section className="panel">
      <h2>Use a package from the connected feed</h2>
      <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void run(async () => {
          const pkg = await request<{ id: string }>(`${base}/packages/from-feed`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token },
            body: JSON.stringify({ packageId: values.get('packageId'), version: values.get('version') }),
          })
          return post(`/plans/${pkg.id}`)
        })
      }}>
        <label className="grid gap-1">Package ID<input className="field" name="packageId" maxLength={100} required /></label>
        <label className="grid gap-1">Version<input className="field" name="version" maxLength={100} required /></label>
        <button className="primary" disabled={busy}>Review feed build plan</button>
      </form>
    </section>}
    {error && <p className="notice" role="alert">{error}</p>}
    <LiveWork items={snapshot?.items} connection={connection} selectedId={id} onSelect={select} onReconnect={reconnect} />
    {id && <section className="panel grid grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{operation?.kind === 'Publish' ? 'Published candidate' : operation?.kind === 'Build' ? 'Build record' : 'Build plan'}</h2>
        <span aria-live="polite" data-testid="operation-status">
          {operation ? <ProgressBadge status={operation.status} stage={operation.stage} /> : operationUnavailable ? 'Operation unavailable' : 'Loading…'}
        </span>
      </div>
      {operation && <div className="text-sm text-muted empty:hidden"><QueueMessage status={operation.status} /></div>}
      {operation?.error && <p className="notice" role="alert">{operation.error}</p>}
      {plan && <>
        <p>Platform <code>{plan.platform}</code></p>
        <p>Base digest <code className="wrap-anywhere">{plan.baseImageDigest}</code></p>
        <ul className="divide-y divide-line">
          {plan.packages.map(pkg => <li key={pkg.id} className="wrap-anywhere py-2"><strong>{pkg.id}</strong> <code>{pkg.version}</code></li>)}
        </ul>
        <div className="flex flex-wrap gap-3">
          <a className="secondary" href={`${base}/operations/${id}/inputs`}>Download build inputs</a>
          <button className="primary" disabled={busy} onClick={() => void run(() => post(`/builds/${id}`))}>Build image</button>
        </div>
      </>}
      {operation?.kind === 'Build' && operation.status === 'Succeeded' && <>
        <p className="text-success">Host started offline and configured shells activated.</p>
        <button className="primary justify-self-start" disabled={busy}
          onClick={() => void run(() => post(`/publications/${id}`))}>Publish candidate</button>
      </>}
      {image && <div>
        <p className="mb-2 font-semibold">Run locally</p>
        <pre data-testid="candidate-commands">{`${registryLogin}docker pull ${image}\ndocker run --rm -p 127.0.0.1:8080:8080 ${image}`}</pre>
        <a className="secondary mt-3 inline-block" href="http://127.0.0.1:8080/demo/hello" target="_blank" rel="noreferrer">
          Open sample endpoint
        </a>
      </div>}
      {operation && <details key={id} onToggle={event => setLogsOpen(event.currentTarget.open)}>
        <summary>View operation logs</summary>
        <div className="mt-2 grid grid-cols-1 gap-2">
          <pre aria-label="Live operation log" className="max-h-72 overflow-auto">{log ? log.text || logPlaceholder : 'Loading log…'}</pre>
          <a className="justify-self-start text-sm font-semibold text-brand" href={`${base}/operations/${id}/logs`} target="_blank" rel="noreferrer">
            {log?.truncated ? 'Showing the latest output. Open full log' : 'Open full log'}
          </a>
        </div>
      </details>}
    </section>}
  </div>
}
