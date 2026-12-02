import { useCallback, useEffect, useRef, useState } from 'react'
import { HttpError, request } from '../api'
import { describeCloudError, readHostedDeployments, type DeploymentCandidate, type HostedDeployments, type HostedReview } from './hostedDeployments'

export function DeploymentApproval({ root, token, hosted, candidate, onQueued, harbor = false }: {
  root: string; token: string; hosted: HostedDeployments; candidate: DeploymentCandidate; onQueued?: (id: string) => void; harbor?: boolean
}) {
  const { inventory, refresh } = hosted
  const target = inventory?.target, observation = inventory?.observation
  const [review, setReview] = useState<HostedReview>()
  const [error, setError] = useState('')
  const [phase, setPhase] = useState<'review' | 'confirm' | 'check'>()
  const [receipt, setReceipt] = useState<'unverified' | 'absent'>()
  const busy = phase !== undefined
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
  const accepted = useCallback((id: string) => {
    setReview(undefined)
    setReceipt(undefined)
    setError('')
    refresh()
    onQueued?.(id)
  }, [refresh, onQueued])
  useEffect(() => {
    if (receipt === 'absent' && review && !pending.current && !hosted.error && inventory?.operations.some(job => job.id === review.id))
      accepted(review.id)
  }, [receipt, review, inventory, hosted.error, accepted])

  async function reconnect(original: HostedReview) {
    setPhase('check')
    setReceipt('unverified')
    try {
      const latest = await readHostedDeployments(root, original.id)
      if (!mounted.current) return
      if (latest.operations.some(job => job.id === original.id)) accepted(original.id)
      else {
        setReceipt('absent')
        setError('No deployment operation was found for this review. You can retry the same confirmation while the review is current.')
        refresh()
      }
    } catch (reason) {
      if (!mounted.current) return
      setError('The deployment receipt could not be checked. ' + describeCloudError(reason))
      refresh()
    }
  }

  async function submit(action: 'review' | 'confirm' | 'check') {
    if (!target || pending.current || (action === 'check' ? !receipt : !ready)) return
    if ((action === 'review' && receipt) || (action === 'confirm' && (!current || receipt === 'unverified'))) return
    pending.current = true
    setPhase(action)
    setError('')
    const url = root + '/deployments'
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token } }
    try {
      if (action === 'check' && review) {
        await reconnect(review)
      } else if (action === 'confirm' && current) {
        const result = await request<{ id: string }>(url, { ...options, body: JSON.stringify(current) })
        if (mounted.current) accepted(result.id)
      } else if (action === 'review') {
        const reviewed = await request<HostedReview>(url + '/review', { ...options, body: JSON.stringify({
          connectionId: target.id, publicationId: candidate.id, image: candidate.image,
        }) })
        if (mounted.current) setReview(reviewed)
      }
    } catch (reason) {
      if (!mounted.current) return
      const rejected = reason instanceof HttpError && [400, 401, 403, 404, 409].includes(reason.status)
      if (action === 'confirm' && current && !rejected) await reconnect(current)
      else {
        if (rejected) { setReview(undefined); setReceipt(undefined) }
        setError(describeCloudError(reason))
        refresh()
      }
    } finally { pending.current = false; if (mounted.current) setPhase(undefined) }
  }
  const displayed = receipt ? review : current
  if (!target) return null
  return <div className="grid min-w-0 gap-2">
    {displayed ? <form aria-label="Review hosted deployment" className="grid gap-3" onSubmit={event => { event.preventDefault(); void submit('confirm') }}>
      <h3 ref={reviewHeading} tabIndex={-1} className="font-bold">Review hosted deployment</h3>
      <dl className="harbor-facts">
        <dt>Cloud target</dt><dd>{displayed.target.provider} · {displayed.target.name}</dd>
        <dt>Application</dt><dd>{displayed.target.app} · {displayed.target.group}</dd>
        <dt>Azure subscription</dt><dd>{displayed.target.account}</dd>
        <dt>Provider resource</dt><dd><code>{displayed.target.resourceId}</code></dd>
        <dt>Container</dt><dd>{displayed.target.container}</dd>
        <dt>{receipt ? 'Reviewed baseline revision' : observation?.state === 'NotReady' ? 'Failed revision to replace' : 'Current serving revision'}</dt><dd><code>{displayed.previousRevision}</code></dd>
        <dt>Publication</dt><dd><code>{displayed.publicationId}</code></dd>
        <dt>Published image</dt><dd><code>{displayed.image}</code></dd>
      </dl>
      <p className="text-sm">Approval requests a new revision of this application using the reviewed manifest digest.</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="primary" disabled={!current || !ready || busy || receipt === 'unverified'}>{harbor ? 'Confirm hosted deployment' : 'Confirm deployment'}</button>
        <button type="button" className="secondary" disabled={busy || receipt === 'unverified'} onClick={() => { setReview(undefined); setReceipt(undefined); setError('') }}>Cancel</button>
      </div>
    </form> : <button type="button" className="secondary justify-self-start" disabled={!ready || busy} onClick={() => void submit('review')}>
      {harbor ? 'Review target and manifest' : 'Review deployment'}
    </button>}
    {receipt && <button type="button" className="secondary justify-self-start" disabled={busy} onClick={() => void submit('check')}>Check deployment status</button>}
    {busy && <p role="status">{phase === 'review' ? 'Reviewing target and manifest…' : phase === 'confirm' ? 'Confirming deployment…' : 'Checking deployment status…'}</p>}
    {review && !current && !receipt && <p role="status">The target, candidate, or serving revision changed. Review the current selection again.</p>}
    {!ready && <p className="text-sm text-muted">{queued ? 'A deployment is already in progress.' : 'Review is available when the provider confirms a stable revision that can be replaced.'}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </div>
}
