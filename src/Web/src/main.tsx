import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BuildProject } from './builds/BuildProject'
import { HttpError, request, type Session, type Project, type Organization } from './api'
import { AcceptInvitation, clearInvitation, OrganizationSetup, readInvitation } from './onboarding/Onboarding'
import { AppearanceControl } from './AppearanceControl'
import './styles.css'

function App() {
  const [session, setSession] = useState<Session | null | undefined>()
  const [projects, setProjects] = useState<Project[]>([])
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [invite, setInvite] = useState(readInvitation)
  const [membershipRevision, setMembershipRevision] = useState(0)
  const [selection, setSelection] = useState(new URLSearchParams(location.search).get('project'))
  const [error, setError] = useState('')

  useEffect(() => {
    const onHashChange = () => setInvite(readInvitation())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    request<Session>('/api/session', { signal }).then(async identity => {
      const [visible, memberOrganizations] = await Promise.all([
        request<Project[]>('/api/projects', { signal }), request<Organization[]>('/api/organizations', { signal }),
      ])
      setProjects(visible)
      setOrganizations(memberOrganizations)
      setSession(identity)
    }).catch(reason => {
      if (signal.aborted) return
      if (reason instanceof HttpError && reason.status === 401) setSession(null)
      else setError(reason instanceof Error ? reason.message : 'Could not load the project.')
    })
    return () => controller.abort()
  }, [membershipRevision])

  const project = projects.find(value => value.id === selection) ?? projects[0]

  return <main className="mx-auto max-w-4xl px-5 py-9 sm:px-8">
    <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
      <strong className="text-2xl font-extrabold tracking-tight text-brand-title">Nuplane</strong>
      <div className="flex flex-wrap items-center gap-3">
        <AppearanceControl />
        {session && <form method="post" action="/auth/logout" className="flex items-center gap-3">
          <span className="text-sm text-muted">{session.name}</span>
          <input type="hidden" name="__RequestVerificationToken" value={session.csrfToken} />
          <button className="secondary">Sign out</button>
        </form>}
      </div>
    </header>
    {error ? <p role="alert" className="notice">{error}</p> : session === undefined ? <p>Loading…</p>
      : session === null ? <section className="panel">
        <h1>{invite ? 'Organization invitation' : 'Developer portal'}</h1>
        <p className="my-3 text-muted">{invite ? 'Sign in with the email address that received the invitation.' : 'Sign in with an invited account to open your organization’s projects.'}</p>
        <a href="/auth/login" className="primary inline-block">Sign in</a>
      </section> : invite ? <AcceptInvitation key={invite} token={invite} csrfToken={session.csrfToken} onClose={accepted => {
        clearInvitation()
        setInvite(null)
        if (accepted) setMembershipRevision(value => value + 1)
      }} /> : <div className="grid grid-cols-1 gap-5">
        <OrganizationSetup session={session} organizations={organizations} />
        {project ? <>
          {projects.length > 1 && <label className="mb-4 grid max-w-sm gap-1">Image project
            <select value={project.id} onChange={event => {
              setSelection(event.target.value)
              history.replaceState(null, '', location.pathname)
            }}>
              {projects.map(option => <option key={option.id} value={option.id}>{option.organization} / {option.name}</option>)}
            </select>
          </label>}
          <BuildProject key={project.id} project={project} token={session.csrfToken} />
        </> : !session.canProvisionOrganizations && <p>Your account has no organization memberships.</p>}
      </div>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
