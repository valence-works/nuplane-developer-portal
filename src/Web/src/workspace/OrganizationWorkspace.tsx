import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { request, type Organization, type Project } from '../api'
import type { EntityArtKey } from '../design/art/art'
import { EmptyState, EntityIcon } from '../design/Primitives'
import { WorkspaceLink } from './WorkspaceShell'
import { ProjectList } from './ProjectList'
import { RegistryProvisioning } from './RegistryProvisioning'
import type { WorkspaceLocation } from './navigation'

type Kind = 'BaseImage' | 'Feed' | 'Registry'
type Resource = { id: string; kind: Kind; name: string; address: string; managed?: boolean }
type Settings = {
  id: string; name: string; baseImageId: string | null; feedId: string | null; registryId: string | null;
  repository: string | null; shellSettings: string; revision: number
}
type Workspace = { resources: Resource[]; projects: Settings[]; suggestedBaseImage: string; starterSettings: string; developmentRegistry: string | null }
type Section = 'Projects' | Kind
const labels: Record<Section, string> = { Projects: 'Projects', BaseImage: 'Base images', Feed: 'Package feeds', Registry: 'Container registries' }
const resourceIcons: Record<Kind, EntityArtKey> = { BaseImage: 'baseImage', Feed: 'feed', Registry: 'registry' }

function save<T>(url: string, token: string, body: object, method = 'POST') {
  return request<T>(url, {
    method, headers: { 'X-CSRF': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

export function OrganizationWorkspace({ organization, section, token, projects, navigate, onProjectsChanged }: {
  organization: Organization; section: Section; token: string; projects: Project[]
  navigate: (next: WorkspaceLocation) => void; onProjectsChanged: () => void
}) {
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

  const refreshWorkspace = useCallback(() => {
    void request<Workspace>(url).then(setWorkspace, reason => setError(errorText(reason)))
  }, [url])

  function projectSaved(project: Settings) {
    setWorkspace(state => state && ({ ...state, projects: [...state.projects.filter(row => row.id !== project.id), project] }))
    setEditing(undefined)
    onProjectsChanged()
  }

  return <div className="grid min-w-0 gap-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1>{labels[section]}</h1>
      {workspace && section === 'Projects' && !editing && <div className="flex flex-wrap gap-2"><WorkspaceLink route={{view:'system-configuration', organization:organization.id}} navigate={navigate} className="secondary">Configure environments and services</WorkspaceLink><button className="primary" type="button" onClick={() => setEditing('new')}>New project</button></div>}
    </header>
    {error ? <p className="notice" role="alert">{error}</p> : !workspace ? <p role="status">Loading organization…</p> :
      section === 'Projects' ? <>
          <ProjectList organization={organization.id} navigate={navigate} onConfigure={setEditing}
            projects={[...workspace.projects].sort((left, right) => left.name.localeCompare(right.name)).map(project => ({
              ...project, latestBuild: projects.find(item => item.id === project.id)?.latestBuild ?? null,
            }))} />
          {editing && <ProjectForm key={editing === 'new' ? 'new' : `${editing.id}/${editing.revision}`} value={editing === 'new' ? undefined : editing}
            workspace={workspace} token={token} url={`${url}/projects`} onSave={projectSaved} onCancel={() => setEditing(undefined)} />}
        </> : <div className="workspace-columns">
          <ResourceList resources={workspace.resources} kind={section} />
          <div className="grid min-w-0 gap-4">
            <ResourceForm key={section} kind={section} workspace={workspace} token={token} url={`${url}/resources`}
              onSave={resource => setWorkspace(state => state && ({ ...state, resources: [...state.resources, resource] }))} />
            {section === 'Registry' && <RegistryProvisioning key={organization.id} workspaceUrl={url} token={token} onRegistryCreated={refreshWorkspace} />}
          </div>
        </div>}
  </div>
}

export function MemberResources({ organization, kind, label }: { organization: Organization; kind: Kind; label: string }) {
  const [resources, setResources] = useState<Resource[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    request<Resource[]>(`/api/orgs/${organization.id}/workspace/resources`, { signal: abort.signal }).then(setResources, reason => {
      if (!abort.signal.aborted) setError(errorText(reason))
    })
    return () => abort.abort()
  }, [organization.id])

  return <div className="grid gap-5">
    <h1>{label}</h1>
    {error ? <p className="notice" role="alert">{error}</p> : resources ? <ResourceList resources={resources} kind={kind} assigned />
      : <p role="status">Loading resources…</p>}
  </div>
}

function ResourceList({ resources, kind, assigned }: { resources: Resource[]; kind: Kind; assigned?: boolean }) {
  const visible = resources.filter(resource => resource.kind === kind).sort((left, right) => left.name.localeCompare(right.name))
  return <section className="min-w-0" aria-label={labels[kind]}>
    {visible.length ? <ul className="entity-list">
      {visible.map(resource => <li key={resource.id} className="entity-list-row">
        <span className="entity-list-art"><EntityIcon kind={resourceIcons[kind]} size={44} /></span>
        <div><strong>{resource.name}</strong><code className="text-sm text-muted">{resource.address}</code></div>
      </li>)}
    </ul> : <EmptyState icon={resourceIcons[kind]} title={`No ${labels[kind].toLowerCase()}`}>
      {assigned ? 'Your projects have no resources of this type assigned.' : 'No resources of this type registered yet.'}
    </EmptyState>}
  </section>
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

  return <form className="panel grid min-w-0 gap-3" onSubmit={event => void submit(event)}>
    <h2>{{ BaseImage: 'Register a base image', Feed: 'Connect a package feed', Registry: 'Connect a container registry' }[kind]}</h2>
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
  const canKeepDefaults = !!value && !value.baseImageId && !value.registryId
  const [registryId, setRegistryId] = useState(value?.registryId ?? '')
  const managed = resources('Registry').some(resource => resource.id === registryId && resource.managed)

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

  return <form className="panel grid min-w-0 gap-3" onSubmit={event => void submit(event)}>
    <h2>{value ? `Configure ${value.name}` : 'New project'}</h2>
    <label className="grid gap-1">Project name<input name="name" className="field" required maxLength={120} defaultValue={value?.name} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-1"><label htmlFor="workspace-base-image">Base image</label><select id="workspace-base-image" name="baseImageId" required={!canKeepDefaults} defaultValue={value?.baseImageId ?? ''}>
        <option value="">{canKeepDefaults ? 'Keep current base image' : 'Select a base image'}</option>{resources('BaseImage').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></div>
      <div className="grid gap-1"><label htmlFor="workspace-package-feed">Package feed</label><select id="workspace-package-feed" name="feedId" defaultValue={value?.feedId ?? ''}>
        <option value="">{canKeepDefaults ? 'Use portal default feed' : 'Use uploaded packages'}</option>{resources('Feed').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></div>
      <div className="grid gap-1"><label htmlFor="workspace-registry">Destination registry</label><select id="workspace-registry" name="registryId" required={!canKeepDefaults} value={registryId} onChange={event => setRegistryId(event.target.value)}>
        <option value="">{canKeepDefaults ? 'Keep current registry' : 'Select a registry'}</option>{resources('Registry').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></div>
      <label className="grid gap-1">Destination repository<input name="repository" className="field" required={!canKeepDefaults} maxLength={200}
        defaultValue={value?.repository ?? undefined} placeholder={managed ? 'nuplane/hello-host' : 'team/hello-host'} />
        {managed && <span className="text-sm text-muted">Use a repository under <code>nuplane/</code>.</span>}</label>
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
