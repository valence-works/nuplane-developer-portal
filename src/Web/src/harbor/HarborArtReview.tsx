import { useEffect, useMemo, useState } from 'react'
import { EntityIcon, Inspector, StatusBadge } from '../design/Primitives'
import { BerthArtwork, phaseLabels, stateStudies } from './BerthArtwork'
import { HarborRuntimeInspector, type HarborRuntime } from './HarborRuntimeInspector'
import type { HarborProject, HarborWorkshopLayout } from './harborOccupancy'
import { observeBerth } from './observeBerth'
import { DistrictMap, scales, type MapSite } from './district/DistrictMap'
import { buildDistrict, extendQuay, initialDistrict, MAX_QUAY_BAYS, restoreDistrict } from './district/scene'
import './district/district.css'

type View = 'packages' | 'releases' | 'workshop' | 'projects'
type HarborProps = {
  project: HarborProject; workshopLayout: HarborWorkshopLayout; layoutScope: string; base: string; runtime: HarborRuntime
  publishedDigests?: readonly string[]; registry?: string | null; feed?: { enabled: boolean; name: string | null }
  onOpenWorkbench: (projectId: string) => void; onOpenResource: (view: View) => void
}
const origin = { x: 0, y: 0 }
function readLayout(key: string) {
  try { return restoreDistrict(localStorage.getItem(key)) } catch { return initialDistrict() }
}
function browserView(workshops: HarborWorkshopLayout['workshops']) {
  const params = new URLSearchParams(location.search)
  const resource = params.get('resource')
  const facility = resource ? workshops.find(w => w.project.id === resource)?.site : params.get('facility')
  const zoom = Number(params.get('zoom'))
  return { selection: facility === 'berth' ? 'berth-0' : facility ?? 'berth-0',
    zoom: scales.find(value => value === zoom) ?? (params.get('scale') === 'facility' ? 145 : 100),
    studies: params.get('study') === 'studies', layout: params.get('study') === 'construction' }
}

export function HarborArtReview({ project, workshopLayout, layoutScope, base, runtime, registry, publishedDigests, feed, onOpenWorkbench, onOpenResource }: HarborProps) {
  const key = 'packboat.construction.v1.' + layoutScope
  const [layout, setLayout] = useState(() => readLayout(key))
  const [storageError, setStorageError] = useState(false)
  const [entry] = useState(() => browserView(workshopLayout.workshops))
  const [selectedId, select] = useState(entry.selection)
  const [zoom, setZoom] = useState<number>(entry.zoom)
  const [pan, setPan] = useState(origin)
  const [labels, setLabels] = useState(true)
  const [showLayout, setShowLayout] = useState(entry.layout)
  const [showStudies, setShowStudies] = useState(entry.studies)
  const observed = observeBerth(runtime.state, Boolean(runtime.error))
  const status = observed ? phaseLabels[observed.phase] : 'Connecting'
  const second = workshopLayout.workshops.some(w => w.site === 'secondWorkshop')
  const scene = useMemo(() => buildDistrict(layout, { secondWorkshop: second, supply: feed?.enabled }), [layout, second, feed?.enabled])
  const enabled = runtime.state?.enabled
  const sites = useMemo(() => scene.facilities.flatMap((placement): MapSite[] => {
    if (placement.kind === 'workshop') {
      const occupant = workshopLayout.workshops.find(w => w.site === placement.id)
      return occupant ? [{ placement, title: occupant.project.name, label: occupant.project.name, description: 'Project, linked project', projectId: occupant.project.id }] : []
    }
    if (placement.kind === 'supply') return [{ placement, title: 'Supply Depot', label: 'Supply Depot', description: 'Package feed' }]
    if (placement.kind === 'yard') return registry ? [{ placement, title: 'Cargo Yard', label: 'Cargo Yard', description: 'Container registry' }] : []
    if (placement.planned) {
      const title = 'Quay bay ' + (Number(placement.id.slice(6)) + 1)
      return [{ placement, title, label: title, description: 'Layout only' }]
    }
    return enabled === false ? [] : [{ placement, title: 'Service Berth', label: 'Service Berth · ' + status, description: 'Container runtime, ' + status }]
  }), [scene, workshopLayout, registry, enabled, status])
  const selected = sites.find(site => site.placement.id === selectedId) ?? sites.find(site => site.placement.id === 'berth-0') ?? sites[0]

  useEffect(() => {
    function sync(event: StorageEvent) { if (event.key === key || event.key === null) setLayout(readLayout(key)) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])
  useEffect(() => {
    const url = new URL(location.href)
    if (url.searchParams.get('view') !== 'harbor-review') return
    url.searchParams.set('facility', selectedId === 'berth-0' ? 'berth' : selectedId)
    if (selected?.projectId && selected.placement.id === selectedId) url.searchParams.set('resource', selected.projectId)
    else url.searchParams.delete('resource')
    url.searchParams.set('zoom', String(zoom))
    if (showStudies) url.searchParams.set('study', 'studies')
    else url.searchParams.delete('study')
    if (url.href !== location.href) history.replaceState(history.state, '', url)
  }, [selectedId, selected?.projectId, selected?.placement.id, showStudies, zoom])

  function choose(id: string) { select(id); if (zoom > 100) setPan(origin) }
  function magnify(index: number) { setZoom(scales[Math.max(0, Math.min(scales.length - 1, index))]); setPan(origin) }
  function changeBays(grow: boolean) {
    const current = storageError ? layout : readLayout(key)
    const next = grow ? extendQuay(current) : restoreDistrict({ ...current, quayBays: current.quayBays - 1 })
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(false) } catch { setStorageError(true) }
    setLayout(next); select('berth-' + (next.quayBays - 1)); setZoom(next.quayBays > 3 ? 65 : 100); setPan(origin)
  }
  if (showStudies) return <section className="harbor-studies" aria-label="Illustrated Berth state comparison">
    <header><div><p className="pb-kicker">Visual reference</p><h1>Berth studies</h1></div><button type="button" className="secondary" onClick={() => setShowStudies(false)}>Return to Harbor</button></header>
    <ul>{stateStudies.map(study => <li key={study.observation.phase}><BerthArtwork {...study.observation}/><h3>{phaseLabels[study.observation.phase]}</h3><p>{study.caption}</p></li>)}</ul>
  </section>
  return <section className="harbor-content" aria-label="Artisan Harbor">
    <section className="harbor-map" aria-label="Harbor map">
      <DistrictMap scene={scene} sites={sites} selected={selected} observed={observed} zoom={zoom} labels={labels} pan={pan} onPan={setPan} onSelect={choose}/>
      <div className="harbor-map-tools"><button type="button" aria-expanded={showLayout} aria-controls="harbor-layout" onClick={() => setShowLayout(!showLayout)}>Layout</button>
        <button type="button" aria-pressed={labels} onClick={() => setLabels(!labels)}>Labels</button></div>
      {showLayout && <div id="harbor-layout" className="harbor-layout-popover" role="region" aria-label="Harbor layout">
        <label>Facility<select aria-label="Facility" value={selected?.placement.id ?? ''} onChange={event => choose(event.target.value)}>{sites.map(site => <option key={site.placement.id} value={site.placement.id}>{site.title}</option>)}</select></label>
        <h3>{layout.quayBays} quay {layout.quayBays === 1 ? 'bay' : 'bays'}</h3><p>{storageError ? 'Layout for this visit.' : 'Layout saved in this browser.'} An extension adds an unassigned waterfront footprint.</p>
        <button type="button" disabled={layout.quayBays >= MAX_QUAY_BAYS} onClick={() => changeBays(true)}>Extend quay</button>
        {layout.quayBays > 1 && <button type="button" onClick={() => changeBays(false)}>Remove last extension</button>}
        <button type="button" onClick={() => setShowStudies(true)}>Berth studies</button>
        {workshopLayout.overflow.length > 0 && <details><summary>More projects ({workshopLayout.overflow.length})</summary>
          {workshopLayout.overflow.map(item => <button key={item.id} onClick={() => onOpenWorkbench(item.id)}>{item.name}</button>)}</details>}
      </div>}
      <div className="harbor-zoom" aria-label="Map zoom"><button type="button" aria-label="Zoom out" disabled={zoom === scales[0]} onClick={() => magnify(scales.indexOf(zoom as typeof scales[number]) - 1)}>−</button>
        <button type="button" aria-label="Recenter map at 100%" onClick={() => magnify(1)}>{zoom}%</button>
        <button type="button" aria-label="Zoom in" disabled={zoom === scales.at(-1)} onClick={() => magnify(scales.indexOf(zoom as typeof scales[number]) + 1)}>+</button></div>
    </section>
    {selected?.placement.id === 'berth-0' ? <HarborRuntimeInspector key={runtime.state?.run?.launch.id ?? 'vacant'} projectName={project.name} base={base} runtime={runtime} observed={observed} onWorkshop={() => onOpenResource('workshop')}/> :
      selected && <Inspector eyebrow={selected.description} title={selected.title} className="harbor-inspector">
        {selected.projectId ? <><EntityIcon kind="project" size={48}/><dl className="harbor-facts"><dt>Project ID</dt><dd><code>{selected.projectId}</code></dd></dl>
          <div className="harbor-actions"><button className="harbor-primary-action" onClick={() => onOpenWorkbench(selected.projectId!)}>Open workbench</button></div></> :
        selected.placement.kind === 'yard' ? <><EntityIcon kind="registry" size={48}/><dl className="harbor-facts"><dt>Registry</dt><dd><code>{registry}</code></dd>
          {publishedDigests && <><dt>Published digests</dt><dd>{publishedDigests.length}{publishedDigests.length > 0 && <details><summary>Show digests</summary><ul>{publishedDigests.map(item => <li key={item}><code>{item}</code></li>)}</ul></details>}</dd></>}</dl>
          <div className="harbor-actions"><button className="harbor-primary-action" onClick={() => onOpenResource('releases')}>Open releases</button><button onClick={() => onOpenResource('workshop')}>Review images</button></div></> :
        selected.placement.kind === 'supply' ? <><EntityIcon kind="feed" size={48}/><dl className="harbor-facts"><dt>Assigned feed</dt><dd>{feed?.name ?? 'Project package feed'}</dd></dl>
          <div className="harbor-actions"><button className="harbor-primary-action" onClick={() => onOpenResource('packages')}>Open packages</button></div></> :
          <><StatusBadge tone="neutral">Unassigned</StatusBadge><p className="harbor-explanation">This waterfront footprint belongs to the layout saved in this browser. It has no execution target or container.</p></>}
      </Inspector>}
  </section>
}
