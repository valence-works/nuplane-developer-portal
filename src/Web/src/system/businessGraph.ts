export type Identity = { id: string; name: string; revision: number; updatedUtc: string }
export type RecordedDeployment = { id: string; revision: string; image: string; digest: string; publicationId: string; completedUtc: string }
export type Placement = { id: string; serviceId: string; environmentId: string; projectId: string; revision: number; updatedUtc: string; deployment: RecordedDeployment | null }
export type SystemInventory = {
  organizationId: string; canManage: boolean; environments: Identity[]; services: Identity[]; placements: Placement[]
  projects: { id: string; name: string; feedId: string | null; registryId: string | null }[]
  resources: { id: string; name: string; kind: 'Feed' | 'Registry' }[]
}

export const kinds = { service: 'Logical service', environment: 'Environment', placement: 'Service placement',
  project: 'Image project', feed: 'Package feed', registry: 'Container registry' } as const
export type NodeKind = keyof typeof kinds
export type BusinessNode = { key: string; kind: NodeKind; id: string; name: string; revision?: number; updatedUtc?: string; projectId?: string; placement?: Placement }
export type Binding = { source: string; target: string; label: string }
export const nodeKey = (kind: NodeKind, id: string) => kind + ':' + id

// A missing reference contributes no edge. Each connection is backed by a saved ID on the source record.
export function businessGraph(data: SystemInventory, environment?: string) {
  const nodes = new Map<string, BusinessNode>(), bindings: Binding[] = []
  function add(kind: NodeKind, id: string, name: string, fields: Partial<BusinessNode> = {}) {
    const key = nodeKey(kind, id)
    nodes.set(key, { key, kind, id, name, ...fields })
  }
  function bind(source: string, target: string, label: string) {
    if (nodes.has(source) && nodes.has(target)) bindings.push({ source, target, label })
  }
  const placements = data.placements.filter(p => !environment || p.environmentId === environment)
  const serviceIds = new Set(placements.map(p => p.serviceId)), projectIds = new Set(placements.map(p => p.projectId))
  for (const env of data.environments) if (!environment || env.id === environment)
    add('environment', env.id, env.name, { revision: env.revision, updatedUtc: env.updatedUtc })
  for (const service of data.services) if (!environment || serviceIds.has(service.id))
    add('service', service.id, service.name, { revision: service.revision, updatedUtc: service.updatedUtc })
  const projects = data.projects.filter(p => !environment || projectIds.has(p.id))
  const resourceIds = new Set(projects.flatMap(p => [p.feedId, p.registryId]))
  for (const resource of data.resources) if (!environment || resourceIds.has(resource.id))
    add(resource.kind === 'Feed' ? 'feed' : 'registry', resource.id, resource.name)
  for (const p of projects) {
    add('project', p.id, p.name, { projectId: p.id })
    if (p.feedId) bind(nodeKey('project', p.id), nodeKey('feed', p.feedId), 'Uses package feed')
    if (p.registryId) bind(nodeKey('project', p.id), nodeKey('registry', p.registryId), 'Publishes to registry')
  }
  for (const p of placements) {
    const service = nodes.get(nodeKey('service', p.serviceId)), env = nodes.get(nodeKey('environment', p.environmentId))
    add('placement', p.id, [service?.name, env?.name].filter(Boolean).join(' · ') || 'Service placement',
      { projectId: p.projectId, revision: p.revision, updatedUtc: p.updatedUtc, placement: p })
    const key = nodeKey('placement', p.id)
    bind(nodeKey('service', p.serviceId), key, 'Has placement')
    bind(key, nodeKey('environment', p.environmentId), 'Assigned to environment')
    bind(key, nodeKey('project', p.projectId), 'Uses image project')
  }
  return { nodes, bindings }
}
