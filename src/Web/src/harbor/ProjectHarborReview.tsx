import { useEffect, useState } from 'react'
import { request, type Project } from '../api'
import { useLocalBerth } from '../builds/WorkshopCargo'
import type { WorkspaceLocation } from '../workspace/navigation'
import { HarborArtReview } from './HarborArtReview'
import { observeBerth } from './observeBerth'

export default function ProjectHarborReview({ project, projects, organizationName, token, navigate }: {
  project: Project; projects: Project[]; organizationName: string; token: string; navigate: (next: WorkspaceLocation) => void
}) {
  const base = `/api/orgs/${project.organizationId}/projects/${project.id}`
  const runtime = useLocalBerth(base, token)
  const [inventory, setInventory] = useState<{ destination: string | null; candidates?: { digest: string }[] }>()
  useEffect(() => {
    const abort = new AbortController()
    request<NonNullable<typeof inventory>>(base + '/releases', { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) setInventory(value)
    }, () => undefined)
    return () => abort.abort()
  }, [base])
  return <HarborArtReview project={project} projects={projects} organizationName={organizationName}
    berth={observeBerth(runtime.state, Boolean(runtime.error))} image={runtime.state?.run?.image}
    registry={inventory?.destination} published={inventory ? new Set(inventory.candidates?.map(candidate => candidate.digest)).size : undefined}
    onOpenWorkbench={id => navigate({ organization: project.organizationId, project: id, view: 'project' })}
    onOpenResource={view => navigate({ organization: project.organizationId, project: project.id, view })} />
}
