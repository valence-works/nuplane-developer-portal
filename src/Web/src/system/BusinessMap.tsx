import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Organization } from '../api'
import { EmptyState, EntityIcon } from '../design/Primitives'
import { WorkspaceLink } from '../workspace/WorkspaceShell'
import type { WorkspaceLocation } from '../workspace/navigation'
import { kinds, nodeKey, type Binding, type BusinessNode, type NodeKind } from './businessGraph'
import { asTime, DependencyInspector } from './DependencyInspector'
import { EnvironmentControl, OperationsLinks, useOperationsContext } from './OperationsContext'
import { environmentLocation, selectionLocation, type MapGraph, type Navigate } from './operationsSelection'
import './business-map.css'

const art = { service: 'stack', placement: 'deployment', project: 'project', environment: 'environment', feed: 'feed', registry: 'registry' } as const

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

export default function BusinessMap({ organization, route, navigate }: { organization: Organization; route: WorkspaceLocation; navigate: Navigate }) {
  const context = useOperationsContext(organization, route)
  const { data, graph, selected, selection, loading, readAt, error, refresh, missingEnvironment } = context
  const requested = route.business?.node
  const nodes = useMemo(() => [...(graph?.nodes.values() ?? [])].sort((a,b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)), [graph])
  const titleRef = useRef<HTMLHeadingElement>(null)
  const focusInspector = useRef(false)
  const destination = (node: BusinessNode) => selectionLocation(route, node, context.fullGraph)
  useEffect(() => {
    if (selected && !requested) navigate(destination(selected), true)
  }, [selected, requested, route, navigate])
  useLayoutEffect(() => {
    if (focusInspector.current && titleRef.current) titleRef.current.focus()
    focusInspector.current = false
  }, [selected?.key])
  function followNode(next: WorkspaceLocation) {
    focusInspector.current = true
    navigate(next)
  }
  return <section className="bm-page" aria-label="Business map">
    <header className="bm-heading"><div><h1>Business map</h1><p>Configured services, deployments and project resources in {organization.name}.</p></div>
      <div className="bm-read"><WorkspaceLink route={{view:'business-connected-services',organization:organization.id,project:route.project,business:route.business}} navigate={navigate} className="project-text-link">Connected services</WorkspaceLink>{organization.role === 'Owner' && <WorkspaceLink route={{ ...route, view: 'system-configuration' }} navigate={navigate} className="project-text-link">Configure environments and services</WorkspaceLink>}{readAt && <small>Map read {asTime(readAt)}</small>}
        <button type="button" className="secondary" disabled={loading} onClick={refresh}>{loading ? 'Reading map…' : 'Refresh map'}</button></div>
    </header>
    {error && <p className="notice" role="alert">{error}{data && ' Showing the last successful read.'}</p>}
    {data && graph && <><div className="bm-controls">
      <EnvironmentControl data={data} route={route} missing={missingEnvironment}
        change={environment => navigate(environmentLocation(route, environment, context.fullGraph))}/>
      <label>Inspect resource<select value={selected?.key ?? ''} disabled={!nodes.length || Boolean(missingEnvironment)} onChange={event => {
        const node = graph.nodes.get(event.target.value)
        if (node) navigate(destination(node))
      }}>
        {!selected && <option value="">Select a resource</option>}
        {selected && !graph.nodes.has(selected.key) && <option value={selected.key}>{selected.name}</option>}
        {(Object.keys(kinds) as NodeKind[]).map(kind => {
          const group = nodes.filter(node => node.kind === kind)
          return group.length > 0 && <optgroup key={kind} label={kinds[kind]}>{group.map(node => <option key={node.key} value={node.key}>{node.name}</option>)}</optgroup>
        })}
      </select></label>
    </div>
    {selected && selection ? <div className="bm-workspace">
      <DependencyDiagram selected={selected} graph={graph} destination={destination} navigate={followNode}/>
      <div className="ops-context">
        <OperationsLinks route={route} selection={selection} navigate={navigate}/>
        <DependencyInspector organization={organization} selection={selection} graph={graph} data={data} route={route}
          destination={destination} navigate={navigate} titleRef={titleRef}/>
      </div>
    </div> : <div className="pb-panel bm-empty"><EmptyState icon="connection" title={missingEnvironment ? 'Environment unavailable' : requested ? 'Resource unavailable' : 'No configured resources'}>
      {missingEnvironment || requested ? 'Select an environment or resource you can access.' : 'This organization has no recorded services, environments or image projects yet.'}
    </EmptyState>{requested && <WorkspaceLink route={{ ...route, business: { environment: route.business?.environment } }}
        className="project-text-link" navigate={navigate}>Clear resource selection</WorkspaceLink>}</div>}</>}
  </section>
}
