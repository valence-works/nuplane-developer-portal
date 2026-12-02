import { lazy, Suspense, useEffect, useId, useState } from 'react'
import { districts, sites, type SiteId } from './harborArt'
import { HarborMap, type HarborScale } from './HarborMap'
import type { HarborWorkshopLayout } from './harborOccupancy'
import { BerthArtwork, type BerthObservation, phaseLabels, stateStudies } from './BerthArtwork'
import './harbor-review.css'
import './world-shell.css'

const ConstructionStudy = lazy(() => import('./district/ConstructionStudy'))
type ReviewView = 'scene' | 'studies' | 'construction'

type HarborProject = { id: string; name: string }
type District = typeof districts[number]['id']

export interface HarborArtReviewProps {
  project: HarborProject
  workshopLayout: HarborWorkshopLayout
  publishedDigests?: readonly string[]
  layoutScope: string
  organizationName: string
  berth?: BerthObservation
  image?: string
  registry?: string | null
  published?: number
  onOpenWorkbench: (projectId: string) => void
  onOpenResource: (view: 'packages' | 'releases' | 'workshop' | 'projects') => void
}

const unknown: BerthObservation = { phase: 'unknown', occupied: null }
const conceptNotes: Partial<Record<SiteId, string>> = {
  supply: 'Proposed location for a package feed.',
  archive: 'Proposed location for a database service.',
  runner: 'Proposed location for build capacity.',
}

function initialCamera(workshopLayout: HarborWorkshopLayout) {
  const params = new URLSearchParams(location.search)
  const resource = params.get('resource')
  const placement = workshopLayout.workshops.find(entry => entry.project.id === resource)
  const requestedSite = resource ? placement?.site : params.get('facility')
  const site = sites.find(item => item.id === requestedSite && (item.type !== 'Project' || workshopLayout.workshops.some(entry => entry.site === item.id)))
  const district = site?.district ?? districts.find(item => item.id === params.get('district'))?.id
  const requested = params.get('scale')
  const scale: HarborScale = site && requested === 'facility' ? 'facility' : district && requested === 'district' ? 'district' : 'harbor'
  return { site: site?.id, district, scale }
}

export function HarborArtReview({ project, workshopLayout, layoutScope, organizationName, berth, image, registry, published, publishedDigests, onOpenWorkbench, onOpenResource }: HarborArtReviewProps) {
  const [view, setView] = useState<ReviewView>(() => {
    const study = new URLSearchParams(location.search).get('study')
    return study === 'construction' || study === 'studies' ? study : 'scene'
  })
  const [initial] = useState(() => initialCamera(workshopLayout))
  const [selection, select] = useState<SiteId | undefined>(initial.site)
  const [district, setDistrict] = useState<District | undefined>(initial.district)
  const [scale, setScale] = useState<HarborScale>(initial.scale)
  const inspector = useId()
  const districtSelect = useId()
  const facilitySelect = useId()
  const workshops = workshopLayout.workshops
  const visibleSites = sites.filter(item => item.type !== 'Project' || workshops.some(entry => entry.site === item.id))
  const site = visibleSites.find(item => item.id === selection)
  const area = districts.find(item => item.id === district)
  const observed = berth ?? unknown
  const linkedProject = workshops.find(entry => entry.site === selection)?.project

  function siteName(item: typeof sites[number]) {
    return workshops.find(entry => entry.site === item.id)?.project.name ?? item.title
  }

  function siteAuthority(item: typeof sites[number]) {
    if (item.id === 'berth') return phaseLabels[observed.phase]
    if (item.type === 'Project') return 'linked project'
    if (item.id === 'yard' && registry) return 'registry'
    if (item.id === 'dock') return 'package intake'
    return 'concept placement'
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
    if (view === 'scene') url.searchParams.delete('study')
    else url.searchParams.set('study', view)
    if (linkedProject) url.searchParams.set('resource', linkedProject.id)
    else url.searchParams.delete('resource')
    if (site) url.searchParams.set('facility', site.id)
    else url.searchParams.delete('facility')
    if (district && scale !== 'harbor') url.searchParams.set('district', district)
    else url.searchParams.delete('district')
    if (scale === 'harbor') url.searchParams.delete('scale')
    else url.searchParams.set('scale', scale)
    if (url.href !== location.href) history.replaceState(history.state, '', url)
  }, [site, linkedProject?.id, district, scale, view])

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
        <button type="button" aria-pressed={view === 'construction'} onClick={() => setView('construction')}>Construction study</button>
        <button type="button" aria-pressed={view === 'studies'} onClick={() => setView('studies')}>Berth studies</button>
        <button type="button" onClick={() => onOpenWorkbench(project.id)}>Workbench ↗</button>
      </nav>
    </header>
    {view === 'scene' ? <>
      <div className="world-toolbar">
        <div><p className="ahr-eyebrow">Environmental composition study</p><h1>Artisan Harbor</h1></div>
        <div className="world-selectors">
          <div><label htmlFor={districtSelect}>District</label><select id={districtSelect} value={scale === 'harbor' ? '' : district ?? ''} onChange={event => focusDistrict(event.target.value as District || undefined)}>
            <option value="">Entire harbor</option>
            {districts.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></div>
          <div><label htmlFor={facilitySelect}>Facility</label><select id={facilitySelect} value={selection ?? ''} onChange={event => event.target.value ? choose(event.target.value as SiteId, true) : focusDistrict(district)}>
            <option value="">Select a facility</option>
            {visibleSites.filter(item => scale === 'harbor' || item.district === district).map(item =>
              <option key={item.id} value={item.id}>{siteName(item)} · {item.type}</option>)}
          </select></div>
        </div>
      </div>
      <HarborMap scale={scale} area={area} site={site} visibleSites={visibleSites} observed={observed}
        published={published} projectIdFor={item => workshops.find(entry => entry.site === item.id)?.project.id} inspector={inspector} siteName={siteName} siteAuthority={siteAuthority}
        onChoose={choose} onFocusDistrict={focusDistrict} />
      <section id={inspector} className="world-inspector" aria-label={site ? 'Selected facility' : 'Harbor districts'} aria-live="polite">
        {site ? <>
          <div className="world-identity"><p className="ahr-eyebrow">{area?.title} · {site.type}</p><h2>{siteName(site)}</h2>{description && <p>{description}</p>}</div>
          <dl><dt>{context}</dt><dd>{detail}</dd>{selectedBerth && image && <><dt>Source image</dt><dd>{image}</dd></>}</dl>
          {selectedYard && publishedDigests && publishedDigests.length > 0 && <details className="world-digests">
            <summary>Published image digests ({publishedDigests.length})</summary>
            <ul>{publishedDigests.map(digest => <li key={digest}><code>{digest}</code></li>)}</ul>
          </details>}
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
            <>{visibleSites.filter(item => item.district === area.id).map(item => <button key={item.id} onClick={() => choose(item.id, true)}>{siteName(item)}</button>)}
              {area.id === 'workshop-lane' && <button onClick={() => onOpenResource('projects')}>Open projects</button>}
              <button onClick={() => focusDistrict(undefined)}>Fit harbor</button></>
            : districts.map(item => <button key={item.id} onClick={() => focusDistrict(item.id)}>{item.title}</button>)}</div>
        </>}
        {!site && area?.id === 'workshop-lane' && workshopLayout.overflow.length > 0 && <details className="world-overflow">
          <summary>More projects ({workshopLayout.overflow.length})</summary>
          <div className="world-actions">{workshopLayout.overflow.map(entry =>
            <button key={entry.id} onClick={() => onOpenWorkbench(entry.id)}>{entry.name}</button>)}</div>
        </details>}
      </section>
    </> : view === 'construction' ? <Suspense fallback={<p role="status">Loading district…</p>}>
      <ConstructionStudy project={project} layoutScope={layoutScope} berth={berth} image={image} registry={registry} published={published}
        onWorkbench={() => onOpenWorkbench(project.id)} onRegistry={() => onOpenResource('releases')} onRuntime={() => onOpenResource('workshop')}/>
    </Suspense> : <section className="ahr-studies" aria-label="Illustrated Berth state comparison">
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
