export const sections = [
  { view: 'projects', label: 'Projects' },
  { view: 'base-images', label: 'Base images' },
  { view: 'packages', label: 'Packages' },
  { view: 'feeds', label: 'Package feeds' },
  { view: 'registries', label: 'Container registries' },
] as const

export const resourceSections = { 'base-images': 'BaseImage', feeds: 'Feed', registries: 'Registry' } as const
export type ResourceView = keyof typeof resourceSections
export type WorkspaceView = typeof sections[number]['view'] | 'project' | 'releases' | 'access'
export type WorkspaceLocation = { view: WorkspaceView; organization?: string; project?: string; operation?: string }

export function readWorkspaceLocation(): WorkspaceLocation {
  const query = new URLSearchParams(location.search)
  const view = query.get('view')
  return {
    view: view === 'access' || view === 'releases' ? view : sections.find(section => section.view === view)?.view ?? 'project',
    organization: query.get('organization') ?? undefined,
    project: query.get('project') ?? undefined,
    operation: query.get('operation')?.toLowerCase(),
  }
}

export function workspaceHref(route: WorkspaceLocation) {
  const query = new URLSearchParams()
  if (route.view !== 'project') query.set('view', route.view)
  if (route.organization) query.set('organization', route.organization)
  if (route.project) query.set('project', route.project)
  if (route.operation) query.set('operation', route.operation)
  const search = query.toString()
  return location.pathname + (search ? `?${search}` : '')
}
