import { DeploymentApproval } from './DeploymentApproval'
import { useHostedDeployments, type DeploymentCandidate } from './hostedDeployments'

export function ProjectDeployments({ root, token, candidate }: { root: string; token: string; candidate?: DeploymentCandidate }) {
  const hosted = useHostedDeployments(root, true, true)
  const target = hosted.inventory?.target
  const jobs = hosted.inventory?.operations ?? []
  if (!target && !jobs.length && !hosted.error) return null
  return <section className="panel grid min-w-0 gap-3" aria-labelledby="deployments-title">
    <h2 id="deployments-title">Deployments</h2>
    {target && <>
      <p className="wrap-anywhere"><strong>{target.app}</strong> · {target.group} · {target.name}</p>
      {candidate ? <DeploymentApproval key={candidate.id + candidate.image} root={root} token={token} hosted={hosted} candidate={candidate}/> :
        <p className="text-sm text-muted">Select a published candidate to deploy it.</p>}
    </>}
    {hosted.error && <p className="notice" role="alert">{hosted.error}</p>}
    {!!jobs.length && <ol className="divide-y divide-line" aria-live="polite">
      {jobs.map(job => <li key={job.id} className="grid gap-1 py-3 last:pb-0">
        <p><strong>{job.status === 'DeployQueued' ? 'Deploying…' : job.status}</strong> · {job.actor}</p>
        <code className="text-sm wrap-anywhere">{job.image}</code>
        {job.revision && <p className="text-sm wrap-anywhere">Azure revision <code>{job.revision}</code></p>}
        {job.error && <p className="notice" role="alert">{job.error} <code>{job.id}</code></p>}
      </li>)}
    </ol>}
  </section>
}
