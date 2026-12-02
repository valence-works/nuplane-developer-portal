import { useEffect, useRef, useState } from 'react'
import { HttpError, request } from '../api'
import { describeCloudError, type DeploymentCandidate, type HostedDeployments, type HostedReview } from './hostedDeployments'

export function DeploymentApproval({ root, token, hosted, candidate, onQueued, harbor = false }: {
  root: string; token: string; hosted: HostedDeployments; candidate: DeploymentCandidate; onQueued?: (id: string) => void; harbor?: boolean
}) {
  const { inventory, refresh } = hosted
  const target = inventory?.target, observation = inventory?.observation
  const [review, setReview] = useState<HostedReview>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const mounted = useRef(false)
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { if (review) reviewHeading.current?.focus({ preventScroll: true }) }, [review])
  const current = review && target && review.connectionId === target.id && review.target.resourceId === target.resourceId &&
    review.target.container === target.container && review.publicationId === candidate.id && review.image === candidate.image &&
    review.previousRevision === observation?.revision ? review : undefined
  const queued = inventory?.operations.some(job => job.status === 'DeployQueued')
  const ready = Boolean(target && observation?.canReview && observation.state !== 'Unavailable' && !hosted.error && !queued)
  async function submit(confirm: boolean) {
    if (!target || !ready || pending.current || (confirm && !current)) return
    pending.current = true
    setBusy(true)
    setError('')
    const url = root + '/deployments'
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token } }
    try {
      if (confirm && current) {
        const result = await request<{ id: string }>(url, { ...options, body: JSON.stringify(current) })
        if (mounted.current) { setReview(undefined); refresh(); onQueued?.(result.id) }
      } else {
        const reviewed = await request<HostedReview>(url + '/review', { ...options, body: JSON.stringify({
          connectionId: target.id, publicationId: candidate.id, image: candidate.image,
        }) })
        if (mounted.current) setReview(reviewed)
      }
    } catch (reason) {
      if (mounted.current) {
        setError(describeCloudError(reason))
        if (reason instanceof HttpError && [400, 401, 403, 404, 409].includes(reason.status)) setReview(undefined)
        refresh()
      }
    } finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  if (!target) return null
  return <div className="grid min-w-0 gap-2">
    {current ? <form aria-label="Review hosted deployment" className="grid gap-3" onSubmit={event => { event.preventDefault(); void submit(true) }}>
      <h3 ref={reviewHeading} tabIndex={-1} className="font-bold">Review hosted deployment</h3>
      <dl className="harbor-facts">
        <dt>Cloud target</dt><dd>{current.target.provider} · {current.target.name}</dd>
        <dt>Application</dt><dd>{current.target.app} · {current.target.group}</dd>
        <dt>Azure subscription</dt><dd>{current.target.account}</dd>
        <dt>Provider resource</dt><dd><code>{current.target.resourceId}</code></dd>
        <dt>Container</dt><dd>{current.target.container}</dd>
        <dt>{observation?.state === 'NotReady' ? 'Failed revision to replace' : 'Current serving revision'}</dt><dd><code>{current.previousRevision}</code></dd>
        <dt>Publication</dt><dd><code>{current.publicationId}</code></dd>
        <dt>Published image</dt><dd><code>{current.image}</code></dd>
      </dl>
      <p className="text-sm">Approval requests a new revision of this application using the reviewed manifest digest.</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="primary" disabled={!ready || busy}>{harbor ? 'Confirm hosted deployment' : 'Confirm deployment'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setReview(undefined)}>Cancel</button>
      </div>
    </form> : <button type="button" className="secondary justify-self-start" disabled={!ready || busy} onClick={() => void submit(false)}>
      {harbor ? 'Review target and manifest' : 'Review deployment'}
    </button>}
    {review && !current && <p role="status">The target, candidate, or serving revision changed. Review the current selection again.</p>}
    {!ready && <p className="text-sm text-muted">{queued ? 'A deployment is already in progress.' : 'Review is available when the provider confirms a stable revision that can be replaced.'}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </div>
}
