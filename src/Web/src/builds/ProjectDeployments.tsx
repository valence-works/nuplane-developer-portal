import { useEffect, useState, type FormEvent } from 'react'
import { request } from '../api'

type DeploymentState = {
  target: { id: string; name: string; app: string; container: string; group: string; account: string; provider: string } | null;
  operations: { id: string; status: string; image: string; target: string; actor: string; revision?: string; error?: string }[]
}

export function ProjectDeployments({ root, token, candidate }: {
  root: string; token: string; candidate?: { id: string; image: string }
}) {
  const url = `${root}/deployments`
  const [state, setState] = useState<DeploymentState>()
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const target = state?.target
  const queued = state?.operations.some(job => job.status === 'DeployQueued')

  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function read() {
      try {
        const value = await request<DeploymentState>(url, { signal: abort.signal })
        if (abort.signal.aborted) return
        setState(value)
        if (value.operations.some(job => job.status === 'DeployQueued')) timer = setTimeout(() => void read(), 2000)
      } catch (reason) {
        if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : 'Deployments are unavailable.')
      }
    }
    void read()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [url, refresh])

  async function deploy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!candidate || !target) return
    setError('')
    setBusy(true)
    try {
      await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token },
        body: JSON.stringify({ connectionId: target.id, publicationId: candidate.id, image: candidate.image }) })
      setReview(false)
      setRefresh(count => count + 1)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The deployment could not be queued.') }
    finally { setBusy(false) }
  }

  if (!target && !state?.operations.length && !error) return null
  return <section className="panel grid min-w-0 gap-3" aria-labelledby="deployments-title">
    <h2 id="deployments-title">Deployments</h2>
    {target && <>
      <p className="wrap-anywhere"><strong>{target.app}</strong> · {target.group} · {target.name}</p>
      {candidate ? review ? <form className="grid gap-3" onSubmit={event => void deploy(event)}>
        <dl className="grid gap-2">
          <div><dt className="font-semibold">Azure subscription</dt><dd className="wrap-anywhere">{target.account}</dd></div>
          <div><dt className="font-semibold">Container</dt><dd>{target.container}</dd></div>
          <div><dt className="font-semibold">Published image</dt><dd><code className="wrap-anywhere">{candidate.image}</code></dd></div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <button className="primary" disabled={busy || queued}>Confirm deployment</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setReview(false)}>Cancel</button>
        </div>
      </form> : <button type="button" className="secondary justify-self-start" disabled={queued} onClick={() => setReview(true)}>Review deployment</button>
        : <p className="text-sm text-muted">Select a published candidate to deploy it.</p>}
    </>}
    {error && <p className="notice" role="alert">{error}</p>}
    {!!state?.operations.length && <ol className="divide-y divide-line" aria-live="polite">
      {state.operations.map(job => <li key={job.id} className="grid gap-1 py-3 last:pb-0">
        <p><strong>{job.status === 'DeployQueued' ? 'Deploying…' : job.status}</strong> · {job.actor}</p>
        <code className="text-sm wrap-anywhere">{job.image}</code>
        {job.revision && <p className="text-sm wrap-anywhere">Azure revision <code>{job.revision}</code></p>}
        {job.error && <p className="notice" role="alert">{job.error} <code>{job.id}</code></p>}
      </li>)}
    </ol>}
  </section>
}
