import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { artwork, districts, sites, type SiteId } from './harborArt'
import { BerthArtwork, type BerthObservation, phaseLabels, stateStudies } from './BerthArtwork'
import './harbor-review.css'
import './world-shell.css'

type HarborProject = { id: string; name: string }
type Scale = 'harbor' | 'district' | 'facility'
type District = typeof districts[number]['id']

export interface HarborArtReviewProps {
  project: HarborProject
  projects?: HarborProject[]
  organizationName: string
  berth?: BerthObservation
  image?: string
  registry?: string | null
  published?: number
  onOpenWorkbench: (projectId: string) => void
  onOpenResource: (view: 'packages' | 'releases' | 'workshop') => void
}

const unknown: BerthObservation = { phase: 'unknown', occupied: null }
const conceptNotes: Partial<Record<SiteId, string>> = {
  secondWorkshop: 'A second workshop site is reserved for another project.',
  supply: 'Proposed location for a package feed.',
  archive: 'Proposed location for a database service.',
  runner: 'Proposed location for build capacity.',
}

function initialCamera() {
  const params = new URLSearchParams(location.search)
  const site = sites.find(item => item.id === params.get('facility'))
  const district = site?.district ?? districts.find(item => item.id === params.get('district'))?.id
  const requested = params.get('scale')
  const scale: Scale = site && requested === 'facility' ? 'facility' : district && requested === 'district' ? 'district' : 'harbor'
  return { site: site?.id, district, scale }
}

export function HarborArtReview({ project, projects = [], organizationName, berth, image, registry, published, onOpenWorkbench, onOpenResource }: HarborArtReviewProps) {
  const [view, setView] = useState<'scene' | 'studies'>('scene')
  const [initial] = useState(initialCamera)
  const [selection, select] = useState<SiteId | undefined>(initial.site)
  const [district, setDistrict] = useState<District | undefined>(initial.district)
  const [scale, setScale] = useState<Scale>(initial.scale)
  const frame = useRef<HTMLDivElement>(null)
  const map = useRef<HTMLDivElement>(null)
  const inspector = useId()
  const site = sites.find(item => item.id === selection)
  const area = districts.find(item => item.id === district)
  const second = projects.find(other => other.id !== project.id)
  const observed = berth ?? unknown
  const linkedProject = selection === 'workshop' ? project : selection === 'secondWorkshop' ? second : undefined

  function siteName(item: typeof sites[number]) {
    if (item.id === 'workshop') return project.name
    if (item.id === 'secondWorkshop' && second) return second.name
    return item.title
  }

  function focusDistrict(id: District | undefined) {
    setDistrict(id)
    select(undefined)
    setScale(id ? 'district' : 'harbor')
  }

  function choose(id: SiteId, closeUp = false) {
    const next = sites.find(item => item.id === id)!
    select(id)
    setDistrict(next.district)
    if (closeUp) setScale('facility')
  }

  useEffect(() => {
    const url = new URL(location.href)
    if (url.searchParams.get('view') !== 'harbor-review') return
    if (selection) url.searchParams.set('facility', selection)
    else url.searchParams.delete('facility')
    if (district && scale !== 'harbor') url.searchParams.set('district', district)
    else url.searchParams.delete('district')
    if (scale === 'harbor') url.searchParams.delete('scale')
    else url.searchParams.set('scale', scale)
    if (url.href !== location.href) history.replaceState(history.state, '', url)
  }, [selection, district, scale])

  useLayoutEffect(() => {
    const viewport = frame.current
    const stage = map.current
    if (!viewport || !stage || view !== 'scene') return
    function center() {
      if (!viewport || !stage) return
      let x = 50, y = 50
      if (scale === 'facility' && site) {
        const asset = artwork[site.id]
        x = site.x
        y = site.y - (asset.height / asset.width) * site.width * (artwork.quay.width / artwork.quay.height) / 2
      } else if (scale === 'district' && area) { x = area.x; y = area.y }
      viewport.scrollTo({ left: stage.offsetWidth * x / 100 - viewport.clientWidth / 2, top: stage.offsetHeight * y / 100 - viewport.clientHeight / 2 })
    }
    center()
    const resize = new ResizeObserver(center)
    resize.observe(viewport)
    return () => resize.disconnect()
  }, [view, scale, area, site])

  const selectedBerth = site?.id === 'berth'
  const selectedYard = site?.id === 'yard'
  const selectedDock = site?.id === 'dock'
  const context = linkedProject ? 'Project' : selectedBerth ? 'Runtime observation' : selectedYard && registry ? 'Registry' : selectedDock ? 'Package intake' : 'Concept placement'
  const detail = linkedProject?.id ?? (selectedBerth ? phaseLabels[observed.phase] : selectedYard ? registry ?? 'Registry unconfirmed' : selectedDock ? project.name : 'Design study')
  const description = linkedProject ? 'Project composition, reviewed inputs and builds.'
    : selectedBerth ? berthDescription(observed, Boolean(berth))
    : selectedYard && published !== undefined ? `${published} published image digest${published === 1 ? '' : 's'} in the project inventory.`
    : site ? conceptNotes[site.id] : undefined

  return <section className="ahr ahr-world" aria-label="Artisan Harbor visual review">
    <header className="world-header">
      <div className="world-brand">Packboat <span>{organizationName}</span></div>
      <nav className="world-nav" aria-label="World navigation">
        <button type="button" aria-pressed={view === 'scene'} onClick={() => setView('scene')}>Harbor</button>
        <button type="button" aria-pressed={view === 'studies'} onClick={() => setView('studies')}>Berth studies</button>
        <button type="button" onClick={() => onOpenWorkbench(project.id)}>Workbench ↗</button>
      </nav>
    </header>
    {view === 'scene' ? <>
      <div className="world-toolbar">
        <div><p className="ahr-eyebrow">Environmental composition study</p><h1>Artisan Harbor</h1></div>
        <div className="world-selectors">
          <label>District<select value={scale === 'harbor' ? '' : district ?? ''} onChange={event => focusDistrict(event.target.value as District || undefined)}>
            <option value="">Entire harbor</option>
            {districts.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>
          <label>Facility<select value={selection ?? ''} onChange={event => event.target.value ? choose(event.target.value as SiteId, true) : focusDistrict(district)}>
            <option value="">Select a facility</option>
            {sites.filter(item => scale === 'harbor' || item.district === district).map(item =>
              <option key={item.id} value={item.id}>{siteName(item)} · {item.type}</option>)}
          </select></label>
        </div>
      </div>
      <div ref={frame} className="world-viewport" data-scale={scale} tabIndex={scale === 'harbor' ? undefined : 0} role="region" aria-label="Harbor map">
        <div ref={map} className="ahr-map world-map" data-scale={scale} data-labels="false">
          <img className="ahr-terrain" src={artwork.quay.src} width={artwork.quay.width} height={artwork.quay.height} alt="" draggable={false} />
          {sites.map(item => {
            const img = artwork[item.id]
            const name = siteName(item)
            const authority = item.id === 'berth' ? phaseLabels[observed.phase] : item.id === 'workshop' || (item.id === 'secondWorkshop' && second)
              ? 'linked project' : item.id === 'yard' && registry ? 'registry' : item.id === 'dock' ? 'package intake' : 'concept placement'
            return <button type="button" className="ahr-site" key={item.id} data-site={item.id}
              style={{ left: item.x + '%', top: item.y + '%', width: item.width + '%', zIndex: Math.round(item.y) }}
              onClick={() => choose(item.id)} onDoubleClick={() => choose(item.id, true)}
              aria-pressed={selection === item.id} aria-controls={inspector} aria-label={name + ', ' + item.type + ', ' + authority}>
              {item.id === 'berth' ? <BerthArtwork {...observed} /> : <img src={img.src} width={img.width} height={img.height} alt="" draggable={false} />}
              <span className="ahr-site-label">{name}{item.id === 'berth' && <small>{phaseLabels[observed.phase]}</small>}</span>
            </button>
          })}
        </div>
      </div>
      <section id={inspector} className="world-inspector" aria-label={site ? 'Selected facility' : 'Harbor districts'} aria-live="polite">
        {site ? <>
          <div className="world-identity"><p className="ahr-eyebrow">{area?.title} · {site.type}</p><h2>{siteName(site)}</h2>{description && <p>{description}</p>}</div>
          <dl><dt>{context}</dt><dd>{detail}</dd>{selectedBerth && image && <><dt>Source image</dt><dd>{image}</dd></>}</dl>
          <div className="world-actions">
            {scale !== 'facility' && <button onClick={() => choose(site.id, true)}>Focus facility</button>}
            {scale !== 'harbor' && <button onClick={() => focusDistrict(undefined)}>Fit harbor</button>}
            {linkedProject && <button onClick={() => onOpenWorkbench(linkedProject.id)}>Open workbench</button>}
            {selectedDock && <button onClick={() => onOpenResource('packages')}>Open packages</button>}
            {selectedYard && registry && <button onClick={() => onOpenResource('releases')}>Open releases</button>}
            {selectedBerth && <button onClick={() => onOpenResource('workshop')}>Open Release Workshop</button>}
          </div>
        </> : <>
          <div className="world-identity"><p className="ahr-eyebrow">{area ? 'District' : 'Navigate'}</p><h2>{area?.title ?? 'Harbor districts'}</h2></div>
          <div className="world-actions">{area ?
            <>{sites.filter(item => item.district === area.id).map(item => <button key={item.id} onClick={() => choose(item.id, true)}>{siteName(item)}</button>)}<button onClick={() => focusDistrict(undefined)}>Fit harbor</button></>
            : districts.map(item => <button key={item.id} onClick={() => focusDistrict(item.id)}>{item.title}</button>)}</div>
        </>}
      </section>
    </> : <section className="ahr-studies" aria-label="Illustrated Berth state comparison">
      <h1>Berth studies</h1><p>One permanent station, shown with nine sample observations.</p>
      <ul>{stateStudies.map(({ observation, caption }) => <li key={observation.phase}>
        <BerthArtwork {...observation} /><h4>{phaseLabels[observation.phase]}</h4><p>{caption}</p>
      </li>)}</ul>
    </section>}
  </section>
}

function berthDescription(observation: BerthObservation, supplied: boolean) {
  if (!supplied) return 'This review has no runtime observation for the selected project. Occupancy is unknown.'
  if (observation.phase === 'unavailable') return 'This execution target is unavailable. Current occupancy cannot be confirmed.'
  if (observation.phase === 'unknown') {
    if (observation.occupied === true) return 'Current state is unknown. The last observed container is shown.'
    if (observation.occupied === false) return 'Current state is unknown. The last observed pad was vacant.'
    return 'The runtime has not confirmed the current state or occupancy.'
  }
  if (observation.phase === 'paused') return 'Docker reports the container is paused.'
  if (observation.phase === 'created') return 'Docker created the container. Running has not been observed.'
  if (observation.phase === 'dead') return 'Docker reports a dead container. Inspect the retained runtime diagnostics.'
  if (observation.phase === 'exited') return 'The container process exited. Inspect the recorded exit status and logs.'
  if (observation.phase === 'running') return 'The runtime reports a running container. Application readiness has a separate observation.'
  if (observation.phase === 'stopped') return 'The runtime reports a stopped container. Check occupancy for whether the instance still exists.'
  if (observation.occupied === true) return 'An identified container is present on the pad.'
  if (observation.occupied === false) return 'The runtime reports no container on this pad.'
  return 'The runtime has not confirmed whether a container is present.'
}
