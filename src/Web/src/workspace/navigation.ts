import type { OperationKind } from '../api'

export const sections = [
  { view: 'projects', label: 'Projects' },
  { view: 'base-images', label: 'Base images' },
  { view: 'packages', label: 'Packages' },
  { view: 'feeds', label: 'Package feeds' },
  { view: 'registries', label: 'Container registries' },
  { view: 'deployments', label: 'Deployments' },
] as const

export const projectViews = [
  { view: 'project', label: 'Build plan', kind: 'Plan' },
  { view: 'builds', label: 'Builds', kind: 'Build' },
  { view: 'candidates', label: 'Candidates', kind: 'Publish' },
] as const

export type ProjectView = typeof projectViews[number]['view']
export const resourceSections = { 'base-images': 'BaseImage', feeds: 'Feed', registries: 'Registry' } as const
export type ResourceView = keyof typeof resourceSections
export type WorkspaceView = typeof sections[number]['view'] | ProjectView | 'releases' | 'workshop' | 'harbor-review' | 'world' | 'marketplace' | 'access'
export type WorkspaceLocation = { view: WorkspaceView; organization?: string; project?: string; operation?: string; environment?: string }

export function isProjectView(view: WorkspaceView): view is ProjectView {
  return projectViews.some(item => item.view === view)
}

export function viewForOperation(kind: OperationKind): ProjectView {
  return projectViews.find(item => item.kind === kind)!.view
}

export function readWorkspaceLocation(): WorkspaceLocation {
  const query = new URLSearchParams(location.search)
  const view = query.get('view')
  const defaultView = !view && !query.has('project') && !query.has('operation') ? 'world' : 'project'
  return {
    view: view === 'world' || view === 'marketplace' || view === 'access' || view === 'harbor-review' || view === 'workshop' || view === 'releases' ? view
      : projectViews.find(item => item.view === view)?.view ?? sections.find(section => section.view === view)?.view ?? defaultView,
    organization: query.get('organization') ?? undefined,
    project: query.get('project') ?? undefined,
    environment: query.get('environment') ?? undefined,
    operation: query.get('operation')?.toLowerCase(),
  }
}

export function workspaceHref(route: WorkspaceLocation) {
  const query = new URLSearchParams()
  if (route.view !== 'project') query.set('view', route.view)
  if (route.organization) query.set('organization', route.organization)
  if (route.project) query.set('project', route.project)
  if (route.environment) query.set('environment', route.environment)
  if (route.operation) query.set('operation', route.operation)
  const search = query.toString()
  return location.pathname + (search ? `?${search}` : '')
}
