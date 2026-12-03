import { useEffect, useMemo, useRef, useState } from 'react'
import { request, type Operation, type Organization, type Project } from '../api'
import { CargoYard, berthReserved, type CargoReviewTarget, type Candidate } from '../builds/WorkshopCargo'
import { useHostedDeployments } from '../builds/hostedDeployments'
import { hostedArtwork, HostedBerthInspector } from './HostedBerthInspector'
import { useWorkshopSelection } from '../builds/workshopSelection'
import { FeedSearch, type Feed } from '../builds/FeedSearch'
import { WorkspaceLink } from '../workspace/WorkspaceShell'
import { viewForOperation, workspaceHref, type HarborLocation, type WorkspaceLocation } from '../workspace/navigation'
import { EntityIcon, Inspector, StatusBadge } from '../design/Primitives'
import { BerthArtwork, phaseLabels, stateStudies } from './BerthArtwork'
import { HarborRuntimeInspector, type HarborRuntime } from './HarborRuntimeInspector'
import type { HarborWorkshopLayout } from './harborOccupancy'
import { observeBerth } from './observeBerth'
import { DistrictMap, scales, type MapSite } from './district/DistrictMap'
import { buildDistrict, extendQuay, initialDistrict, MAX_QUAY_BAYS, restoreDistrict } from './district/scene'
import { ProjectDirectory } from '../workspace/ProjectDirectory'
import { RegistryFacilities, useRegistryFacilities } from './RegistryFacilities'
import './district/district.css'

type HarborProps = {
  organization: Organization; token: string; subject?: string | null;
  project: Project; workshopLayout: HarborWorkshopLayout; layoutScope: string; base: string; runtime: HarborRuntime
  registry?: string | null; registryError?: string; feed?: { enabled: boolean; name: string | null; available: Feed[] }
  route: WorkspaceLocation; navigate: (next: WorkspaceLocation, replace?: boolean) => void
}
const origin = { x: 0, y: 0 }
function readLayout(key: string) {
  try { return restoreDistrict(localStorage.getItem(key)) } catch { return initialDistrict() }
}
export function HarborArtReview({ organization, token, project, workshopLayout, layoutScope, base, runtime, registry, registryError, feed, route, navigate }: HarborProps) {
  const inventory = useRegistryFacilities(organization)
  const hasYard = Boolean(registry || inventory.facilities?.length)
  const key = 'packboat.construction.v1.' + layoutScope
  const [layout, setLayout] = useState(() => readLayout(key))
  const [storageError, setStorageError] = useState(false)
  const { selection: cargoDraft, update: updateCargoDraft } = useWorkshopSelection('packboat.harbor.cargo.' + layoutScope)
  const cargoTarget = useRef<CargoReviewTarget>(null)
  const mapElement = useRef<HTMLElement>(null)
  const [dragDigest, setDragDigest] = useState<string>()
  const harbor = route.harbor ?? {}
  const owner = organization.role === 'Owner'
  const inspectingHosted = harbor.facility === 'hosted-berth'
  const hosted = useHostedDeployments(base, owner, inspectingHosted, inspectingHosted ? route.operation : undefined)
  const hasHostedBerth = Boolean(hosted.inventory?.target || hosted.inventory?.operations.length)
  const hostedState = hosted.error ? 'Unavailable' : hosted.inventory?.observation?.state ?? 'Unknown'
  const selectedWorkshop = harbor.resource && workshopLayout.workshops.find(item => item.project.id === harbor.resource)
  const selectedId = harbor.resource ? (selectedWorkshop && selectedWorkshop.site) : harbor.facility === 'berth' ? 'berth-0' : harbor.facility ?? 'berth-0'
  const zoom = scales.find(value => value === harbor.zoom) ?? 100
  const [feedQuery, setFeedQuery] = useState('')
  const [pan, setPan] = useState(origin)
  const [labels, setLabels] = useState(true)
  const [showLayout, setShowLayout] = useState(harbor.study === 'construction')
  const showStudies = harbor.study === 'studies'
  const observed = observeBerth(runtime.state, Boolean(runtime.error))
  const status = observed ? phaseLabels[observed.phase] : 'Connecting'
  const second = workshopLayout.workshops.some(w => w.site === 'secondWorkshop')
  const scene = useMemo(() => buildDistrict(layout, { secondWorkshop: second, supply: Boolean(feed?.available.length), hostedBerth: hasHostedBerth }), [layout, second, feed?.available, hasHostedBerth])
  const enabled = runtime.state?.enabled
  const sites = useMemo(() => scene.facilities.flatMap((placement): MapSite[] => {
    if (placement.kind === 'workshop') {
      const occupant = workshopLayout.workshops.find(w => w.site === placement.id)
      return occupant ? [{ placement, title: occupant.project.name, label: occupant.project.name, description: 'Project, linked project', projectId: occupant.project.id }] : []
    }
    if (placement.kind === 'supply') return [{ placement, title: 'Supply Depot', label: 'Supply Depot', description: 'Package feed' }]
    if (placement.kind === 'yard') return hasYard ? [{ placement, title: 'Cargo Yard', label: 'Cargo Yard', description: 'Container registry' }] : []
    if (placement.id === 'hosted-berth') return [{ placement, title: 'Hosted Berth', label: 'Hosted Berth', description: 'Cloud runtime, ' + hostedState }]
    if (placement.planned) {
      const title = 'Quay bay ' + (Number(placement.id.slice(6)) + 1)
      return [{ placement, title, label: title, description: 'Layout only' }]
    }
    return enabled === false ? [] : [{ placement, title: 'Service Berth', label: 'Service Berth · ' + status, description: 'Container runtime, ' + status }]
  }), [scene, workshopLayout, hasYard, enabled, status, hostedState])
  const selected = sites.find(site => site.placement.id === selectedId) ??
    (!harbor.facility && !harbor.resource && !harbor.launch && !harbor.berthTab ? sites[0] : undefined)
  const linkedProject = selected?.projectId
    ? workshopLayout.workshops.find(item => item.project.id === selected.projectId)?.project
    : workshopLayout.overflow.find(item => item.id === harbor.resource)
  const workbench = (view: WorkspaceLocation['view'], id = project.id, operation?: string): WorkspaceLocation =>
    ({ view, project: id, operation, organization: project.organizationId, environment: route.environment,
      business: view === 'releases' && id === project.id ? route.business : undefined })
  function goHarbor(next: HarborLocation, replace = false, operation?: string) {
    navigate({ ...route, harbor: next, operation }, replace)
  }
  function choose(id: string) {
    const site = sites.find(item => item.placement.id === id)
    if (!site) return
    if (id === 'yard' && !registry && inventory.facilities?.length) {
      goHarbor({ facility: 'yard', registry: 'list', zoom: harbor.zoom })
      setPan(origin)
      return
    }
    goHarbor({ facility: id === 'berth-0' ? 'berth' : id, resource: site.projectId, zoom: harbor.zoom, study: harbor.study })
    setPan(origin)
  }
  function chooseImage(candidate: Candidate) {
    goHarbor({ facility: 'yard', zoom: harbor.zoom, digest: candidate.digest, publication: candidate.id })
  }
  function historyRoute(launch?: string, open = true): WorkspaceLocation {
    return { ...route, operation: undefined, harbor: { facility: 'berth', zoom: harbor.zoom,
      launch: open ? launch : undefined, berthTab: open ? 'history' : undefined } }
  }
  const historyProps = {
    launchId: harbor.launch, historyOpen: Boolean(harbor.launch || harbor.berthTab === 'history'),
    onHistory: (id?: string, open = true) => navigate(historyRoute(id, open)),
    historyHref: (id?: string) => workspaceHref(historyRoute(id)), historyScope: layoutScope,
    onBrowseCargo: registry ? () => choose('yard') : undefined,
  }
  function setStudy(study?: HarborLocation['study']) { goHarbor({ ...harbor, study }, false, route.operation) }


  useEffect(() => {
    function sync(event: StorageEvent) { if (event.key === key || event.key === null) setLayout(readLayout(key)) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])
  function magnify(index: number) {
    goHarbor({ ...harbor, zoom: scales[Math.max(0, Math.min(scales.length - 1, index))] }, true, route.operation)
    setPan(origin)
  }
  function changeBays(grow: boolean) {
    const current = storageError ? layout : readLayout(key)
    const next = grow ? extendQuay(current) : restoreDistrict({ ...current, quayBays: current.quayBays - 1 })
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(false) } catch { setStorageError(true) }
    setLayout(next)
    goHarbor({ facility: next.quayBays === 1 ? 'berth' : 'berth-' + (next.quayBays - 1), zoom: next.quayBays > 3 ? 65 : 100 }, true)
    setPan(origin)
  }
  if (showStudies) return <section className="harbor-studies" aria-label="Illustrated Berth state comparison">
    <header><div><p className="pb-kicker">Visual reference</p><h1>Berth studies</h1></div><button type="button" className="secondary" onClick={() => setStudy(undefined)}>Return to Harbor</button></header>
    <ul>{stateStudies.map(study => <li key={study.observation.phase}><BerthArtwork {...study.observation}/><h3>{phaseLabels[study.observation.phase]}</h3><p>{study.caption}</p></li>)}</ul>
  </section>
  return <section className="harbor-content" aria-label="Artisan Harbor">
    <section ref={mapElement} className="harbor-map" aria-label="Harbor map">
      <DistrictMap scene={scene} sites={sites} selected={selected} observed={observed} hostedObserved={hostedArtwork(hosted)} zoom={zoom} labels={labels} pan={pan} onPan={setPan} onSelect={choose}
        dragDigest={selected?.placement.kind === 'yard' ? dragDigest : undefined} onDropImage={digest => {
          if (cargoTarget.current?.digest === digest) cargoTarget.current.open()
        }}/>
      <div className="harbor-map-tools"><button type="button" aria-expanded={showLayout} aria-controls="harbor-layout" onClick={() => setShowLayout(!showLayout)}>Layout</button>
        <WorkspaceLink route={{view:'harbor-change-preview',organization:organization.id,project:project.id,environment:route.environment}} navigate={navigate}>Preview monitoring</WorkspaceLink>
        <WorkspaceLink route={{view:'harbor-connected-services', organization:organization.id, project:project.id, business:route.business}} navigate={navigate}>Connected services</WorkspaceLink>
        <button type="button" aria-pressed={labels} onClick={() => setLabels(!labels)}>Labels</button></div>
      {showLayout && <div id="harbor-layout" className="harbor-layout-popover" role="region" aria-label="Harbor layout">
        <label>Facility<select aria-label="Facility" value={selected?.placement.id ?? ''} onChange={event => choose(event.target.value)}>{sites.map(site => <option key={site.placement.id} value={site.placement.id}>{site.title}</option>)}</select></label>
        <h3>{layout.quayBays} quay {layout.quayBays === 1 ? 'bay' : 'bays'}</h3><p>{storageError ? 'Layout for this visit.' : 'Layout saved in this browser.'} An extension adds an unassigned waterfront footprint.</p>
        <button type="button" disabled={layout.quayBays >= MAX_QUAY_BAYS} onClick={() => changeBays(true)}>Extend quay</button>
        {layout.quayBays > 1 && <button type="button" onClick={() => changeBays(false)}>Remove last extension</button>}
        <WorkspaceLink route={{...route, operation:undefined, harbor:{facility:'yard',registry:organization.role === 'Owner' ? 'new' : 'list'}}}
          navigate={navigate}>{organization.role === 'Owner' ? 'Draft registry facility' : 'Registry facilities'}</WorkspaceLink>
        <button type="button" onClick={() => setStudy('studies')}>Berth studies</button>
        {workshopLayout.overflow.length > 0 && <ProjectDirectory label={`More projects (${workshopLayout.overflow.length})`} navigationLabel="Additional project workshops"
          projects={workshopLayout.overflow} renderLink={item => <WorkspaceLink route={workbench('project', item.id)} navigate={navigate}>{item.name}</WorkspaceLink>}/>}
      </div>}
      <div className="harbor-zoom" aria-label="Map zoom"><button type="button" aria-label="Zoom out" disabled={zoom === scales[0]} onClick={() => magnify(scales.indexOf(zoom as typeof scales[number]) - 1)}>−</button>
        <button type="button" aria-label="Recenter map at 100%" onClick={() => magnify(1)}>{zoom}%</button>
        <button type="button" aria-label="Zoom in" disabled={zoom === scales.at(-1)} onClick={() => magnify(scales.indexOf(zoom as typeof scales[number]) + 1)}>+</button></div>
    </section>
    {inspectingHosted ? <HostedBerthInspector root={base} token={token} owner={owner} hosted={hosted}
        registry={registry} route={{ ...route, organization: project.organizationId, project: project.id }} navigate={navigate}/> : harbor.facility === 'yard' && harbor.registry ? <RegistryFacilities inventory={inventory} key={organization.id} organization={organization} token={token} selected={harbor.registry} route={route} navigate={navigate}/> :
      selected?.placement.id === 'berth-0' ? <HarborRuntimeInspector key={project.id} projectName={project.name} base={base} runtime={runtime}
      observed={observed} onWorkshop={() => navigate(workbench('workshop'))} {...historyProps}/> :
      selected?.placement.kind === 'yard' ? <aside className="pb-inspector harbor-inspector harbor-cargo" aria-label="Cargo Yard inspector">
        {hosted.canRetry && <div className="harbor-feedback">
          <p role="status">The hosted deployment target could not be read.</p>
          <button type="button" className="secondary" onClick={hosted.refresh}>Retry hosted target</button>
        </div>}
        {runtime.actionError && <p role="alert" className="harbor-feedback">{runtime.actionError}</p>}
        {runtime.error && <p role="status" className="harbor-feedback">The Berth observation is unavailable. {runtime.error}</p>}
        {runtime.state?.enabled && runtime.state.canManage && !runtime.state.canLaunchHere &&
          <p className="harbor-explanation">Local Docker can launch only images published to the local registry.</p>}
        <CargoYard project={project} base={base} selection={{ digest: harbor.digest, review: cargoDraft.review }} update={updateCargoDraft}
          searchFeeds={feed?.available.length ? query => { if (organization.canBuild) navigate({ ...workbench('profile'), planSection: 'discover', packageQuery: query }); else { setFeedQuery(query); choose('supply') } } : undefined}
          exactSelection publication={harbor.publication} onChooseImage={chooseImage} targetRef={cargoTarget} onTargetReady={setDragDigest}
          canLaunch={Boolean(runtime.state?.enabled && runtime.state.canManage && runtime.state.canLaunchHere && !runtime.error)}
          berthOccupied={berthReserved(runtime.state?.run)} launchBusy={runtime.busy}
          onLaunch={async draft => {
            const accepted = await runtime.launch(draft)
            if (accepted) {
              choose('berth-0')
              requestAnimationFrame(() => mapElement.current?.querySelector<HTMLButtonElement>('[data-site="berth-0"]')?.focus({ preventScroll: true }))
            }
            return accepted
          }}
          sourceBuildLink={id => <WorkspaceLink route={workbench('builds', project.id, id)} navigate={navigate} className="project-text-link">View source build</WorkspaceLink>}
          publicationActions={candidate => <>
            {hosted.inventory?.target && !hosted.error && <WorkspaceLink route={{ ...route, project: project.id, organization: project.organizationId, operation: undefined, harbor: { facility: 'hosted-berth',
              zoom: harbor.zoom, publication: candidate.id, digest: candidate.digest } }} navigate={navigate} className="secondary">Review hosted deployment</WorkspaceLink>}
            <WorkspaceLink route={workbench('blueprint', project.id, candidate.id)} navigate={navigate} className="project-text-link">Open Blueprint</WorkspaceLink>
          </>}
          releaseAction={id => <WorkspaceLink route={workbench('releases', project.id, id)} navigate={navigate} className="secondary">Compare with stable</WorkspaceLink>}/>
        <WorkspaceLink route={workbench('releases')} navigate={navigate} className="project-text-link">Open releases</WorkspaceLink>
        <WorkspaceLink route={{ ...route, operation:undefined, harbor:{facility:'yard',registry:'list'} }} navigate={navigate} className="project-text-link">Registry facilities</WorkspaceLink>
      </aside> : linkedProject ? <Inspector eyebrow="Project" title={linkedProject.name} className="harbor-inspector">
        <EntityIcon kind="project" size={48}/><dl className="harbor-facts"><dt>Project ID</dt><dd><code>{linkedProject.id}</code></dd></dl>
        {route.operation && linkedProject.id === project.id ? <OperationContext key={base + route.operation} base={base} id={route.operation}
          route={workbench('project')} navigate={navigate}/> :
          <div className="harbor-actions"><WorkspaceLink route={workbench('project', linkedProject.id)} navigate={navigate} className="harbor-primary-action">Open workbench</WorkspaceLink></div>}
      </Inspector> : selected?.placement.kind === 'supply' ? <Inspector eyebrow="Package feed" title="Supply Depot" className="harbor-inspector">
        <EntityIcon kind="feed" size={48}/><dl className="harbor-facts"><dt>Assigned feed</dt><dd>{feed?.name ?? 'No default feed assigned'}</dd></dl>
        {organization.canBuild ? <WorkspaceLink route={{ ...workbench('profile'), planSection: 'discover' }} navigate={navigate} className="harbor-primary-action">Find packages</WorkspaceLink> : <FeedSearch base={base} feeds={feed?.available ?? []}
          token={token} initialQuery={feedQuery} disabled={false}/>}
        <div className="harbor-actions"><WorkspaceLink route={workbench('packages')} navigate={navigate} className="harbor-primary-action">Open packages</WorkspaceLink></div>
      </Inspector> : selected?.placement.planned ? <Inspector eyebrow={selected.description} title={selected.title} className="harbor-inspector">
        <StatusBadge tone="neutral">Unassigned</StatusBadge><p className="harbor-explanation">This waterfront footprint belongs to the layout saved in this browser. It has no execution target or container.</p>
      </Inspector> : <Inspector title="Facility" className="harbor-inspector"><p role="status">{selectedId === 'yard' && registry === undefined
        ? registryError ?? 'Reading the project registry…' : 'The requested facility is unavailable.'}</p></Inspector>}
  </section>
}

function OperationContext({ base, id, route, navigate }: {
  base: string; id: string; route: WorkspaceLocation; navigate: (route: WorkspaceLocation) => void
}) {
  const [operation, setOperation] = useState<Operation | null>()
  useEffect(() => {
    const abort = new AbortController()
    request<Operation>(base + '/operations/' + encodeURIComponent(id), { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) setOperation(value.id === id ? value : null)
    }, () => { if (!abort.signal.aborted) setOperation(null) })
    return () => abort.abort()
  }, [base, id])
  if (!operation) return <p role="status">{operation === null ? 'This operation is unavailable in this project.' : 'Loading operation…'}</p>
  return <><dl className="harbor-facts"><dt>{operation.kind} record</dt><dd><code>{operation.id}</code></dd>
    <dt>Operation status</dt><dd>{operation.status}</dd></dl>
    <div className="harbor-actions"><WorkspaceLink route={{ ...route, view: viewForOperation(operation.kind), operation: operation.id }}
      navigate={navigate} className="harbor-primary-action">Open workbench</WorkspaceLink></div></>
}
