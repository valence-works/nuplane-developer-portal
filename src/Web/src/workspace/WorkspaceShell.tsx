import type { MouseEvent, ReactNode } from 'react'
import { AppearanceControl } from '../AppearanceControl'
import type { Organization, Project, Session } from '../api'
import { isProjectView, projectViews, sections, workspaceHref, type WorkspaceLocation, type WorkspaceView } from './navigation'

export function AccountControls({ session }: { session?: Session | null }) {
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-x-4">
    <AppearanceControl />
    {session && <form method="post" action="/auth/logout" className="flex flex-wrap items-center gap-2 sm:gap-3">
      <span className="text-sm text-muted">{session.name}</span>
      <input type="hidden" name="__RequestVerificationToken" value={session.csrfToken} />
      <button className="secondary">Sign out</button>
    </form>}
  </div>
}

function Brand() {
  return <span className="workspace-brand"><span className="workspace-mark" aria-hidden="true"><i /><i /><i /></span>Packboat</span>
}

export function WorkspaceLink({ route, navigate, children, current, className }: {
  route: WorkspaceLocation; navigate: (next: WorkspaceLocation) => void; children: ReactNode;
  current?: boolean; className?: string
}) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(route)
  }
  return <a href={workspaceHref(route)} onClick={follow} className={className} aria-current={current ? 'page' : undefined}>{children}</a>
}

const icons = {
  projects: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  'base-images': 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
  packages: 'm12 3 8 4.5v9L12 21l-8-4.5v-9zm-8 4.5 8 4.5 8-4.5M12 12v9m-4-15.75 8 4.5',
  feeds: 'M4 5a15 15 0 0 1 15 15M4 11a9 9 0 0 1 9 9M6 20a1 1 0 1 0-2 0 1 1 0 1 0 2 0',
  registries: 'M4 4h16v6H4zm0 10h16v6H4zm3-7h.01M7 17h.01m4-10h6m-6 10h6',
  access: 'M12 21s7-3 7-9V6l-7-3-7 3v6c0 6 7 9 7 9zm-3-9 2 2 4-4',
  project: 'M5 4h14v16H5zm4 5h6m-6 4h6m-6 4h4',
  builds: 'm4 10 3 3 4-6m2 2h7m-7 7h7M4 17h4',
  candidates: 'm12 3 8 4.5v9L12 21l-8-4.5v-9zm-8 4.5 8 4.5 8-4.5M12 12v9',
  workshop: 'M3 19V9l6 3V8l6 3V4h4l2 15H3zm4-4h2m4 0h2',
  releases: 'M4 4h7l9 9-7 7-9-9zm4 4h.01',
}
const projectNavigation = [...projectViews, { view: 'workshop', label: 'Release Workshop' }, { view: 'releases', label: 'Releases' }] as const

export function NavIcon({ view }: { view: keyof typeof icons }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round"><path d={icons[view]} /></svg>
}

export function WorkspaceShell({ session, organization, organizations, projects, project, route, navigate, children }: {
  session: Session; organization?: Organization; organizations: Organization[]; projects: Project[]; project?: Project;
  route: WorkspaceLocation; navigate: (next: WorkspaceLocation) => void; children: ReactNode
}) {
  const projectContext = isProjectView(route.view) || route.view === 'harbor-review' || route.view === 'workshop' || route.view === 'releases'
  const activeSection = projectContext ? 'projects' : route.view
  const label = route.view === 'harbor-review' ? 'Artisan Harbor review' : projectNavigation.find(item => item.view === route.view)?.label
    ?? sections.find(item => item.view === activeSection)?.label ?? 'Organization access'
  const canManageAccess = session.canProvisionOrganizations || organization?.role === 'Owner'
  function sectionRoute(view: WorkspaceView): WorkspaceLocation {
    return { ...route, view }
  }

  return <div className="workspace-shell">
    <aside className="workspace-sidebar">
      <Brand />
      {organizations.length > 1 ? <label className="workspace-org grid gap-1">Workspace organization
        <select value={organization?.id ?? ''} onChange={event => navigate({ view: 'projects', organization: event.target.value })}>
          {organizations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label> : organization && <p className="workspace-org wrap-anywhere">{organization.name}</p>}
      <nav className="workspace-navigation" aria-label="Workspace">
        {organization && sections.map(item => <WorkspaceLink key={item.view} className="workspace-nav-link" route={sectionRoute(item.view)}
          navigate={navigate} current={activeSection === item.view}><NavIcon view={item.view} />{item.label}</WorkspaceLink>)}
        {canManageAccess && <WorkspaceLink className="workspace-nav-link" route={sectionRoute('access')} navigate={navigate}
          current={activeSection === 'access'}><NavIcon view="access" />Organization access</WorkspaceLink>}
      </nav>
      {projectContext && project ? <nav className="workspace-projects project-navigation" aria-label="Project workspace">
        <p className="project-navigation-name"><NavIcon view="packages" />{project.name}</p>
        {projectNavigation.map(item =>
          <WorkspaceLink key={item.view} className="workspace-project-link" navigate={navigate} current={item.view === route.view}
            route={{ view: item.view, organization: route.organization, project: project.id,
              operation: item.view === route.view ? route.operation : undefined }}>
            <NavIcon view={item.view} />{item.label}
          </WorkspaceLink>)}
      </nav> : projects.length > 0 && route.view !== 'projects' && <nav aria-label="Project shortcuts" className="workspace-projects">
        {projects.map(item => <WorkspaceLink key={item.id} className="workspace-project-link" navigate={navigate}
          route={{ view: 'project', organization: item.organizationId, project: item.id }}>{item.name}</WorkspaceLink>)}
      </nav>}
    </aside>
    <div className="workspace-body">
      <header className="workspace-topbar">
        <div className="workspace-breadcrumb" aria-label="Current location">
          {organization && <><span>{organization.name}</span><span aria-hidden="true">/</span></>}
          {projectContext && project && <>
            <WorkspaceLink route={sectionRoute('projects')} navigate={navigate} className="hover:text-brand">Projects</WorkspaceLink>
            <span aria-hidden="true">/</span><span>{project.name}</span><span aria-hidden="true">/</span>
          </>}
          <strong>{label}</strong>
        </div>
        <AccountControls session={session} />
      </header>
      <main className="workspace-main" id="workspace-main">{children}</main>
    </div>
  </div>
}

export function EntryShell({ session, children }: { session?: Session | null; children: ReactNode }) {
  return <main className="mx-auto max-w-3xl px-5 py-9 sm:px-8">
    <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
      <Brand />
      <AccountControls session={session} />
    </header>
    {children}
  </main>
}
