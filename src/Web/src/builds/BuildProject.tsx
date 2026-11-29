import { useEffect, useState } from 'react'
import { request, type Operation, type Project } from '../api'

export function BuildProject({ project, token }: { project: Project; token: string }) {
  const [operation, setOperation] = useState<Operation>()
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [logs, setLogs] = useState('')
  const [busy, setBusy] = useState(false)
  const [id, setId] = useState(() => {
    const query = new URLSearchParams(location.search)
    return query.get('project') === project.id ? query.get('operation') : null
  })
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    let timer: number | undefined
    async function poll() {
      try {
        const current = await request<Operation>(`${base}/operations/${id}`, { signal: controller.signal })
        if (controller.signal.aborted) return
        setOperation(current)
        if (current.status === 'Queued' || current.status === 'Submitted') timer = window.setTimeout(poll, 750)
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load the build.')
      }
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [base, id])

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
      const query = new URLSearchParams({ project: project.id, operation: next.id })
      history.replaceState(null, '', `${location.pathname}?${query}`)
      if (id !== next.id) {
        setOperation(undefined)
        setLogs('')
        setId(next.id)
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Request failed.') }
    finally { setBusy(false) }
  }

  const plan = operation?.result?.plan
  const image = operation?.kind === 'Publish' ? operation.result?.image : undefined
  return <div className="grid gap-5">
    <div>
      <p className="mb-1 text-sm font-semibold text-indigo-700">{project.organization} / Image projects</p>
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
    {error && <p className="notice" role="alert">{error}</p>}
    {id && <section className="panel grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{operation?.kind === 'Publish' ? 'Published candidate' : operation?.kind === 'Build' ? 'Build record' : 'Build plan'}</h2>
        <span aria-live="polite" data-testid="operation-status" className="badge">{operation?.status ?? 'Loading'}</span>
      </div>
      {operation?.error && <p className="notice" role="alert">{operation.error}</p>}
      {plan && <>
        <p>Platform <code>{plan.platform}</code></p>
        <p>Base digest <code className="wrap-anywhere">{plan.baseImageDigest}</code></p>
        <ul className="divide-y divide-slate-200">
          {plan.packages.map(pkg => <li key={pkg.id} className="py-2"><strong>{pkg.id}</strong> <code>{pkg.version}</code></li>)}
        </ul>
        <div className="flex flex-wrap gap-3">
          <a className="secondary" href={`${base}/operations/${id}/inputs`}>Download build inputs</a>
          <button className="primary" disabled={busy} onClick={() => void run(() => post(`/builds/${id}`))}>Build image</button>
        </div>
      </>}
      {operation?.kind === 'Build' && operation.status === 'Succeeded' && <>
        <p className="text-emerald-800">Host started offline and configured shells activated.</p>
        <button className="primary justify-self-start" disabled={busy}
          onClick={() => void run(() => post(`/publications/${id}`))}>Publish candidate</button>
      </>}
      {image && <div>
        <p className="mb-2 font-semibold">Run locally</p>
        <pre data-testid="candidate-commands">{`docker pull ${image}\ndocker run --rm -p 127.0.0.1:8080:8080 ${image}`}</pre>
        <a className="secondary mt-3 inline-block" href="http://127.0.0.1:8080/demo/hello" target="_blank" rel="noreferrer">
          Open sample endpoint
        </a>
      </div>}
      <details onToggle={event => {
        if (!event.currentTarget.open) return
        void fetch(`${base}/operations/${id}/logs`).then(response => response.ok ? response.text() : 'Could not load the log.')
          .then(setLogs, () => setLogs('Could not load the log.'))
      }}>
        <summary>View operation logs</summary>
        <pre>{logs || 'Log is empty.'}</pre>
      </details>
    </section>}
  </div>
}
