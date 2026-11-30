import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BuildProject } from './builds/BuildProject'
import { ProjectReleases } from './builds/ProjectReleases'
import { HttpError, request, type Session, type Project, type Organization } from './api'
import { AcceptInvitation, clearInvitation, OrganizationSetup, readInvitation } from './onboarding/Onboarding'
import { MemberResources, OrganizationWorkspace } from './workspace/OrganizationWorkspace'
import { EntryShell, WorkspaceLink, WorkspaceShell } from './workspace/WorkspaceShell'
import { readWorkspaceLocation, resourceSections, sections, workspaceHref, type WorkspaceLocation, type ResourceView } from './workspace/navigation'
import './styles.css'

function App() {
  const [session, setSession] = useState<Session | null | undefined>()
  const [projects, setProjects] = useState<Project[]>([])
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [invite, setInvite] = useState(readInvitation)
  const [membershipRevision, setMembershipRevision] = useState(0)
  const [locationState, setLocationState] = useState(readWorkspaceLocation)
  const [error, setError] = useState('')

  useEffect(() => {
    const onHashChange = () => setInvite(readInvitation())
    const onPopState = () => setLocationState(readWorkspaceLocation())
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('popstate', onPopState)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    request<Session>('/api/session', { signal }).then(async identity => {
      const [visible, memberOrganizations] = await Promise.all([
        request<Project[]>('/api/projects', { signal }), request<Organization[]>('/api/organizations', { signal }),
      ])
      if (signal.aborted) return
      setProjects(visible)
      setOrganizations(memberOrganizations)
      setSession(identity)
    }).catch(reason => {
      if (signal.aborted) return
      if (reason instanceof HttpError && reason.status === 401) setSession(null)
      else setError(reason instanceof Error ? reason.message : 'Could not load the workspace.')
    })
    return () => controller.abort()
  }, [membershipRevision])

  function navigate(next: WorkspaceLocation) {
    const href = workspaceHref(next)
    if (href !== location.pathname + location.search) {
      history.pushState(null, '', href)
      window.scrollTo(0, 0)
    }
    setLocationState(next)
  }

  if (error || !session || invite) return <EntryShell session={session}>
    {error ? <p role="alert" className="notice">{error}</p> : session === undefined ? <p role="status">Loading…</p>
      : session === null ? <section className="panel">
        <h1>{invite ? 'Organization invitation' : 'Developer portal'}</h1>
        <p className="my-3 text-muted">{invite ? 'Sign in with the email address that received the invitation.' : 'Sign in with an invited account to open your organization’s projects.'}</p>
        <a href={location.search ? `/auth/login?${new URLSearchParams({ returnQuery: location.search })}` : '/auth/login'}
          className="primary inline-block">Sign in</a>
      </section> : invite && <AcceptInvitation key={invite} token={invite} csrfToken={session.csrfToken} onClose={accepted => {
        clearInvitation()
        setInvite(null)
        if (accepted) setMembershipRevision(value => value + 1)
      }} />}
  </EntryShell>

  const requestedProject = projects.find(item => item.id === locationState.project)
  const organization = organizations.find(item => item.id === (locationState.organization ?? requestedProject?.organizationId)) ?? organizations[0]
  const organizationProjects = projects.filter(item => item.organizationId === organization?.id)
    .sort((left, right) => left.name.localeCompare(right.name))
  const project = requestedProject && requestedProject.organizationId === organization?.id ? requestedProject
    : !locationState.project || (locationState.view !== 'project' && locationState.view !== 'releases') ? organizationProjects[0] : undefined
  const owner = organization?.role === 'Owner'
  const canManageAccess = session.canProvisionOrganizations || owner
  const view = !organization && canManageAccess ? 'access'
    : (locationState.view === 'access' && !canManageAccess) ||
      ((locationState.view === 'project' || locationState.view === 'releases') && !project) ? 'projects' : locationState.view
  const route: WorkspaceLocation = {
    view, organization: organization?.id, project: project?.id,
    operation: project && project.id === requestedProject?.id ? locationState.operation : undefined,
  }

  function openProject(id: string) {
    navigate({ view: 'project', organization: organization?.id, project: id,
      operation: id === route.project ? route.operation : undefined })
  }

  const resourceView = view in resourceSections ? view as ResourceView : undefined
  const resourceLabel = resourceView && sections.find(item => item.view === resourceView)!.label
  return <WorkspaceShell session={session} organization={organization} organizations={organizations} projects={organizationProjects}
    project={project} route={route} navigate={navigate}>
    {view === 'access' ? <div className="grid max-w-3xl gap-5">
      <h1>Organization access</h1>
      <OrganizationSetup key={organization?.id} session={session} organization={organization}
        onMembershipChanged={() => setMembershipRevision(value => value + 1)} />
    </div> : !organization ? <p>Your account has no organization memberships.</p>
    : project && view === 'releases' ? <ProjectReleases key={project.id} project={project} token={session.csrfToken}
      owner={owner} selectedId={route.operation} onSelect={operation => navigate({ ...route, view: 'releases', operation })}
      back={<WorkspaceLink route={{ ...route, view: 'project', operation: undefined }} navigate={navigate} className="secondary">Back to builds</WorkspaceLink>} />
    : project && (view === 'project' || view === 'packages') ? <BuildProject key={project.id} project={project} token={session.csrfToken}
      canBuild={organization.canBuild} canPublish={organization.canPublish}
      view={view} operationId={route.operation ?? null} onSelect={operation => navigate({ ...route, view: 'project', operation })}
      packageAction={<WorkspaceLink route={{ ...route, view: 'packages' }} navigate={navigate} className="primary">Build a new version</WorkspaceLink>}
      releaseAction={operation => <WorkspaceLink route={{ ...route, view: 'releases', operation }} navigate={navigate}
        className="secondary inline-block">{operation ? 'Compare with stable' : 'Releases'}</WorkspaceLink>}
      projectPicker={<ProjectPicker projects={organizationProjects} project={project}
        choose={id => navigate({ ...route, project: id, operation: undefined })} />} />
    : owner && (view === 'projects' || resourceView) ? <OrganizationWorkspace key={organization.id} organization={organization}
      section={resourceView ? resourceSections[resourceView] : 'Projects'} token={session.csrfToken}
      onOpenProject={openProject} onProjectsChanged={() => setMembershipRevision(value => value + 1)} />
    : resourceView && resourceLabel ? <MemberResources key={organization.id} organization={organization}
      kind={resourceSections[resourceView]} label={resourceLabel} />
    : view === 'packages' ? <><h1>Packages</h1><p className="mt-4 text-muted">Create an image project to upload or import packages.</p></>
    : <div className="grid gap-5">
      <h1>Projects</h1>
      {locationState.view === 'project' && locationState.project && <p className="notice" role="status">This project is unavailable.</p>}
      {organizationProjects.length ? <ul className="panel divide-y divide-line">
        {organizationProjects.map(item => <li key={item.id} className="flex items-center justify-between gap-3 py-3">
          <strong className="wrap-anywhere">{item.name}</strong>
          <WorkspaceLink route={{ view: 'project', organization: organization.id, project: item.id,
            operation: item.id === route.project ? route.operation : undefined }}
            navigate={navigate} className="secondary">Open <span className="sr-only">{item.name}</span></WorkspaceLink>
        </li>)}
      </ul> : <p className="text-muted">This organization has no image projects yet.</p>}
    </div>}
  </WorkspaceShell>
}

function ProjectPicker({ projects, project, choose }: { projects: Project[]; project: Project; choose: (id: string) => void }) {
  if (projects.length < 2) return null
  return <label className="grid max-w-sm gap-1">Image project<select value={project.id} onChange={event => choose(event.target.value)}>
    {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select></label>
}

createRoot(document.getElementById('root')!).render(<App />)
