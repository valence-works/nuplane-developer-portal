import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Organization, Project } from '../api'
import { EntityIcon, Inspector } from '../design/Primitives'
import type { WorkspaceLocation } from './navigation'
import './world.css'

type Island = { id: string; name: string; project: string }
function readIslands(key: string): Island[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(data) ? data.filter((entry): entry is Island => entry &&
      typeof entry.id === 'string' && typeof entry.name === 'string' && typeof entry.project === 'string') : []
  } catch { return [] }
}

export function World({ organization, projects, subject, route, navigate }: {
  organization: Organization; projects: Project[]; subject: string | null; route: WorkspaceLocation
  navigate: (next: WorkspaceLocation) => void
}) {
  const key = 'packboat.world-preview.' + JSON.stringify([subject, organization.id])
  const [saved, setSaved] = useState(() => readIslands(key))
  const islands = saved.filter(item => projects.some(project => project.id === item.project))
  const active = islands.find(item => item.id === route.environment) ?? islands[0]
  const [drafting, setDrafting] = useState(false)
  const [name, setName] = useState('')
  const [projectId, setProjectId] = useState(route.project ?? projects[0]?.id ?? '')
  const [zoom, setZoom] = useState(100)
  const [storageAvailable, setStorageAvailable] = useState(true)
  const nameInput = useRef<HTMLInputElement>(null)
  useEffect(() => { if (drafting) nameInput.current?.focus() }, [drafting])
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) setSaved(readIslands(key)) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])

  function showIsland(island: Island, view: 'world' | 'harbor-review') {
    navigate({ view, organization: organization.id, project: island.project, environment: island.id })
  }
  function draft() { setName(''); setDrafting(true) }
  function create(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || !projects.some(item => item.id === projectId)) return
    const island = { id: crypto.randomUUID(), name: name.trim(), project: projectId }
    const next = [...(storageAvailable ? readIslands(key) : saved), island]
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { setStorageAvailable(false) }
    setSaved(next)
    setDrafting(false)
    showIsland(island, 'world')
  }

  return <section className="pb-world" aria-label="Workspace world">
    <div className="pb-sea" aria-label="Environment map">
      <div className="pb-map-tag">Workspace · {islands.length ? 'Environments' : 'Empty'}</div>
      {islands.length ? <div className="pb-island-field" style={{minWidth: zoom + '%'}}>
        {islands.map(island => <button key={island.id} className="pb-island" aria-pressed={active?.id === island.id}
          onClick={() => {setDrafting(false); showIsland(island,'world')}} onDoubleClick={() => showIsland(island,'harbor-review')}>
          <EntityIcon kind="environment" size={Math.round(155 * zoom / 100)}/><span>{island.name}</span>
        </button>)}
      </div> : <div className="pb-sea-empty">
        <div className="pb-chart-ring" style={{transform:'translate(-50%,-50%) scale(' + zoom / 100 + ')'}} aria-hidden="true"/>
        <div className="pb-world-plus" aria-hidden="true">+</div><h1>Your world starts here</h1>
        <p>Create a preview environment to place your first island.</p>
        <button className="primary" onClick={draft} disabled={!projects.length}>Create environment</button>
      </div>}
      <div className="pb-zoom" aria-label="World zoom">
        <button aria-label="Zoom out" disabled={zoom <= 75} onClick={() => setZoom(value => value - 25)}>−</button>
        <output>{zoom}%</output><button aria-label="Zoom in" disabled={zoom >= 150} onClick={() => setZoom(value => value + 25)}>+</button>
      </div>
    </div>
    <Inspector title={drafting ? 'Create environment' : active ? active.name : 'Workspace'} eyebrow={active && !drafting ? 'Preview environment' : undefined} className="pb-world-inspector">
      <p className="pb-subtitle">{organization.name}</p>
      {drafting ? <form onSubmit={create} className="pb-island-form">
        <label>Environment name<input className="field" ref={nameInput} value={name} onChange={event => setName(event.target.value)} placeholder="Development" maxLength={70} required/></label>
        <div className="pb-world-field"><label htmlFor="world-island-project">Project</label><select id="world-island-project" value={projectId} onChange={event => setProjectId(event.target.value)}>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <p className="pb-subtitle">This local layout opens the selected project’s Harbor. Infrastructure commands stay in the project.</p>
        <button className="primary" disabled={!name.trim() || !projectId}>Create preview island</button>
        <button type="button" className="secondary" onClick={() => setDrafting(false)}>Cancel</button>
      </form> : <>
        <div className="pb-count"><span className="pb-kicker">Environments</span><strong>{islands.length}</strong></div>
        {active ? <div className="pb-inspector-section"><h3>Linked project</h3><p>{projects.find(item => item.id === active.project)?.name}</p>
          <button className="primary" onClick={() => showIsland(active,'harbor-review')}>Enter Harbor</button>
          <button className="secondary" onClick={draft}>Create environment</button></div>
          : <div className="pb-inspector-section"><h3>Create an environment</h3>
            <p>{projects.length ? 'Choose a name and a project. Your island appears after you create its local preview.' : 'An accessible project is required to link an island to a Harbor.'}</p>
            {projects.length ? <button className="primary" onClick={draft}>Create environment</button>
              : <button className="secondary" onClick={() => navigate({view:'projects',organization:organization.id})}>Open projects</button>}
          </div>}
        <div className="pb-inspector-section"><p className="pb-kicker">Layout</p><p>Islands are arranged automatically. Opening a Harbor uses your existing project permissions.</p></div>
      </>}
      <p className="pb-world-foot">{storageAvailable ? 'Local environment preview · saved in this browser' : 'Local environment preview · available for this visit'}</p>
    </Inspector>
  </section>
}
