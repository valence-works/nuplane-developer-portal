import { useEffect, useState } from 'react'
import { request } from '../api'
import { useLocalBerth } from '../builds/WorkshopCargo'
import { EntityIcon, Inspector, StatusBadge } from '../design/Primitives'
import { phaseLabels, type BerthObservation } from './BerthArtwork'

export type HarborRuntime = ReturnType<typeof useLocalBerth>
type Tab = 'Overview' | 'Logs' | 'Config'

export function HarborRuntimeInspector({ base, projectName, runtime, observed, onWorkshop, organizationRuntime = false }: {
  base: string; projectName: string; runtime: HarborRuntime; observed?: BerthObservation; onWorkshop?: () => void; organizationRuntime?: boolean
}) {
  const run = runtime.state?.run
  const [tab, setTab] = useState<Tab>('Overview')
  const [removing, setRemoving] = useState(false)
  const [log, setLog] = useState<{ text: string; failed?: boolean }>()
  const live = Boolean(runtime.state?.enabled && !runtime.error)
  const phase = observed?.phase
  const status = phase ? phaseLabels[phase] : 'Connecting'
  const running = live && run?.status === 'Running'
  const readiness = running && run.health ? run.health : undefined
  const logsAvailable = Boolean(live && run?.containerId)
  const endpoint = running && run.hostPort ? `http://127.0.0.1:${run.hostPort}${run.launch.appPath}` : undefined
  const separator = run?.image.lastIndexOf('@') ?? -1
  const image = separator >= 0 ? run?.image.slice(0, separator) : run?.image
  const digest = separator >= 0 ? run?.image.slice(separator + 1) : undefined
  const canAct = live && !runtime.busy && runtime.state?.canManage
  const restartable = run?.containerId && ['Created','Exited','Stopped'].includes(run.status)
  const removable = run?.containerId && ['Created','Exited','Stopped','Dead'].includes(run.status)
  const showTab = tab === 'Logs' && !logsAvailable ? 'Overview' : tab
  const logUrl = run && `${base}/berth/${run.launch.id}/logs`

  useEffect(() => {
    if (showTab !== 'Logs' || !logUrl) return
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    setLog(undefined)
    async function read() {
      try {
        const value = await request<{ text: string }>(logUrl!, { signal: abort.signal })
        if (!abort.signal.aborted) setLog({ text: value.text || 'No container output yet.' })
      } catch (reason) {
        if (!abort.signal.aborted) setLog({ text: reason instanceof Error ? reason.message : 'Container logs could not be read.', failed: true })
      }
      if (!abort.signal.aborted && running) timer = setTimeout(read, 2000)
    }
    void read()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [showTab, logUrl, running])

  return <Inspector title={organizationRuntime ? 'Organization Berth' : 'Service Berth'} eyebrow="Container runtime" className="harbor-inspector">
    <p className="harbor-project-name"><EntityIcon kind={organizationRuntime ? 'organization' : 'project'} size={22}/>{projectName}</p>
    <div className="harbor-badges">
      <StatusBadge tone={phase === 'running' ? 'success' : phase === 'failed' || phase === 'dead' ? 'error' : phase === 'unavailable' || phase === 'unknown' ? 'warning' : 'neutral'}>{status}</StatusBadge>
      {running && <StatusBadge tone={readiness === 'healthy' ? 'success' : readiness === 'unhealthy' ? 'error' : 'neutral'}>
        {readiness ? `Health: ${readiness}` : 'Readiness unknown'}
      </StatusBadge>}
    </div>
    <nav className="harbor-tabs" aria-label="Berth details">
      {(['Overview','Logs','Config'] as const).map(item => <button key={item} type="button" aria-current={showTab === item ? 'page' : undefined}
        disabled={item === 'Logs' && !logsAvailable} onClick={() => setTab(item)}>{item}</button>)}
    </nav>
    {runtime.error && <p className="harbor-feedback" role="alert">{runtime.error}{run && ' Showing the last known observation.'}</p>}
    {runtime.actionError && <p className="harbor-feedback" role="alert">{runtime.actionError}</p>}
    {run?.error && <p className="harbor-feedback" role="alert">{run.error}</p>}
    {showTab === 'Logs' ? <div className="harbor-log"><h3>Container output</h3>
      <pre aria-label="Container logs" role={log?.failed ? 'alert' : undefined}>{log?.text ?? 'Loading logs…'}</pre></div> :
      showTab === 'Config' ? <dl className="harbor-facts">
        <dt>Execution target</dt><dd>Local Docker</dd>
        {run && <><dt>{phase === 'empty' ? 'Last launch ID' : 'Launch ID'}</dt><dd><code>{run.launch.id}</code></dd>
          {run.launch.publicationId && <><dt>Publication ID</dt><dd><code>{run.launch.publicationId}</code></dd></>}
          {run.launch.source && <><dt>Source registry</dt><dd><code>{run.launch.source.registry}</code></dd>
            <dt>Selected reference</dt><dd><code>{run.launch.source.reference}</code></dd>
            <dt>Source digest</dt><dd><code>{run.launch.source.sourceDigest}</code></dd>
            <dt>Platform</dt><dd>{run.launch.source.platform}</dd></>}
          {run.launch.containerPort != null && <><dt>Container port</dt><dd>{run.launch.containerPort}/tcp</dd>
            <dt>App path</dt><dd><code>{run.launch.appPath}</code></dd></>}
          {run.containerName && <><dt>Container name</dt><dd><code>{run.containerName}</code></dd></>}
          {run.containerId && <><dt>Container ID</dt><dd><code>{run.containerId}</code></dd></>}
          {run.exitCode != null && <><dt>Exit code</dt><dd>{run.exitCode}</dd></>}
        </>}
      </dl> : <dl className="harbor-facts">
        {image && phase !== 'empty' && <><dt>Image</dt><dd><code>{image}</code></dd></>}
        {digest && phase !== 'empty' && <><dt>Digest</dt><dd><details><summary>{digest.slice(0, 20)}…</summary><code>{digest}</code></details></dd></>}
        {run?.launch.source && phase !== 'empty' && <><dt>Provenance</dt><dd>External registry image</dd><dt>Verification</dt><dd>{run.launch.source.verification}</dd></>}
        <dt>Target</dt><dd>Local Docker</dd>
        <dt>Endpoint</dt><dd>{endpoint ? <code>{endpoint.slice('http://'.length)}</code> : 'No observed endpoint'}</dd>
        {phase === 'empty' && <><dt>Occupancy</dt><dd>The pad is vacant.</dd></>}
      </dl>}
    <div className="harbor-actions">
      {endpoint && <a className="harbor-primary-action" href={endpoint} target="_blank" rel="noreferrer">Open app <span aria-hidden="true">↗</span></a>}
      {logsAvailable && showTab !== 'Logs' && <button type="button" onClick={() => setTab('Logs')}>View logs</button>}
      {live && run && runtime.state?.canManage && <>
        {running && <button type="button" disabled={!canAct} onClick={() => void runtime.stop(run.launch.id)}>Stop container</button>}
        {restartable && <button type="button" disabled={!canAct} onClick={() => void runtime.restart(run.launch.id)}>{run.status === 'Created' ? 'Start container' : 'Restart container'}</button>}
        {removable && !removing && <button type="button" disabled={!canAct} onClick={() => setRemoving(true)}>Remove container</button>}
        {removable && removing && <div className="harbor-confirm"><p>Remove this container and its writable data? {organizationRuntime ? 'The source image stays in its registry.' : 'The published image stays in the Cargo Yard.'}</p>
          <button type="button" disabled={!canAct} onClick={async () => { if (await runtime.remove(run.launch.id)) setRemoving(false) }}>Confirm removal</button>
          <button type="button" onClick={() => setRemoving(false)}>Cancel</button></div>}
      </>}
      {onWorkshop && <button className="harbor-workbench-link" type="button" onClick={onWorkshop}>Open Release Workshop <span aria-hidden="true">↗</span></button>}
    </div>
  </Inspector>
}
