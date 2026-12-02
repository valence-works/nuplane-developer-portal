import { useEffect, useState } from 'react'
import type { Operation, OperationKind, OperationStage } from '../api'
import { EntityIcon } from '../design/Primitives'
import type { EntityArtKey } from '../design/art/art'

type WorkItem = Pick<Operation, 'id' | 'kind' | 'status' | 'stage'> & {
  createdUtc: string; packageId: string; version: string; automatic: boolean; needsExplicitBuild: boolean
}
type Snapshot = { items: WorkItem[]; selected: Operation | null; log: { text: string; truncated: boolean } | null }
export type Connection = 'connecting' | 'live' | 'reconnecting' | 'unavailable'

export const stageLabels: Record<OperationStage, string> = {
  ResolvingPackages: 'Resolving packages',
  BuildingImage: 'Building image',
  VerifyingImage: 'Verifying image',
  SavingImage: 'Saving verified image',
  PublishingImage: 'Publishing to registry',
}
const operationNames = { Plan: 'Plan', Build: 'Build', Publish: 'Publish' }
const operationIcons = { Plan: 'manifest', Build: 'build', Publish: 'registry' } satisfies Record<OperationKind, EntityArtKey>
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function useLiveWork(base: string, id: string | null, kind: OperationKind | 'all' | undefined, showLog: boolean) {
  const [update, setUpdate] = useState<{ snapshot: Snapshot; selectedId: string | null; kind?: OperationKind | 'all' }>()
  const [connection, setConnection] = useState<Connection>('connecting')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!kind) return
    const query = new URLSearchParams()
    if (kind !== 'all') query.set('kind', kind)
    if (id) query.set('operation', id)
    if (showLog) query.set('log', 'true')
    const source = new EventSource(`${base}/operations/live?${query}`)
    setConnection('connecting')
    source.addEventListener('work', event => {
      setUpdate({ snapshot: JSON.parse((event as MessageEvent<string>).data) as Snapshot, selectedId: id, kind })
      setConnection('live')
    })
    source.onerror = () => setConnection(source.readyState === EventSource.CLOSED ? 'unavailable' : 'reconnecting')
    return () => source.close()
  }, [base, id, kind, showLog, retry])

  const selectionReady = update?.selectedId === id && update?.kind === kind
  return { snapshot: update?.snapshot, selectionReady, connection, reconnect: () => setRetry(value => value + 1) }
}

export function ProgressBadge({ status, stage }: Pick<Operation, 'status' | 'stage'>) {
  const label = status === 'Running' ? (stage ? stageLabels[stage] : 'Executing')
    : status === 'Submitted' || status === 'Queued' ? 'Queued' : status === 'Succeeded' ? 'Succeeded' : 'Failed'
  return <span className="work-badge" data-status={status}>
    {status === 'Running' && <span aria-hidden="true" className="size-1.5 rounded-full bg-current motion-safe:animate-pulse" />}
    {label}
  </span>
}

export function QueueMessage({ status }: Pick<Operation, 'status'>) {
  if (status === 'Queued') return <span>Waiting for worker</span>
  if (status === 'Submitted') return <span>Waiting for runner</span>
  return null
}

export function LiveWork({ items, connection, selectedId, publicationsOnly, onSelect, onReconnect }: {
  items: WorkItem[] | undefined; connection: Connection; selectedId: string | null
  publicationsOnly: boolean
  onSelect: (kind: OperationKind, id: string) => void; onReconnect: () => void
}) {
  const active = items?.filter(item => item.status === 'Queued' || item.status === 'Submitted' || item.status === 'Running') ?? []
  const recent = items?.filter(item =>
    (item.status === 'Succeeded' || item.status === 'Failed') && (!publicationsOnly || item.kind === 'Publish')) ?? []
  const queued = active.filter(item => item.status !== 'Running').length
  const executing = active.length - queued

  function list(entries: WorkItem[]) {
    return <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
      {entries.map(item => <li key={item.id}>
        <button type="button" aria-current={item.id === selectedId ? 'true' : undefined} onClick={() => onSelect(item.kind, item.id)}
          className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-panel-hover aria-current:bg-selected">
          <span className="pb-entity-heading min-w-0">
            <EntityIcon kind={operationIcons[item.kind]} size={35} />
            <span className="min-w-0">
              <strong className="block wrap-anywhere text-sm">{item.automatic && item.kind !== 'Publish' ? 'Automatic ' : ''}{operationNames[item.kind]} · {item.packageId} {item.version}</strong>
              <time className="text-xs text-muted" dateTime={item.createdUtc}>{timeFormat.format(new Date(item.createdUtc))}</time>
            </span>
          </span>
          <span className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted">
            <QueueMessage status={item.status} />
            {item.needsExplicitBuild ? <span className="work-badge">Needs explicit build</span> : <ProgressBadge status={item.status} stage={item.stage} />}
          </span>
        </button>
      </li>)}
    </ul>
  }

  return <section className="panel grid grid-cols-1 gap-3" aria-labelledby="live-work-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="pb-entity-heading"><EntityIcon kind="operation" size={40} /><h2 id="live-work-heading">Live work</h2></div>
      {items && <span className="text-sm text-muted" aria-live="polite">{queued} queued · {executing} executing</span>}
    </div>
    {connection === 'reconnecting' && <p role="status" className="text-sm text-muted">Reconnecting to live updates…</p>}
    {connection === 'unavailable' && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted">
      Live updates are unavailable. <button type="button" className="secondary" onClick={onReconnect}>Retry connection</button>
    </div>}
    {active.length ? list(active) : items ? <p className="text-sm text-muted">No queued or executing work.</p>
      : connection !== 'unavailable' && <p className="text-sm text-muted">Loading work…</p>}
    {recent.length > 0 && <div className="grid grid-cols-1 gap-2">
      <h3 className="text-sm font-semibold text-ink">{publicationsOnly ? 'Recent publications' : 'Recent results'}</h3>
      {list(recent)}
    </div>}
  </section>
}
