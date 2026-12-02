import { useEffect, useMemo, useState } from 'react'
import { request, type Organization, type Project } from '../api'
import { useLocalBerth } from '../builds/WorkshopCargo'
import type { WorkspaceLocation } from '../workspace/navigation'
import type { Feed } from '../builds/FeedSearch'
import { HarborArtReview } from './HarborArtReview'
import { parseWorkshopSocketIds, placeHarborWorkshops, workshopSocketIds,
  type HarborReleaseInventory, type WorkshopSocketIds } from './harborOccupancy'

function readPlacement(key?: string): WorkshopSocketIds {
  try { return key ? parseWorkshopSocketIds(sessionStorage.getItem(key)) : {} } catch { return {} }
}

export default function ProjectHarborReview({ organization, project, projects, subject, token, route, navigate }: {
  organization: Organization; project: Project; projects: Project[]; subject?: string | null; token: string; route: WorkspaceLocation; navigate: (next: WorkspaceLocation, replace?: boolean) => void
}) {
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`
  const runtime = useLocalBerth(base, token)
  const [source, setSource] = useState<{ base: string; value: { enabled: boolean; name: string | null; available: Feed[] } }>()
  useEffect(() => {
    const abort = new AbortController()
    void Promise.all([request<{ enabled: boolean; name: string | null }>(base + '/feed', { signal: abort.signal }),
      request<Feed[]>(base + '/profile/feeds', { signal: abort.signal })]).then(([feed, available]) => {
      if (!abort.signal.aborted) setSource({ base, value: { ...feed, available } })
    }, () => undefined)
    return () => abort.abort()
  }, [base, project.revision])
  const [inventory, setInventory] = useState<{ base: string; value?: HarborReleaseInventory; error?: string }>()
  useEffect(() => {
    const abort = new AbortController()
    request<HarborReleaseInventory>(base + '/releases', { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) setInventory({ base, value })
    }, () => { if (!abort.signal.aborted) setInventory({ base, error: 'The project registry could not be read.' }) })
    return () => abort.abort()
  }, [base, project.revision])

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
  return <HarborArtReview subject={subject} organization={organization} token={token} layoutScope={JSON.stringify([subject, project.organizationId, project.id])} project={project} workshopLayout={workshopLayout}
    base={base} runtime={runtime} registry={currentInventory?.destination} registryError={inventory?.base === base ? inventory.error : undefined} feed={source?.base === base ? source.value : undefined}
    route={route} navigate={navigate} />
}
