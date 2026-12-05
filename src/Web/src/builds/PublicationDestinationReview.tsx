import { useEffect, useRef, useState, type ReactNode } from 'react'
import { request } from '../api'

type Review = {
  buildId: string; image: string | null; projectRevision: number
  destination: { host: string; repository: string } | null
  publicationId: string | null
}

export function PublicationDestinationReview({ url, configure, busy, onConfirm, onOpen, onCancel, onRefresh }: {
  url: string; configure?: ReactNode; busy: boolean; onConfirm: (revision: number) => void; onOpen: (id: string) => void
  onCancel: () => void; onRefresh: () => void
}) {
  const [review, setReview] = useState<Review>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { heading.current?.focus() }, [])
  useEffect(() => {
    const abort = new AbortController()
    request<Review>(url, { signal: abort.signal }).then(setReview, reason => {
      if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load publication review.')
    })
    return () => abort.abort()
  }, [url, attempt])

  const publicationId = review?.publicationId
  return <section className="grid gap-3 rounded-lg border border-line p-3" aria-label="Publication review">
    <h3 ref={heading} tabIndex={-1} className="font-semibold">Review publication</h3>
    {!review && !error && <p role="status">Reading the destination…</p>}
    {error && <p role="alert" className="notice">{error}</p>}
    {review && <dl className="grid gap-1">
      <dt>Verified image</dt><dd><code className="wrap-anywhere">{review.image ?? review.buildId}</code></dd>
      <dt>Destination</dt><dd>{review.destination
        ? <code className="wrap-anywhere">{review.destination.host}/{review.destination.repository}</code>
        : 'No registry and repository selected'}</dd>
    </dl>}
    {review && !review.destination && !review.publicationId && (configure ?? <p>Ask an organization owner to connect a registry and repository, then refresh the destination.</p>)}
    <div className="flex flex-wrap gap-2">
      {publicationId && <button className="primary" type="button"
        onClick={() => onOpen(publicationId)}>Open recorded publication</button>}
      {review?.destination && !review.publicationId && <button className="primary" type="button" disabled={busy}
        onClick={() => onConfirm(review.projectRevision)}>Confirm publication</button>}
      <button className="secondary" type="button" disabled={busy} onClick={() => {
        onRefresh()
        setError('')
        setReview(undefined)
        setAttempt(value => value + 1)
      }}>Refresh destination</button>
      <button className="secondary" type="button" disabled={busy} onClick={onCancel}>Cancel publication</button>
    </div>
  </section>
}
