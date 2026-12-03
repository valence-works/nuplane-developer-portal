import type { WorkspaceLocation } from '../workspace/navigation'
import { nodeKey, type businessGraph, type BusinessNode } from './businessGraph'

export type MapGraph = ReturnType<typeof businessGraph>
export type Navigate = (route: WorkspaceLocation, replace?: boolean) => void
export type SelectedResource = { selected: BusinessNode; realization?: BusinessNode; environment?: BusinessNode }

export function selectResource(fullGraph: MapGraph, graph: MapGraph, node: string, environmentId?: string): SelectedResource | undefined {
  const environment = environmentId ? fullGraph.nodes.get(nodeKey('environment', environmentId)) : undefined
  if (environmentId && !environment) return
  const selected = graph.nodes.get(node) ?? fullGraph.nodes.get(node)
  if (!selected || (selected.kind !== 'service' && !graph.nodes.has(node))) return
  const realization = selected.kind === 'placement' ? selected : environment && selected.kind === 'service'
    ? fullGraph.servicePlacements.get(selected.key)?.find(placement => placement.placement?.environment?.id === environment.id)
    : undefined
  return { selected, realization, environment: environment ?? realization?.placement?.environment }
}

export function selectionLocation(route: WorkspaceLocation, node: BusinessNode, graph?: MapGraph): WorkspaceLocation {
  const environment = route.business?.environment
  const placement = node.kind === 'service' && environment
    ? graph?.servicePlacements.get(node.key)?.find(item => item.placement?.environment?.id === environment)
    : undefined
  return { ...route, project: placement?.projectId ?? node.projectId ?? route.project, business: { environment, node: node.key } }
}

export function environmentLocation(route: WorkspaceLocation, environment: string | undefined, graph?: MapGraph): WorkspaceLocation {
  const selected = graph?.nodes.get(route.business?.node ?? '')
  // A placement belongs to one environment. Follow its configured service into the new scope.
  const logical = selected?.placement?.service ?? selected
  const target = { ...route, operation: undefined, harbor: undefined,
    business: { environment, node: logical?.key ?? route.business?.node } }
  return logical ? selectionLocation(target, logical, graph) : target
}

export function placementLocation(route: WorkspaceLocation, placement: BusinessNode): WorkspaceLocation {
  return { ...route, project: placement.projectId ?? route.project, operation: undefined, harbor: undefined,
    business: { environment: placement.placement?.environment?.id, node: placement.key } }
}
