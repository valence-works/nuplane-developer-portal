import { useEffect, useState } from 'react'
import type { Operation, OperationStage } from '../api'

type WorkItem = Pick<Operation, 'id' | 'kind' | 'status' | 'stage'> & {
  createdUtc: string; packageId: string; version: string
}
type Snapshot = { items: WorkItem[]; selected: Operation | null; log: { text: string; truncated: boolean } | null }
type Connection = 'connecting' | 'live' | 'reconnecting' | 'unavailable'

const stageLabels: Record<OperationStage, string> = {
  ResolvingPackages: 'Resolving packages',
  BuildingImage: 'Building image',
  VerifyingImage: 'Verifying image',
  SavingImage: 'Saving verified image',
  PublishingImage: 'Publishing to registry',
}
const operationNames = { Plan: 'Plan', Build: 'Build', Publish: 'Publish' }
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function useLiveWork(base: string, id: string | null, showLog: boolean) {
  const [update, setUpdate] = useState<{ snapshot: Snapshot; selectedId: string | null }>()
  const [connection, setConnection] = useState<Connection>('connecting')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const query = new URLSearchParams()
    if (id) query.set('operation', id)
    if (showLog) query.set('log', 'true')
    const source = new EventSource(`${base}/operations/live?${query}`)
    setConnection('connecting')
    source.addEventListener('work', event => {
      setUpdate({ snapshot: JSON.parse((event as MessageEvent<string>).data) as Snapshot, selectedId: id })
      setConnection('live')
    })
    source.onerror = () => setConnection(source.readyState === EventSource.CLOSED ? 'unavailable' : 'reconnecting')
    return () => source.close()
  }, [base, id, showLog, retry])

  return { snapshot: update?.snapshot, selectedId: update?.selectedId, connection, reconnect: () => setRetry(value => value + 1) }
}

export function ProgressBadge({ status, stage }: Pick<Operation, 'status' | 'stage'>) {
  const label = status === 'Running' ? (stage ? stageLabels[stage] : 'Executing')
    : status === 'Submitted' || status === 'Queued' ? 'Queued' : status === 'Succeeded' ? 'Succeeded' : 'Failed'
  const color = status === 'Running' ? 'bg-indigo-100 text-indigo-900'
    : status === 'Failed' ? 'bg-red-100 text-red-900'
    : status === 'Succeeded' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950'
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
    {status === 'Running' && <span aria-hidden="true" className="size-1.5 rounded-full bg-current motion-safe:animate-pulse" />}
    {label}
  </span>
}

export function QueueMessage({ status }: Pick<Operation, 'status'>) {
  if (status === 'Queued') return <span>Waiting for worker</span>
  if (status === 'Submitted') return <span>Waiting for runner</span>
  return null
}

export function LiveWork({ items, connection, selectedId, onSelect, onReconnect }: {
  items: WorkItem[] | undefined; connection: Connection; selectedId: string | null
  onSelect: (id: string) => void; onReconnect: () => void
}) {
  const active = items?.filter(item => item.status === 'Queued' || item.status === 'Submitted' || item.status === 'Running') ?? []
  const recent = items?.filter(item => item.status === 'Succeeded' || item.status === 'Failed') ?? []
  const queued = active.filter(item => item.status !== 'Running').length
  const executing = active.length - queued

  function list(entries: WorkItem[]) {
    return <ul className="max-h-80 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200">
      {entries.map(item => <li key={item.id}>
        <button type="button" aria-current={item.id === selectedId ? 'true' : undefined} onClick={() => onSelect(item.id)}
          className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50 aria-current:bg-indigo-50">
          <span>
            <strong className="block wrap-anywhere text-sm">{operationNames[item.kind]} · {item.packageId} {item.version}</strong>
            <time className="text-xs text-slate-600" dateTime={item.createdUtc}>{timeFormat.format(new Date(item.createdUtc))}</time>
          </span>
          <span className="flex flex-wrap items-center justify-end gap-2 text-xs text-slate-600">
            <QueueMessage status={item.status} />
            <ProgressBadge status={item.status} stage={item.stage} />
          </span>
        </button>
      </li>)}
    </ul>
  }

  return <section className="panel grid grid-cols-1 gap-3" aria-labelledby="live-work-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="live-work-heading">Live work</h2>
      {items && <span className="text-sm text-slate-600" aria-live="polite">{queued} queued · {executing} executing</span>}
    </div>
    {connection === 'reconnecting' && <p role="status" className="text-sm text-slate-600">Reconnecting to live updates…</p>}
    {connection === 'unavailable' && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      Live updates are unavailable. <button type="button" className="secondary" onClick={onReconnect}>Retry connection</button>
    </div>}
    {active.length ? list(active) : items ? <p className="text-sm text-slate-600">No queued or executing work.</p>
      : connection !== 'unavailable' && <p className="text-sm text-slate-600">Loading work…</p>}
    {recent.length > 0 && <div className="grid grid-cols-1 gap-2">
      <h3 className="text-sm font-semibold text-slate-800">Recent results</h3>
      {list(recent)}
    </div>}
  </section>
}
