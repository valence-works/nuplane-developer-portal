export type Identity = { id: string; name: string; revision: number; updatedUtc: string }
export type RecordedDeployment = { id: string; revision: string; image: string; digest: string; publicationId: string; completedUtc: string }
export type Placement = { id: string; serviceId: string; environmentId: string; projectId: string | null; localLaunchId?: string; monitoringExecutionId?: string; revision: number; updatedUtc: string; deployment: RecordedDeployment | null }

export const kinds = { service: 'Logical service', environment: 'Environment', placement: 'Service placement',
  project: 'Image project', feed: 'Package feed', registry: 'Container registry' } as const
export type NodeKind = keyof typeof kinds
const refKinds = { Service: 'service', Environment: 'environment', Placement: 'placement', Project: 'project', Feed: 'feed', Registry: 'registry' } as const
const labels = { HasPlacement: 'Has placement', AssignedToEnvironment: 'Assigned to environment', Observes: 'Observes', UsesImageProject: 'Uses image project',
  UsesPackageFeed: 'Uses package feed', PublishesToRegistry: 'Publishes to registry' } as const
type NodeRef = { kind: keyof typeof refKinds; id: string }
type Relationship = { kind: keyof typeof labels; source: NodeRef; target: NodeRef }
export type SystemInventory = {
  organizationId: string; canManage: boolean; environments: Identity[]; services: Identity[]; placements: Placement[]
  projects: { id: string; name: string; feedId: string | null; registryId: string | null }[]
  resources: { id: string; name: string; kind: 'Feed' | 'Registry' }[]
  relationships: Relationship[]
}

type DisplayPlacement = { localLaunchId?: string; monitoringExecutionId?: string; service?: BusinessNode; environment?: BusinessNode; project?: BusinessNode; deployment: RecordedDeployment | null }
export type BusinessNode = { key: string; kind: NodeKind; id: string; name: string; revision?: number; updatedUtc?: string; projectId?: string; placement?: DisplayPlacement }
export type Binding = { source: string; target: string; label: string }
export const nodeKey = (kind: NodeKind, id: string) => kind + ':' + id
const keyOf = (ref: NodeRef) => nodeKey(refKinds[ref.kind], ref.id)

export function businessGraph(data: SystemInventory, environment?: string) {
  const all = new Map<string, BusinessNode>()
  function add(kind: NodeKind, id: string, name: string, fields: Partial<BusinessNode> = {}) {
    const key = nodeKey(kind, id)
    all.set(key, { key, kind, id, name, ...fields })
  }
  for (const env of data.environments) add('environment', env.id, env.name, { revision: env.revision, updatedUtc: env.updatedUtc })
  for (const service of data.services) add('service', service.id, service.name, { revision: service.revision, updatedUtc: service.updatedUtc })
  for (const project of data.projects) add('project', project.id, project.name, { projectId: project.id })
  for (const resource of data.resources) add(refKinds[resource.kind], resource.id, resource.name)
  for (const p of data.placements)
    add('placement', p.id, 'Service placement', { revision: p.revision, updatedUtc: p.updatedUtc, placement: { deployment: p.deployment, localLaunchId: p.localLaunchId, monitoringExecutionId: p.monitoringExecutionId } })

  const bindings: Binding[] = []
  const servicePlacements = new Map<string, BusinessNode[]>()
  for (const edge of data.relationships) {
    const source = all.get(keyOf(edge.source)), target = all.get(keyOf(edge.target))
    if (!source || !target || !Object.hasOwn(labels, edge.kind)) continue
    bindings.push({ source: source.key, target: target.key, label: labels[edge.kind] })
    if (edge.kind === 'HasPlacement' && target.placement) {
      target.placement.service = source
      const group = servicePlacements.get(source.key) ?? []
      group.push(target)
      servicePlacements.set(source.key, group)
    } else if (edge.kind === 'AssignedToEnvironment' && source.placement) {
      source.placement.environment = target
    } else if (edge.kind === 'UsesImageProject' && source.placement) {
      source.placement.project = target
      source.projectId = target.id
    }
  }

  const included = new Set<string>()
  if (environment) included.add(nodeKey('environment', environment))
  for (const node of all.values()) {
    const placed = node.placement
    if (!placed) continue
    node.name = [placed.service?.name, placed.environment?.name].filter(Boolean).join(' · ') || node.name
    if (environment && placed.environment?.id === environment) {
      included.add(node.key)
      if (placed.service) included.add(placed.service.key)
      if (placed.project) included.add(placed.project.key)
    }
  }
  if (!environment) return { nodes: all, bindings, servicePlacements }
  for (const edge of bindings) {
    if (all.get(edge.source)?.kind === 'project' && included.has(edge.source)) included.add(edge.target)
  }
  return { nodes: new Map([...all].filter(([key]) => included.has(key))),
    bindings: bindings.filter(edge => included.has(edge.source) && included.has(edge.target)), servicePlacements }
}
