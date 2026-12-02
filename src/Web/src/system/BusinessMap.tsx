import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { HttpError, request, type Organization } from '../api'
import { connectionChange, endpointHealthTitle } from '../deployment-preview/contract'
import { EmptyState, EntityIcon } from '../design/Primitives'
import { WorkspaceLink } from '../workspace/WorkspaceShell'
import type { WorkspaceLocation } from '../workspace/navigation'
import { businessGraph, kinds, nodeKey, type Binding, type BusinessNode, type NodeKind, type SystemInventory } from './businessGraph'
import './business-map.css'

type MapGraph = ReturnType<typeof businessGraph>
type Navigate = (route: WorkspaceLocation, replace?: boolean) => void
const art = { service: 'stack', placement: 'deployment', project: 'project', environment: 'environment', feed: 'feed', registry: 'registry' } as const
const asTime = (value: string) => <time dateTime={value}>{new Date(value).toLocaleString()}</time>

function DependencyDiagram({ selected, graph, destination, navigate }: {
  selected: BusinessNode; graph: MapGraph; destination: (node: BusinessNode) => WorkspaceLocation; navigate: Navigate
}) {
  const field = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState<string[]>([])
  const incoming = graph.bindings.filter(edge => edge.target === selected.key)
  const outgoing = graph.bindings.filter(edge => edge.source === selected.key)
  useLayoutEffect(() => {
    const diagram = field.current!
    const elements = new Map(Array.from(diagram.querySelectorAll<HTMLElement>('[data-map-node]')).map(el => [el.dataset.mapNode!, el]))
    function redraw() {
      const area = diagram.getBoundingClientRect()
      if (area.width < 600) { setLines([]); return }
      const paths = graph.bindings.filter(edge => edge.source === selected.key || edge.target === selected.key).flatMap(edge => {
        const a = elements.get(edge.source)?.getBoundingClientRect(), b = elements.get(edge.target)?.getBoundingClientRect()
        if (!a || !b) return []
        const start = a.right - area.left, end = b.left - area.left - 2
        const from = a.top + a.height / 2 - area.top, to = b.top + b.height / 2 - area.top, middle = (start + end) / 2
        return [`M ${start} ${from} H ${middle} V ${to} H ${end}`]
      })
      setLines(paths)
    }
    const observer = new ResizeObserver(redraw)
    observer.observe(diagram)
    for (const element of elements.values()) observer.observe(element)
    redraw()
    return () => observer.disconnect()
  }, [selected.key, graph])
  function neighbors(edges: Binding[], inbound: boolean) {
    return <div className="bm-column"><h3>{inbound ? 'Incoming bindings' : 'Outgoing bindings'}</h3>
      <div className="bm-node-list">{edges.length ? edges.map(edge => {
        const other = graph.nodes.get(inbound ? edge.source : edge.target)!
        return <div data-map-node={other.key} key={other.key} className="bm-node">
          <WorkspaceLink route={destination(other)} navigate={navigate}>
            <span className="bm-node-kind"><EntityIcon kind={art[other.kind]} size={23}/>{kinds[other.kind]}</span>
            <strong>{other.name}</strong><span className="bm-relation">{edge.label}</span>
          </WorkspaceLink>
        </div>
      }) : <p className="bm-no-binding">None configured</p>}</div>
    </div>
  }
  return <section className="bm-diagram" aria-label="Configured dependency map">
    <div className="bm-diagram-field" ref={field}>
      <svg className="bm-edges" aria-hidden="true"><defs><marker id="bm-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L7 4L1 7" fill="none" stroke="currentColor"/></marker></defs>
        {lines.map((d, i) => <path key={i} d={d} fill="none" stroke="currentColor" markerEnd="url(#bm-arrow)"/>)}</svg>
      {neighbors(incoming, true)}
      <div className="bm-column bm-center"><h3>Selected resource</h3><div className="bm-node-list">
        <div className="bm-current" data-map-node={selected.key}>
          <EntityIcon kind={art[selected.kind]} size={44}/><span className="bm-node-kind">{kinds[selected.kind]}</span><strong>{selected.name}</strong>
        </div>
      </div></div>
      {neighbors(outgoing, false)}
    </div>
  </section>
}

function MonitorObservation({ organization, execution }: { organization: string; execution: string }) {
  type Snapshot = { status: string; plan: {reconnectionPolicy?: string}; connectionState?: string; lastReconnection?: {reconnectedUtc:string}; availability: { state: string; connection?: string; observedAt?: string; httpStatus?: number } | null }
  const [snapshot, setSnapshot] = useState<Snapshot>(), [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      try {
        const value = await request<Snapshot>('/api/orgs/' + organization + '/system/monitoring/executions/' + execution, {signal:controller.signal})
        if (!controller.signal.aborted) { setSnapshot(value); setError(false) }
      } catch { if (!controller.signal.aborted) setError(true) }
      if (!controller.signal.aborted) timer = setTimeout(read, 10000)
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [organization, execution])
  return <section aria-label="Monitoring evidence"><h3>Monitoring deployment</h3>
    <p>{snapshot?.status ?? 'Reading receipt…'}</p><code className="bm-record">{execution}</code>
    <h3>{endpointHealthTitle(snapshot?.availability?.connection, error)}</h3><p>{error ? 'Observation unavailable' : snapshot?.availability?.state ?? 'Awaiting observation'}
      {!error && snapshot?.availability?.httpStatus ? ' · HTTP ' + snapshot.availability.httpStatus : ''}</p>
    {!error && <p>{connectionChange(snapshot?.availability?.connection, snapshot?.connectionState, snapshot?.plan.reconnectionPolicy)}</p>}
    {snapshot?.lastReconnection && <p>Relay reconnected {asTime(snapshot.lastReconnection.reconnectedUtc)}</p>}
    {!error && snapshot?.availability?.observedAt && <small>{asTime(snapshot.availability.observedAt)}</small>}</section>
}

function DependencyInspector({ organization, selected, graph, data, route, navigate, destination }: {
  organization: Organization; selected: BusinessNode; graph: MapGraph; data: SystemInventory; route: WorkspaceLocation
  navigate: Navigate; destination: (node: BusinessNode) => WorkspaceLocation
}) {
  const placed = selected.placement
  const recorded = placed?.deployment
  const incoming = graph.bindings.filter(edge => edge.target === selected.key)
  const placements = graph.servicePlacements.get(selected.key) ?? []
  return <aside aria-label="Dependency inspector" className="pb-inspector bm-inspector">
    <p className="pb-kicker">Dependency inspector</p><h2>{selected.name}</h2><span className="bm-type">{kinds[selected.kind]}</span>
    <dl className="bm-facts">
      <dt>Owning organization</dt><dd>{organization.name}</dd>
      <dt>Resource ID</dt><dd><code>{selected.id}</code></dd>
      {selected.revision != null && <><dt>Configuration revision</dt><dd>{selected.revision}</dd></>}
      <dt>Configuration updated</dt><dd>{selected.updatedUtc ? asTime(selected.updatedUtc) : 'Time not recorded'}</dd>
    </dl>
    {selected.kind === 'environment' && !incoming.length && <p>No service placements are configured in this environment.</p>}
    {(selected.kind === 'registry' || selected.kind === 'feed') && <section><h3>Configured consumers</h3>
      {incoming.length ? <ul>{incoming.map(edge => {
        const node = graph.nodes.get(edge.source)!
        return <li key={node.key}><WorkspaceLink route={destination(node)} navigate={navigate}>{node.name}</WorkspaceLink></li>
      })}</ul> : <p>No project assignments in this view.</p>}</section>}
    {selected.kind === 'service' && <section><h3>Environment placements</h3>
      {placements.length ? <ul>{placements.map(p => <li key={p.id}><WorkspaceLink route={{ ...route, business: { environment: p.placement?.environment?.id, node: p.key }, project: p.projectId }} navigate={navigate}>
        {p.placement?.environment?.name ?? 'Environment'} · {p.placement?.project?.name ?? 'Direct deployment'}
      </WorkspaceLink></li>)}</ul> : <p>No configured placements.</p>}</section>}
    {placed?.monitoringExecutionId && <MonitorObservation key={placed.monitoringExecutionId} organization={organization.id} execution={placed.monitoringExecutionId}/>}
    {placed && !placed.monitoringExecutionId && <section><h3>Recorded deployment</h3>
      {recorded ? <><p className="bm-record">Revision <strong>{recorded.revision}</strong></p><code className="bm-record">{recorded.image}</code>
        <p>Completed {asTime(recorded.completedUtc)}</p>
        {placed.project && <WorkspaceLink route={{ ...route, project: placed.project.id, view: 'harbor-review', operation: recorded.id, harbor: { facility: 'hosted-berth' } }} navigate={navigate}>Inspect hosted operation</WorkspaceLink>}
      </> : placed.localLaunchId ? <><p>Local Berth launch</p><code className="bm-record">{placed.localLaunchId}</code></> : <p>{data.canManage ? 'No hosted operation is linked to this placement.' : 'Hosted operation details require owner access.'}</p>}
      <p className="bm-muted">Live runtime health is available from its runtime inspector when supported.</p></section>}
    {placed?.environment && <WorkspaceLink route={{ view:'deployment-preview', organization:organization.id, project:selected.projectId,
      preview:{ environment:placed.environment.id, application:placed.monitoringExecutionId ? undefined : selected.id, execution:placed.monitoringExecutionId } }}
      navigate={navigate}>{placed.monitoringExecutionId ? 'View monitoring deployment' : 'Add monitoring to this application'}</WorkspaceLink>}
    {selected.projectId && <div className="bm-project-links">
      <WorkspaceLink route={{ ...route, project: selected.projectId, view: 'harbor-review', operation: undefined, harbor: { facility: 'workshop', resource: selected.projectId } }} navigate={navigate}>Open project in Harbor</WorkspaceLink>
      <WorkspaceLink route={{ ...route, project: selected.projectId, view: 'project', operation: undefined, harbor: undefined }} navigate={navigate}>Open project in Workbench</WorkspaceLink>
    </div>}
  </aside>
}

export default function BusinessMap({ organization, route, navigate }: { organization: Organization; route: WorkspaceLocation; navigate: Navigate }) {
  const [snapshot, setSnapshot] = useState<{ data?: SystemInventory; readAt?: string; error?: string }>()
  const [generation, setGeneration] = useState(0)
  const [loading, setLoading] = useState(true)
  const selectedEnvironment = route.business?.environment, requested = route.business?.node
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    request<SystemInventory>('/api/orgs/' + organization.id + '/system', { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return
      if (value.organizationId !== organization.id) setSnapshot({ error: 'The requested organization is unavailable.' })
      else setSnapshot({ data: value, readAt: new Date().toISOString() })
    }, reason => {
      if (controller.signal.aborted) return
      const denied = reason instanceof HttpError && [401,403,404].includes(reason.status)
      setSnapshot(previous => ({ ...(denied ? {} : previous), error: denied ? 'The organization map is unavailable.' : 'The configured resources could not be refreshed.' }))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [organization.id, generation])
  const data = snapshot?.data
  const graph = useMemo(() => data ? businessGraph(data, selectedEnvironment) : undefined, [data, selectedEnvironment])
  const missingEnvironment = data && selectedEnvironment && !data.environments.some(env => env.id === selectedEnvironment)
  const nodes = useMemo(() => [...(graph?.nodes.values() ?? [])].sort((a,b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)), [graph])
  const first = graph?.nodes.get(nodeKey('project', route.project ?? '')) ?? nodes.find(n => n.kind === 'service') ?? nodes.find(n => n.kind === 'project') ?? nodes[0]
  const selected = missingEnvironment ? undefined : requested ? graph?.nodes.get(requested) : first
  function destination(node: BusinessNode): WorkspaceLocation {
    return { ...route, project: node.projectId ?? route.project, business: { environment: selectedEnvironment, node: node.key } }
  }
  useEffect(() => {
    if (selected && !requested) navigate(destination(selected), true)
  }, [selected, requested, route, navigate])
  function filter(environment?: string) {
    // Switching scope starts at a resource actually configured in the destination.
    navigate({ ...route, business: { environment } })
  }
  return <section className="bm-page" aria-label="Business map">
    <header className="bm-heading"><div><h1>Business map</h1><p>Configured services, deployments and project resources in {organization.name}.</p></div>
      <div className="bm-read"><WorkspaceLink route={{view:'business-connected-services',organization:organization.id,project:route.project}} navigate={navigate} className="project-text-link">Connected services</WorkspaceLink>{organization.role === 'Owner' && <WorkspaceLink route={{ ...route, view: 'system-configuration' }} navigate={navigate} className="project-text-link">Configure environments and services</WorkspaceLink>}{snapshot?.readAt && <small>Map read {asTime(snapshot.readAt)}</small>}
        <button type="button" className="secondary" disabled={loading} onClick={() => setGeneration(i => i + 1)}>{loading ? 'Reading map…' : 'Refresh map'}</button></div>
    </header>
    {snapshot?.error && <p className="notice" role="alert">{snapshot.error}{data && ' Showing the last successful read.'}</p>}
    {data && graph && <><div className="bm-controls">
      <label>Environment<select value={selectedEnvironment ?? ''} onChange={event => filter(event.target.value || undefined)}>
        <option value="">All environments</option>{missingEnvironment && <option value={selectedEnvironment}>Unavailable environment</option>}
        {data.environments.map(env => <option key={env.id} value={env.id}>{env.name}</option>)}</select></label>
      <label>Inspect resource<select value={selected?.key ?? ''} disabled={!nodes.length || Boolean(missingEnvironment)} onChange={event => {
        const node = graph.nodes.get(event.target.value)
        if (node) navigate(destination(node))
      }}>
        {!selected && <option value="">Select a resource</option>}
        {(Object.keys(kinds) as NodeKind[]).map(kind => {
          const group = nodes.filter(node => node.kind === kind)
          return group.length > 0 && <optgroup key={kind} label={kinds[kind]}>{group.map(node => <option key={node.key} value={node.key}>{node.name}</option>)}</optgroup>
        })}
      </select></label>
    </div>
    {selected ? <div className="bm-workspace">
      <DependencyDiagram selected={selected} graph={graph} destination={destination} navigate={navigate}/>
      <DependencyInspector organization={organization} selected={selected} graph={graph} data={data} route={route} destination={destination} navigate={navigate}/>
    </div> : <div className="pb-panel bm-empty"><EmptyState icon="connection" title={missingEnvironment ? 'Environment unavailable' : requested ? 'Resource unavailable' : 'No configured resources'}>
      {missingEnvironment || requested ? 'Select an environment or resource you can access.' : 'This organization has no recorded services, environments or image projects yet.'}
    </EmptyState></div>}</>}
  </section>
}
