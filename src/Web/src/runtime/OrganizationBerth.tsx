import { useEffect, useMemo, useState } from 'react'
import { request, type Organization } from '../api'
import { berthReserved, useLocalBerth } from '../builds/WorkshopCargo'
import { EmptyState, Inspector } from '../design/Primitives'
import { phaseLabels } from '../harbor/BerthArtwork'
import { HarborRuntimeInspector } from '../harbor/HarborRuntimeInspector'
import { DistrictMap, scales, type MapSite } from '../harbor/district/DistrictMap'
import { buildDistrict } from '../harbor/district/scene'
import { observeBerth } from '../harbor/observeBerth'
import { RegistryImageReview } from './RegistryImageReview'
import type { RuntimeSources } from './registryImage'
import '../harbor/district/district.css'
import './runtime.css'

const scene = buildDistrict()
const placement = scene.facilities.find(facility => facility.id === 'berth-0')!
const origin = { x: 0, y: 0 }

export default function OrganizationBerth({ organization, token }: { organization: Organization; token: string }) {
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
  function magnify(index: number) { setZoom(index); setPan(origin) }
  const enabled = sources?.enabled && runtime.state?.enabled
  const canLaunch = Boolean(enabled && sources.canManage && runtime.state?.canLaunchHere && !runtime.error && !berthReserved(runtime.state?.run))
  return <section className="harbor-content" aria-label="Organization deployments">
    <section className="harbor-map" aria-label="Organization deployment harbor">
      <DistrictMap scene={scene} sites={sites} selected={sites[0]} observed={observation} zoom={scales[zoomIndex]}
        labels pan={pan} onPan={setPan} onSelect={() => setReviewing(false)}/>
      {sources?.enabled && sources.canManage && <div className="harbor-map-tools">
        <button type="button" onClick={() => setReviewing(true)}>Deploy a registry image</button>
      </div>}
      <div className="harbor-zoom" aria-label="Map zoom">
        <button aria-label="Zoom out" disabled={!zoomIndex} onClick={() => magnify(zoomIndex - 1)}>−</button>
        <button aria-label="Recenter map at 100%" onClick={() => magnify(1)}>{scales[zoomIndex]}%</button>
        <button aria-label="Zoom in" disabled={zoomIndex === scales.length - 1} onClick={() => magnify(zoomIndex + 1)}>+</button>
      </div>
    </section>
    {error ? <Inspector title="Registry sources"><p role="alert">{error}</p><button className="secondary" onClick={() => setRetry(retry + 1)}>Retry</button></Inspector>
      : !sources ? <Inspector title="Organization Berth"><p role="status">Loading deployment target…</p></Inspector>
      : !sources.enabled ? <Inspector title="Organization deployments"><EmptyState icon="target" title="No deployment target available">A trusted local Docker target is required to deploy a registry image.</EmptyState></Inspector>
      : reviewing ? <RegistryImageReview base={base} token={token} sources={sources} launching={runtime.busy}
          canLaunch={canLaunch} launchError={runtime.actionError} onLaunch={runtime.launch} onInspect={() => setReviewing(false)}/>
      : <HarborRuntimeInspector key={runtime.state?.run?.launch.id ?? 'vacant'} organizationRuntime projectName={organization.name} base={base} runtime={runtime} observed={observation}/>}
  </section>
}
