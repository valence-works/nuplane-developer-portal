import { useEffect, useMemo, useState } from 'react'
import { request, type Project } from '../api'
import { useLocalBerth } from '../builds/WorkshopCargo'
import type { WorkspaceLocation } from '../workspace/navigation'
import { HarborArtReview } from './HarborArtReview'
import { parseWorkshopSocketIds, placeHarborWorkshops, publishedImageDigests, workshopSocketIds,
  type HarborReleaseInventory, type WorkshopSocketIds } from './harborOccupancy'
import { observeBerth } from './observeBerth'

function readPlacement(key?: string): WorkshopSocketIds {
  try { return key ? parseWorkshopSocketIds(sessionStorage.getItem(key)) : {} } catch { return {} }
}

export default function ProjectHarborReview({ project, projects, subject, organizationName, token, navigate }: {
  project: Project; projects: Project[]; subject?: string | null; organizationName: string; token: string; navigate: (next: WorkspaceLocation) => void
}) {
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`
  const runtime = useLocalBerth(base, token)
  const [inventory, setInventory] = useState<{ base: string; value: HarborReleaseInventory }>()
  useEffect(() => {
    const abort = new AbortController()
    request<HarborReleaseInventory>(base + '/releases', { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) setInventory({ base, value })
    }, () => undefined)
    return () => abort.abort()
  }, [base])

  const visible = useMemo(() => projects.filter(item => item.organizationId === project.organizationId), [projects, project.organizationId])
  const scope = JSON.stringify([subject ?? null, project.organizationId])
  const storageKey = subject ? 'packboat.harbor.workshops.' + scope : undefined
  const [prior, setPrior] = useState(() => ({ scope, hints: readPlacement(storageKey) }))
  const workshopLayout = useMemo(() => placeHarborWorkshops(visible,
    prior.scope === scope ? prior.hints : readPlacement(storageKey)), [visible, prior, scope, storageKey])
  useEffect(() => {
    const hints = workshopSocketIds(workshopLayout)
    if (prior.scope === scope && prior.hints.workshop === hints.workshop && prior.hints.secondWorkshop === hints.secondWorkshop) return
    setPrior({ scope, hints })
    try { if (storageKey) sessionStorage.setItem(storageKey, JSON.stringify(hints)) } catch { /* Tab storage can be disabled. */ }
  }, [prior, scope, storageKey, workshopLayout])

  const currentInventory = inventory?.base === base ? inventory.value : undefined
  const publishedDigests = publishedImageDigests(currentInventory)
  const occupancy = { workshopLayout, registry: currentInventory?.destination, published: publishedDigests?.length, publishedDigests }
  return <HarborArtReview layoutScope={JSON.stringify([subject, project.organizationId, project.id])} project={project} organizationName={organizationName} {...occupancy}
    berth={observeBerth(runtime.state, Boolean(runtime.error))} image={runtime.state?.run?.image}
    onOpenWorkbench={id => {
      if (visible.some(item => item.id === id)) navigate({ organization: project.organizationId, project: id, view: 'project' })
    }}
    onOpenResource={view => navigate({ organization: project.organizationId, project: project.id, view })} />
}
