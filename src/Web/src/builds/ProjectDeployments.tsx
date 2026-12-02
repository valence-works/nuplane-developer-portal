import { useEffect, useRef, useState } from 'react'
import { HostedResource } from './HostedResource'
import { DeploymentApproval } from './DeploymentApproval'
import { useHostedDeployments, type DeploymentCandidate } from './hostedDeployments'

export function ProjectDeployments({ root, token, candidate }: { root: string; token: string; candidate?: DeploymentCandidate }) {
  const [receipt, setReceipt] = useState<string>()
  const receiptElement = useRef<HTMLLIElement>(null)
  const hosted = useHostedDeployments(root, true, true, receipt)
  const target = hosted.inventory?.target
  const jobs = hosted.inventory?.operations ?? []
  const visibleReceipt = jobs.find(job => job.id === receipt)?.id
  useEffect(() => { if (visibleReceipt) receiptElement.current?.focus() }, [visibleReceipt])
  if (!target && !jobs.length && !hosted.error) return null
  return <section className="panel grid min-w-0 gap-3" aria-labelledby="deployments-title">
    <h2 id="deployments-title">Deployments</h2>
    {target && <>
      <p className="wrap-anywhere"><strong>{target.app}</strong> · {target.group} · {target.name}</p>
      <HostedResource key={target.id + target.resourceId} root={root} token={token} target={target} hosted={hosted}/>
      {candidate ? <DeploymentApproval key={candidate.id + candidate.image} root={root} token={token} hosted={hosted} candidate={candidate} onQueued={setReceipt}/> :
        <p className="text-sm text-muted">Select a published candidate to deploy it.</p>}
    </>}
    {hosted.error && <p className="notice" role="alert">{hosted.error}</p>}
    {!!jobs.length && <ol className="divide-y divide-line" aria-live="polite">
      {jobs.map(job => <li key={job.id} ref={job.id === receipt ? receiptElement : undefined} tabIndex={job.id === receipt ? -1 : undefined} className="grid gap-1 py-3 last:pb-0">
        <p><strong>{job.status === 'DeployQueued' ? 'Deploying…' : job.status}</strong> · {job.actor}</p>
        <code className="text-sm wrap-anywhere">{job.image}</code>
        {job.revision && <p className="text-sm wrap-anywhere">Azure revision <code>{job.revision}</code></p>}
        {job.error && <p className="notice" role="alert">{job.error} <code>{job.id}</code></p>}
      </li>)}
    </ol>}
  </section>
}
