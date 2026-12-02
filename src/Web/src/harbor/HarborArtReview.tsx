import { useId, useState } from 'react'
import { artwork, sites, type SiteId } from './harborArt'
import { BerthArtwork, type BerthObservation, phaseLabels, stateStudies } from './BerthArtwork'
import './harbor-review.css'

type HarborProject = { id: string; name: string }

export interface HarborArtReviewProps {
  project: HarborProject
  projects?: HarborProject[]
  berth?: BerthObservation
  onOpenWorkbench?: (projectId: string) => void
}

const unknown: BerthObservation = { phase: 'unknown', occupied: null }

const conceptNotes: Record<SiteId, string> = {
  workshop: '',
  secondWorkshop: 'The sage roof marks the second project location in this layout.',
  berth: '',
  dock: 'Parcels, the handcart and the small davit mark the package intake.',
  yard: 'The cobalt stacks represent registry inventory in aggregate. Inventory quantities are outside this review.',
  supply: 'Parcel shelves and the arched delivery door identify the proposed feed facility.',
  archive: 'The paired tanks distinguish the proposed database landmark from storage and compute.',
  runner: 'Exhaust fans and the roof vent identify the proposed compute building.',
}

export function HarborArtReview({ project, projects = [], berth, onOpenWorkbench }: HarborArtReviewProps) {
  const [view, setView] = useState<'scene' | 'studies'>('scene')
  const [selection, select] = useState<SiteId>('workshop')
  const [zoom, setZoom] = useState(false)
  const [labels, setLabels] = useState(true)
  const selectId = useId()
  const inspectorId = useId()
  const selected = sites.find(site => site.id === selection)!
  const secondProject = projects.find(other => other.id !== project.id)
  const observed = berth ?? unknown
  const selectedProject = selection === 'workshop' ? project : selection === 'secondWorkshop' ? secondProject : undefined
  const selectedBerth = selection === 'berth'
  const context = selectedProject ? 'Linked project' : selectedBerth ? 'Runtime observation' : 'Concept placement'
  const detail = selectedProject ? selectedProject.id : selectedBerth ? phaseLabels[observed.phase] : 'Design study'
  const description = selectedProject ? 'This workshop represents a project in your workspace.'
    : selectedBerth ? berthDescription(observed, Boolean(berth)) : conceptNotes[selection]

  function siteName(site: typeof sites[number]) {
    if (site.id === 'workshop') return project.name
    if (site.id === 'secondWorkshop' && secondProject) return secondProject.name
    return site.title
  }

  return <section className="ahr" aria-label="Artisan Harbor visual review">
    <header className="ahr-header">
      <div>
        <p className="ahr-eyebrow">Visual review</p>
        <h2>Artisan Harbor</h2>
      </div>
      <div className="ahr-switcher" role="group" aria-label="Review view">
        <button type="button" onClick={() => setView('scene')} aria-pressed={view === 'scene'}>Harbor</button>
        <button type="button" onClick={() => setView('studies')} aria-pressed={view === 'studies'}>Berth studies</button>
      </div>
    </header>
    {view === 'scene' ? <>
      <div className="ahr-map-controls">
        <label htmlFor={selectId}>Facility</label>
        <select id={selectId} value={selection} onChange={event => select(event.target.value as SiteId)} aria-controls={inspectorId}>
          {sites.map(site => <option key={site.id} value={site.id}>{siteName(site)} · {site.type}</option>)}
        </select>
        <label className="ahr-label-control"><input type="checkbox" checked={labels} onChange={event => setLabels(event.target.checked)} /> Labels</label>
        <button className="ahr-zoom" type="button" aria-pressed={zoom} onClick={() => setZoom(value => !value)}>{zoom ? 'Fit map' : 'Zoom in'}</button>
      </div>
      <div className="ahr-map-scroll" tabIndex={zoom ? 0 : undefined} aria-label="Harbor map">
        <div className="ahr-map" data-zoom={zoom} data-labels={labels}>
          <img className="ahr-terrain" src={artwork.quay.src} width={1440} height={960} alt="" draggable={false} />
          {sites.map(site => {
            const img = artwork[site.id]
            const name = siteName(site)
            const isProject = site.id === 'workshop' || (site.id === 'secondWorkshop' && secondProject)
            const authority = isProject ? 'linked project' : site.id === 'berth' ? phaseLabels[observed.phase] : 'concept placement'
            return <button type="button" className="ahr-site" key={site.id} data-site={site.id}
              style={{ left: site.x + '%', top: site.y + '%', width: site.width + '%', zIndex: Math.round(site.y) }}
              onClick={() => select(site.id)} aria-pressed={selection === site.id} aria-controls={inspectorId}
              aria-label={name + ', ' + site.type + ', ' + authority}>
              {site.id === 'berth' ? <BerthArtwork {...observed} />
                : <img src={img.src} width={img.width} height={img.height} alt="" draggable={false} />}
              <span className="ahr-site-label">{name}{site.id === 'berth' && <small>{phaseLabels[observed.phase]}</small>}</span>
            </button>
          })}
        </div>
      </div>
      <section id={inspectorId} className="ahr-inspector" aria-label="Selected facility" aria-live="polite">
        <div className="ahr-inspector-title">
          <p className="ahr-eyebrow">{selected.type}</p>
          <h3>{siteName(selected)}</h3>
          <p>{description}</p>
        </div>
        <dl><dt>{context}</dt><dd>{detail}</dd></dl>
        {selectedProject && onOpenWorkbench && <button type="button" className="ahr-link"
          onClick={() => onOpenWorkbench(selectedProject.id)}>Open workbench</button>}
      </section>
      <p className="ahr-note">Select a building to inspect it. Concept placements illustrate the town plan and have no provisioning actions.</p>
    </> : <section className="ahr-studies" aria-label="Illustrated Berth state comparison">
      <h3>One station, nine observations</h3>
      <p>Illustrative states share one permanent pad. These studies use sample observations.</p>
      <ul>{stateStudies.map(({ observation, caption }) =>
        <li key={observation.phase}>
          <BerthArtwork {...observation} />
          <h4>{phaseLabels[observation.phase]}</h4>
          <p>{caption}</p>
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
