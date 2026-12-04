import { WorkspaceLink } from '../workspace/WorkspaceShell'
import { useEffect, useMemo, useState } from 'react'
import { request, type Organization } from '../api'
import { berthReserved, useLocalBerth } from '../builds/WorkshopCargo'
import { EmptyState, Inspector } from '../design/Primitives'
import { phaseLabels } from '../harbor/BerthArtwork'
import { HarborRuntimeInspector } from '../harbor/HarborRuntimeInspector'
import { DistrictMap, scales, type MapSite } from '../harbor/district/DistrictMap'
import { buildDistrict } from '../harbor/district/scene'
import { observeBerth } from '../harbor/observeBerth'
import { ApplicationTemplate } from './OrchardTemplate'
import { RegistryImageReview } from './RegistryImageReview'
import type { RuntimeSources } from './registryImage'
import '../harbor/district/district.css'
import { workspaceHref, type WorkspaceLocation } from '../workspace/navigation'
import './runtime.css'

const scene = buildDistrict()
const placement = scene.facilities.find(facility => facility.id === 'berth-0')!
const origin = { x: 0, y: 0 }

export default function OrganizationBerth({ organization, subject, token, route, navigate }: {
  organization: Organization; subject: string | null; token: string
  route: WorkspaceLocation; navigate: (next: WorkspaceLocation) => void
}) {
  const base = '/api/orgs/' + organization.id + '/runtime'
  const runtime = useLocalBerth(base, token)
  const [sources, setSources] = useState<RuntimeSources>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [reviewing, setReviewing] = useState(false)
  const [zoomIndex, setZoom] = useState(1)
  const [pan, setPan] = useState(origin)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    request<RuntimeSources>(base + '/sources', { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setSources(value)
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Registry sources are unavailable.')
    })
    return () => controller.abort()
  }, [base, retry])
  const observation = observeBerth(runtime.state, Boolean(runtime.error))
  const status = observation ? phaseLabels[observation.phase] : 'Connecting'
  const berth = sources?.berth ?? 'Organization Berth'
  const sites = useMemo<MapSite[]>(() => sources?.enabled ? [{ placement, title: berth, label: berth + ' · ' + status, description: status }] : [], [sources?.enabled, berth, status])
  function inspectBerth() {
    setReviewing(false)
    if (route.template) navigate({ view: 'deployments', organization: organization.id })
  }
  function magnify(index: number) { setZoom(index); setPan(origin) }
  const enabled = sources?.enabled && runtime.state?.enabled
  const canLaunch = Boolean(enabled && sources.canManage && runtime.state?.canLaunchHere && !runtime.error && !berthReserved(runtime.state?.run))
  function historyRoute(launch?: string, open = true): WorkspaceLocation {
    return { view: 'deployments', organization: organization.id, harbor: open ? { launch, berthTab: 'history' } : undefined }
  }
  return <section className="harbor-content" aria-label="Organization deployments">
    <section className="harbor-map" aria-label="Organization deployment harbor">
      <DistrictMap scene={scene} sites={sites} selected={sites[0]} observed={observation} zoom={scales[zoomIndex]}
        labels pan={pan} onPan={setPan} onSelect={inspectBerth}/>
      <div className="harbor-map-tools">
        <WorkspaceLink route={{view:'deployment-preview',organization:organization.id}} navigate={navigate}>Preview monitoring</WorkspaceLink>
        {sources?.enabled && sources.canManage &&
        <button type="button" onClick={() => { if (route.template) navigate({view:'deployments', organization:organization.id}); setReviewing(true) }}>Deploy a registry image</button>}
      </div>
      <div className="harbor-zoom" aria-label="Map zoom">
        <button aria-label="Zoom out" disabled={!zoomIndex} onClick={() => magnify(zoomIndex - 1)}>−</button>
        <button aria-label="Recenter map at 100%" onClick={() => magnify(1)}>{scales[zoomIndex]}%</button>
        <button aria-label="Zoom in" disabled={zoomIndex === scales.length - 1} onClick={() => magnify(zoomIndex + 1)}>+</button>
      </div>
    </section>
    {route.template ? <ApplicationTemplate key={route.template} template={route.template} base={base} token={token} canLaunch={Boolean(runtime.state?.enabled && runtime.state.canManage && !runtime.error && !berthReserved(runtime.state.run))}
          launching={runtime.busy} launchError={runtime.actionError} onLaunch={runtime.launch} onInspect={inspectBerth}/>
      : error ? <Inspector title="Registry sources"><p role="alert">{error}</p><button className="secondary" onClick={() => setRetry(retry + 1)}>Retry</button></Inspector>
      : !sources ? <Inspector title="Organization Berth"><p role="status">Loading deployment target…</p></Inspector>
      : !sources.enabled ? <Inspector title="Organization deployments"><EmptyState icon="target" title="No deployment target available">A trusted local Docker target is required to deploy a registry image.</EmptyState></Inspector>
      : reviewing ? <RegistryImageReview base={base} token={token} sources={sources} launching={runtime.busy}
          canLaunch={canLaunch} launchError={runtime.actionError} onLaunch={runtime.launch} onInspect={() => setReviewing(false)}/>
      : <HarborRuntimeInspector historyScope={subject ? JSON.stringify([subject, organization.id, 'organization-berth']) : undefined}
          launchId={route.harbor?.launch} historyOpen={route.harbor?.berthTab === 'history' || Boolean(route.harbor?.launch)}
          onHistory={(id, open = true) => navigate(historyRoute(id, open))} historyHref={id => workspaceHref(historyRoute(id))} organizationRuntime projectName={organization.name} base={base} runtime={runtime} observed={observation}/>}
  </section>
}
