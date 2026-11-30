import { useEffect, useState, type FormEvent } from 'react'
import { request, type Organization } from '../api'

type Kind = 'BaseImage' | 'Feed' | 'Registry'
type Resource = { id: string; kind: Kind; name: string; address: string }
type Settings = {
  id: string; name: string; baseImageId: string | null; feedId: string | null; registryId: string | null;
  repository: string | null; shellSettings: string; revision: number
}
type Workspace = { resources: Resource[]; projects: Settings[]; suggestedBaseImage: string; starterSettings: string; developmentRegistry: string | null }
type Section = 'Projects' | Kind
const labels: Record<Section, string> = { Projects: 'Projects', BaseImage: 'Base images', Feed: 'Package feeds', Registry: 'Container registries' }
const sections: Section[] = ['Projects', 'BaseImage', 'Feed', 'Registry']

function save<T>(url: string, token: string, body: object, method = 'POST') {
  return request<T>(url, {
    method, headers: { 'X-CSRF': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

export function OrganizationWorkspace({ organization, token, onOpenProject, onProjectsChanged }: {
  organization: Organization; token: string; onOpenProject: (id: string) => void; onProjectsChanged: () => void
}) {
  const [section, setSection] = useState<Section>('Projects')
  const [workspace, setWorkspace] = useState<Workspace>()
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Settings | 'new'>()
  const url = `/api/orgs/${organization.id}/workspace`

  useEffect(() => {
    const abort = new AbortController()
    request<Workspace>(url, { signal: abort.signal }).then(setWorkspace, reason => {
      if (!abort.signal.aborted) setError(errorText(reason))
    })
    return () => abort.abort()
  }, [url])

  function projectSaved(project: Settings) {
    setWorkspace(state => state && ({ ...state, projects: [...state.projects.filter(row => row.id !== project.id), project] }))
    setEditing(undefined)
    onProjectsChanged()
  }

  return <div className="grid min-w-0 gap-5 md:grid-cols-[11rem_minmax(0,1fr)]">
    <aside className="rounded-xl border border-line bg-surface p-3">
      <h1 className="px-2 py-1 text-base">{organization.name}</h1>
      <nav aria-label="Organization resources" className="mt-2 flex flex-wrap gap-1 md:grid">
        {sections.map(item => <button type="button" key={item} aria-current={section === item ? 'page' : undefined}
          className="rounded-md px-2 py-2 text-left text-sm font-medium hover:bg-panel-hover aria-current:bg-selected aria-current:text-brand"
          onClick={() => setSection(item)}>{labels[item]}</button>)}
      </nav>
    </aside>
    {error ? <p className="notice" role="alert">{error}</p> : !workspace ? <p role="status">Loading organization…</p> :
      <section className="panel grid min-w-0 gap-4" aria-label={labels[section]}>
        <h2>{labels[section]}</h2>
        {section === 'Projects' ? <>
          <ul className="divide-y divide-line">
            {workspace.projects.map(project => <li key={project.id} className="flex flex-wrap items-center gap-2 py-3">
              <strong className="mr-auto break-all">{project.name}</strong>
              <button className="secondary" type="button" onClick={() => setEditing(project)} aria-label={`Configure ${project.name}`}>Configure</button>
              <button className="secondary" type="button" onClick={() => onOpenProject(project.id)} aria-label={`Open ${project.name}`}>Open</button>
            </li>)}
          </ul>
          {!editing && <button className="primary justify-self-start" type="button" onClick={() => setEditing('new')}>New project</button>}
          {editing && <ProjectForm key={editing === 'new' ? 'new' : `${editing.id}/${editing.revision}`} value={editing === 'new' ? undefined : editing}
            workspace={workspace} token={token} url={`${url}/projects`} onSave={projectSaved} onCancel={() => setEditing(undefined)} />}
        </> : <>
          <ul className="divide-y divide-line">
            {workspace.resources.filter(resource => resource.kind === section).map(resource => <li key={resource.id} className="grid gap-1 py-3">
              <strong>{resource.name}</strong><code className="wrap-anywhere text-sm text-muted">{resource.address}</code>
            </li>)}
          </ul>
          <ResourceForm key={section} kind={section} workspace={workspace} token={token} url={`${url}/resources`}
            onSave={resource => setWorkspace(state => state && ({ ...state, resources: [...state.resources, resource] }))} />
        </>}
      </section>}
  </div>
}

function ResourceForm({ kind, workspace, token, url, onSave }: {
  kind: Kind; workspace: Workspace; token: string; url: string; onSave: (resource: Resource) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const baseImage = kind === 'BaseImage'
  const registry = kind === 'Registry'
  const localRegistry = registry && workspace.developmentRegistry
  const addressLabel = baseImage ? 'Base image reference' : registry ? 'Registry hostname' : 'NuGet v3 service index'
  const label = { BaseImage: 'Add base image', Feed: 'Test and add feed', Registry: 'Test and add registry' }[kind]

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const field = new FormData(form)
    setBusy(true)
    setError('')
    try {
      const resource = await save<Resource>(url, token, { kind, name: field.get('name'), address: field.get('address'),
        username: field.get('username'), password: field.get('password') })
      onSave(resource)
      form.reset()
    } catch (reason) { setError(errorText(reason)) }
    finally { setBusy(false) }
  }

  return <form className="grid gap-3 border-t border-line pt-4" onSubmit={event => void submit(event)}>
    <label className="grid gap-1">Resource name<input name="name" className="field" required maxLength={100} /></label>
    <label className="grid gap-1">{addressLabel}<input name="address" className="field" required maxLength={512}
      defaultValue={baseImage ? workspace.suggestedBaseImage : localRegistry || undefined}
      placeholder={registry ? 'team.azurecr.io' : baseImage ? undefined : 'https://packages.example.com/v3/index.json'} /></label>
    {!baseImage && !localRegistry && <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1">{registry ? 'Registry token name' : 'Feed username'}<input name="username" className="field" autoComplete="off" required={registry} maxLength={200} /></label>
      <label className="grid gap-1">{registry ? 'Registry token password' : 'Feed password or token'}<input name="password" className="field"
        type="password" autoComplete="new-password" required={registry} maxLength={4096} /></label>
    </div>}
    <button className="primary justify-self-start" disabled={busy}>{busy ? 'Saving…' : label}</button>
    {error && <p className="notice" role="alert">{error}</p>}
  </form>
}

function ProjectForm({ value, workspace, token, url, onSave, onCancel }: {
  value?: Settings; workspace: Workspace; token: string; url: string; onSave: (project: Settings) => void; onCancel: () => void
}) {
  const [settings, setSettings] = useState(value?.shellSettings ?? '{}')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const resources = (kind: Kind) => workspace.resources.filter(resource => resource.kind === kind)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const project = await save<Settings>(value ? `${url}/${value.id}` : url, token, {
        name: fields.get('name'), baseImageId: fields.get('baseImageId') || null, feedId: fields.get('feedId') || null,
        registryId: fields.get('registryId') || null, repository: fields.get('repository'), shellSettings: settings, revision: value?.revision,
      }, value ? 'PUT' : 'POST')
      onSave(project)
    } catch (reason) { setError(errorText(reason)) }
    finally { setBusy(false) }
  }

  return <form className="grid gap-3 border-t border-line pt-4" onSubmit={event => void submit(event)}>
    <h3 className="font-bold">{value ? `Configure ${value.name}` : 'New project'}</h3>
    <label className="grid gap-1">Project name<input name="name" className="field" required maxLength={120} defaultValue={value?.name} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-1"><label htmlFor="workspace-base-image">Base image</label><select id="workspace-base-image" name="baseImageId" required defaultValue={value?.baseImageId ?? ''}>
        <option value="">Select a base image</option>{resources('BaseImage').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></div>
      <div className="grid gap-1"><label htmlFor="workspace-package-feed">Package feed</label><select id="workspace-package-feed" name="feedId" defaultValue={value?.feedId ?? ''}>
        <option value="">Use uploaded packages</option>{resources('Feed').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></div>
      <div className="grid gap-1"><label htmlFor="workspace-registry">Destination registry</label><select id="workspace-registry" name="registryId" required defaultValue={value?.registryId ?? ''}>
        <option value="">Select a registry</option>{resources('Registry').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></div>
      <label className="grid gap-1">Destination repository<input name="repository" className="field" required maxLength={200}
        defaultValue={value?.repository ?? undefined} placeholder="team/hello-host" /></label>
    </div>
    <label className="grid gap-1">CShells settings JSON<textarea className="field font-mono" rows={6} required maxLength={65536}
      value={settings} onChange={event => setSettings(event.currentTarget.value)} spellCheck={false} /></label>
    <button className="secondary justify-self-start" type="button" onClick={() => setSettings(JSON.stringify(JSON.parse(workspace.starterSettings), null, 2))}>Use hello-host sample settings</button>
    <div className="flex flex-wrap gap-2">
      <button className="primary" disabled={busy}>{value ? 'Save project settings' : 'Create project'}</button>
      <button className="secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
    {error && <p className="notice" role="alert">{error}</p>}
  </form>
}
