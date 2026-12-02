import type { Project } from '../api'
import { useLocalBerth } from '../builds/WorkshopCargo'
import { HarborArtReview } from './HarborArtReview'
import { observeBerth } from './observeBerth'

export default function ProjectHarborReview({ project, projects, token, onOpenWorkbench }: {
  project: Project; projects: Project[]; token: string; onOpenWorkbench: (projectId: string) => void
}) {
  const runtime = useLocalBerth(`/api/orgs/${project.organizationId}/projects/${project.id}`, token)
  return <HarborArtReview project={project} projects={projects} berth={observeBerth(runtime.state, Boolean(runtime.error))}
    onOpenWorkbench={onOpenWorkbench} />
}
