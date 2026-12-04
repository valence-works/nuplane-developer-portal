import type { Ref } from 'react'
import { EmptyState, EntityIcon, StatusBadge } from '../design/Primitives'
import { WorkspaceLink } from '../workspace/WorkspaceShell'
import type { WorkspaceLocation } from '../workspace/navigation'
import { nodeKey, type BusinessNode, type Identity } from './businessGraph'
import type { MapGraph, Navigate, SelectedResource } from './operationsSelection'

export function MapEnvironmentLayer({ environments, graph, scope, destination, navigate, heading }: {
  environments: Identity[]; graph: MapGraph; scope?: string; destination: (environment: string) => WorkspaceLocation
  navigate: Navigate; heading: Ref<HTMLHeadingElement>
}) {
  const count = new Map<string, number>()
  for (const node of graph.nodes.values()) {
    const placement = node.placement
    if (!placement?.environment || !placement.service) continue
    const id = placement.environment.id
    count.set(id, (count.get(id) ?? 0) + 1)
  }

  return <section className="pb-panel bm-layer" aria-labelledby="bm-layer-heading">
    <h2 id="bm-layer-heading" ref={heading} tabIndex={-1}>Environments</h2>
    <p>Choose an environment to follow its configured service placements.</p>
    {environments.length ? <ul className="bm-layer-environments">
      {environments.map(environment => {
        const placements = count.get(environment.id) ?? 0
        return <li key={environment.id}>
          <WorkspaceLink route={destination(environment.id)} navigate={navigate} current={scope === environment.id} className="bm-layer-environment">
            <EntityIcon kind="environment" size={40}/><strong>{environment.name}</strong>
            <span>{placements} service {placements === 1 ? 'placement' : 'placements'}</span>
          </WorkspaceLink>
        </li>
      })}
    </ul> : <EmptyState icon="environment" title="No configured environments">An organization owner can create an environment in configuration.</EmptyState>}
    <p>Environment runtime observation <StatusBadge>Unavailable</StatusBadge></p>
  </section>
}

export function MapRelationshipList({ selected, graph, destination, navigate }: {
  selected: BusinessNode; graph: MapGraph; destination: (node: BusinessNode) => WorkspaceLocation; navigate: Navigate
}) {
  const bindings = graph.bindings.filter(edge => edge.source === selected.key || edge.target === selected.key)
  if (!bindings.length) return null
  return <details className="pb-panel bm-layer bm-relationship-list">
    <summary>Read configured relationships</summary>
    <dl>{bindings.map(({ source, label, target }) => {
      const from = graph.nodes.get(source)!, to = graph.nodes.get(target)!
      return <div key={JSON.stringify([source, label, target])}>
        <dt>{label}</dt>
        <dd><span>From </span><WorkspaceLink route={destination(from)} navigate={navigate}>{from.name}</WorkspaceLink></dd>
        <dd><span>To </span><WorkspaceLink route={destination(to)} navigate={navigate}>{to.name}</WorkspaceLink></dd>
      </div>
    })}</dl>
  </details>
}

export function MapLayerHeading({ route, selection, graph, heading, navigate }: {
  route: WorkspaceLocation; selection?: SelectedResource; graph: MapGraph; heading: Ref<HTMLHeadingElement>; navigate: Navigate
}) {
  const environment = graph.nodes.get(nodeKey('environment', route.business?.environment ?? ''))
  const evidence = route.mapLayer === 'evidence'
  const canInspect = selection?.selected.kind === 'service' || selection?.selected.kind === 'placement'
  return <section className="pb-panel bm-layer" aria-labelledby="bm-layer-heading">
    <h2 id="bm-layer-heading" ref={heading} tabIndex={-1}>{evidence ? 'Deployment evidence' : environment ? `Resources in ${environment.name}` : 'Resources'}</h2>
    {evidence ? <>
      {selection?.realization ? <p>Inspect the evidence linked to {selection.realization.name} in the resource inspector.</p>
        : <p>{canInspect ? 'This logical service has no placement in the selected environment.' : 'Select a service placement to inspect its deployment evidence.'}</p>}
      <p>Current service runtime observation <StatusBadge>Unavailable</StatusBadge></p>
      <p>Recorded qualification runs apply to their own Docker targets.</p>
    </> : <>
      {canInspect && !selection?.realization
        ? <p role="status">No placement is configured in this environment.</p>
        : <p>Follow a configured relationship to inspect its resource.</p>}
      {selection?.realization && <WorkspaceLink route={{ ...route, mapLayer: 'evidence' }} navigate={navigate} className="project-text-link">
        View deployment evidence
      </WorkspaceLink>}
    </>}
  </section>
}
