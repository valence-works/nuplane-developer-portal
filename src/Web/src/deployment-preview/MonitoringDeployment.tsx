import { useEffect, useId, useRef, useState } from 'react'
import { HttpError, request } from '../api'
import { WorkspaceLink } from '../workspace/WorkspaceShell'
import type { WorkspaceLocation } from '../workspace/navigation'
import { connectionChange, endpointHealthTitle } from './contract'
import { HarborConstruction } from './HarborConstruction'

type Props = { base: string; token: string; canManage: boolean; route: WorkspaceLocation; navigate: (next: WorkspaceLocation) => void }
type Target = { provider: string; id: string; platform: string }
type Release = { id: string; version: string; image: string; fingerprint: string }
const monitorName = (id: string) => id === 'uptime-kuma' ? 'Uptime Kuma' : 'HTTP availability monitor'
type DashboardCheck = { name: string; description: string; url: string; method: string; intervalSeconds: number; redirects: number; retries: number; statusCodes: string }
type Options = { application: string; environment: string; target: Target; templates: Release[]; bound: boolean; launch: string | null; previousLaunch: string | null;
  runName: string; runStatus: string | null; endpoints: string[]; placementRevision: number; environmentRevision: number }
type Action = { id: string; title: string; intent: string; dependsOn: string[] }
type Plan = { application: string; environment: string; applicationName: string; environmentName: string; target: Target; template: Release;
  monitor: string; dashboardCheck?: DashboardCheck; retention: string; reconnectionPolicy?: string; actions: Action[]; endpoint: { port: number; path: string; launch: string; digest: string } }
type Receipt = { id: string; state: string; detail: string | null; attempts: number; providerId: string | null; completedUtc: string | null }
type Execution = { canRenew: boolean; reapprovedUtc?: string; canResume: boolean; connectionState?: string; lastReconnection?: {relayId:string; reconnectedUtc:string}; id: string; status: string; detail: string | null; fingerprint: string; plan: Plan; steps: Receipt[];
  availability: { state: string; connection: string | null; httpStatus: number | null; observedAt: string | null } | null }
type Ticket = { id: string; ticket: string }
const ticketKey = (base: string, id: string) => 'monitoring-review:' + base + '/' + id

async function write<T>(url: string, token: string, value: unknown, method = 'POST', signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method, signal, headers: { 'X-CSRF': token, 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || 'You no longer have permission for this action.')
  return response.status === 204 ? undefined as T : response.json()
}
function reason(e: unknown) { return e instanceof Error ? e.message : 'The request could not be completed.' }

export function MonitoringSetup({ base, route, navigate, token, canManage }: Props) {
  const fields = useId()
  const pending = useRef<AbortController | null>(null)
  const application = route.preview!.application!, environment = route.preview!.environment!
  const [options, setOptions] = useState<Options>(), [path, setPath] = useState(''), [revision, reload] = useState(0)
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [releaseId, selectRelease] = useState('http-history')
  const release = options?.templates.find(item => item.id === releaseId) ?? options?.templates[0]
  useEffect(() => {
    const controller = new AbortController()
    request<Options>(base + '/monitoring/options?application=' + application, { signal: controller.signal }).then(o => {
      if (!controller.signal.aborted) { setOptions(o); setPath(previous => o.endpoints.includes(previous) ? previous : o.endpoints[0] ?? '') }
    }, e => { if (!controller.signal.aborted) { setOptions(undefined); setError(reason(e)) } })
    return () => controller.abort()
  }, [base, application, revision])
  useEffect(() => {
    setBusy(false)
    return () => pending.current?.abort()
  }, [base, application, environment, route.view])
  async function next() {
    if (!options || !release) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setBusy(true); setError('')
    try {
      if (!options.bound) {
        await write(base + '/monitoring/placements/' + application + '/binding', token, { target: options.target.id, launch: options.launch,
          environmentRevision: options.environmentRevision, placementRevision: options.placementRevision }, 'PUT', controller.signal)
        if (controller.signal.aborted) return
        reload(n => n + 1)
      } else {
        const response = await write<Ticket>(base + '/monitoring/reviews', token, { application, environment, target: options.target.id,
          launch: options.launch, template: release.id, version: release.version, path }, 'POST', controller.signal)
        if (controller.signal.aborted) return
        sessionStorage.setItem(ticketKey(base, response.id), response.ticket)
        navigate({ ...route, preview: { application, environment, execution: response.id } })
      }
    } catch (e) { if (!controller.signal.aborted) setError(reason(e)) } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="dp-deploy-setup"><h2>Deploy monitoring</h2>
    {!options && !error && <p role="status">Checking the application’s execution target…</p>}
    {error && <p role="alert">{error} <button type="button" className="dp-text-link" onClick={() => {setError(''); reload(n => n + 1)}}>Check target again</button></p>}
    {options && (options.runStatus !== 'Running' ? <p>Start the application in its local Docker Berth to review a monitoring deployment.</p> :
      !release || !options.endpoints.length ? <p>This target needs a compatible monitor image and a declared anonymous HTTP route.</p> :
      <><p>{options.bound ? options.application + ' is bound to the local Docker target.' :
        'Use the running ' + (options.runName || options.application) + ' deployment for ' + options.application + ' in ' + options.environment + '.'}</p>
        {options.previousLaunch && options.previousLaunch !== options.launch && <p>The placement currently refers to a different launch. Selecting this application updates the placement. Existing monitoring receipts keep their reviewed route and launch.</p>}
        <div className="dp-inputs"><div><label htmlFor={fields + '-release'}>Monitoring template</label><select id={fields + '-release'} className="field" value={release.id} onChange={event => selectRelease(event.target.value)}>
          {options.templates.map(item => <option key={item.id} value={item.id}>{monitorName(item.id)} · {item.version}</option>)}</select></div>
        <div><label htmlFor={fields + '-route'}>HTTP endpoint</label><select id={fields + '-route'} className="field" value={path} onChange={event => setPath(event.target.value)}>
          {options.endpoints.map(p => <option key={p}>{p}</option>)}</select></div></div>
        <details className="dp-evidence"><summary>Target details</summary><p>Local Docker · {options.target.platform}</p><code>{options.target.id}</code></details>
        {canManage ? <button className="primary" type="button" disabled={busy || !path} onClick={() => void next()}>
          {options.bound ? 'Review deployment' : 'Use this running application'}</button> : <p>An organization owner can bind the application and approve deployment.</p>}</>)}
  </section>
}

export function MonitoringReview({ base, route, token, canManage, navigate }: Props) {
  const id = route.preview!.execution!, url = base + '/monitoring/executions/' + id
  const [record, setRecord] = useState<Execution>(), [error, setError] = useState(''), [loadError, setLoadError] = useState('')
  const [selected, select] = useState('application'), [busy, setBusy] = useState(false), [revision, reload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      try {
        const next = await request<Execution>(url, { signal: controller.signal })
        if (!controller.signal.aborted) { setRecord(next); setLoadError('') }
      } catch (e) {
        if (controller.signal.aborted) return
        if (e instanceof HttpError && [401, 403, 404].includes(e.status)) {
          setRecord(undefined)
          setError('')
          setLoadError(e.status === 401 ? 'Sign in again to view this deployment.' : 'This deployment is unavailable or you no longer have access to it.')
          return
        }
        setLoadError(reason(e))
      }
      if (!controller.signal.aborted) timer = setTimeout(read, 2000)
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [url, revision])
  const [renewal, setRenewal] = useState<{id:string; ticket:string}>()
  if (!record) return loadError ? <div className="pb-panel dp-recovery"><p role="alert">{loadError}</p>
    <button className="dp-text-link" type="button" onClick={() => reload(value => value + 1)}>Retry deployment receipt</button></div>
    : <p role="status">Reading the reviewed deployment…</p>
  const { plan, status, steps } = record
  const connectionNote = connectionChange(record.availability?.connection, record.connectionState, plan.reconnectionPolicy)
  const choose = { ...route, preview: { environment: plan.environment, application: plan.application } }
  const ticket = sessionStorage.getItem(ticketKey(base, id))
  async function act() {
    if (!record) return
    setBusy(true); setError('')
    try {
      if (record.canRenew) {
        if (renewal?.id === id) {
          await write(url + '/approve', token, { fingerprint:record.fingerprint, ticket:renewal.ticket })
          setRenewal(undefined)
        } else setRenewal(await write<Ticket>(url + '/approval-review', token, {}))
      } else if (status === 'Reviewed' && !ticket) {
        const fresh = await write<Ticket>(base + '/monitoring/reviews', token, { application: plan.application, environment: plan.environment,
          target: plan.target.id, launch: plan.endpoint.launch, template: plan.template.id, version: plan.template.version, path: plan.endpoint.path })
        sessionStorage.setItem(ticketKey(base, fresh.id), fresh.ticket)
        if (fresh.id !== id) navigate({ ...route, preview: { ...choose.preview, execution: fresh.id } })
      } else await write(url + (status === 'Reviewed' ? '/approve' : '/resume'), token, { fingerprint: record.fingerprint, ticket })
      reload(n => n + 1)
    } catch (e) { setRenewal(undefined); setError(reason(e)); if (status === 'Reviewed') sessionStorage.removeItem(ticketKey(base, id)) }
    finally { setBusy(false) }
  }
  const awaitingDashboard = status === 'AwaitingSetup'
  const checkNeedsReview = status === 'NeedsReview' && steps.some(step => step.id === 'check' && step.state === 'NeedsReview')
  const verifyDashboard = awaitingDashboard || checkNeedsReview
  const needsRecovery = verifyDashboard || status === 'Failed' || status === 'Uncertain'
  const kumaContainer = steps.find(step => step.id === 'monitor')?.providerId
  const kumaCheckId = steps.find(step => step.id === 'check')?.providerId?.split(':').at(-1)
  const canVerify = record.canResume && canManage
  const harbor = route.view === 'harbor-change-preview'
  return <div className="dp-workbench-review" data-execution={id} data-status={status}>
    <section className="pb-panel dp-plan"><h2>{status === 'Reviewed' ? 'Deploy monitoring to ' : 'Monitoring in '}{plan.environmentName}</h2>
      <p><strong>{plan.applicationName}</strong> · local Docker · {plan.target.platform}</p>
      <dl className="dp-facts"><dt>Application access</dt><dd>Anonymous GET <code>{plan.endpoint.path}</code> on port {plan.endpoint.port}. The relay returns only the HTTP status.</dd>
        {plan.reconnectionPolicy && <><dt>Application restarts</dt><dd>Automatically reconnect the existing relay to this route when the same application container restarts. A replacement container requires a new review.</dd></>}
        <dt>Monitoring history</dt><dd>{plan.retention}</dd>
        <dt>Monitoring template</dt><dd>{monitorName(plan.template.id)} · {plan.template.version}</dd>
        {plan.dashboardCheck && <><dt>Check setup</dt><dd>Create one HTTP check in Kuma’s dashboard. Packboat verifies it and records the check ID.</dd></>}</dl>
      {status === 'Reviewed' && plan.dashboardCheck && <details className="dp-evidence">
        <summary>Reviewed Kuma check settings</summary><KumaCheckSettings check={plan.dashboardCheck}/>
      </details>}
      {harbor && <HarborConstruction preview={{ application: { name: plan.applicationName }, environment: { name: plan.environmentName }, monitor: null }}
        receipts={status === 'Reviewed' ? undefined : steps}
        selectedStep={selected === 'history' ? 'data' : selected === 'connect' ? 'binding' : selected}
        onSelectStep={key => select(key === 'data' ? 'history' : key === 'binding' ? 'connect' : key)}/>}
      <h3>{status === 'Reviewed' ? 'Planned changes' : 'Action receipts'}</h3>
      <ol className="dp-sequence">{plan.actions.map((a, i) => {
        const s = steps.find(step => step.id === a.id)!
        return <li key={a.id} data-action-id={a.id}><span className="dp-index">{i + 1}</span><div className="dp-step-copy">
          <div className="dp-step-title"><strong>{a.title}</strong><span className="dp-action" data-state={s.state} data-action={a.intent}>{status === 'Reviewed' ? a.intent : s.state}</span></div>
          {s.detail && <p>{s.detail}</p>}{(s.providerId || a.dependsOn.length > 0) && <details open={harbor && selected === a.id || undefined}>
            <summary>{s.providerId ? 'Action receipt' : 'Required actions'}</summary>{a.dependsOn.length > 0 && <p>{a.dependsOn.map(k => plan.actions.find(dep => dep.id === k)?.title).join(' · ')}</p>}
            {s.providerId && <><code>{s.providerId}</code><p>{s.completedUtc && new Date(s.completedUtc).toLocaleString()}</p></>}</details>}
        </div></li>
      })}</ol>
    </section>
    <aside className="pb-panel dp-inspector"><h2>{status === 'Reviewed' ? 'Review and approve' : 'Deployment progress'}</h2>
      <p role="status"><strong>{awaitingDashboard ? 'Awaiting Kuma setup' : status}</strong>{status !== 'Reviewed' && ' · ' + steps.filter(s => s.state === 'Succeeded').length + ' of ' + steps.length + ' actions completed'}</p>
      {record.detail && !awaitingDashboard && <p>{record.detail}</p>}
      {verifyDashboard && plan.dashboardCheck && canVerify && kumaContainer &&
        <KumaDashboardSetup check={plan.dashboardCheck} container={kumaContainer}/>}
      {record.canRenew && <p>Fresh owner approval is required to continue. Packboat will keep the existing storage and completed action receipts.</p>}
      {kumaCheckId && <p>Kuma check #{kumaCheckId}</p>}
      {record.reapprovedUtc && <p>Approval renewed {new Date(record.reapprovedUtc).toLocaleString()}</p>}
      {canManage && (record.canRenew || status === 'Reviewed' || (needsRecovery && record.canResume)) && <button className="primary" type="button" disabled={busy || !!loadError} onClick={() => void act()}>
        {record.canRenew ? renewal?.id === id ? 'Approve continued monitoring' : 'Review continued monitoring' : status === 'Reviewed' ? ticket ? 'Approve deployment' : 'Refresh review' : verifyDashboard ? 'Verify Kuma check' : 'Reconcile and resume'}</button>}
      {needsRecovery && !record.canRenew && !(canManage && record.canResume) && <p>Only the owner who approved this deployment can reconcile and resume it.</p>}
      {!canManage && status === 'Reviewed' && <p>An organization owner can approve this plan.</p>}
      {(status === 'Reviewed' || status === 'NeedsReview') && <WorkspaceLink route={choose} navigate={navigate} className="dp-text-link">Review application and route</WorkspaceLink>}
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {record.availability && <div><h3>{endpointHealthTitle(record.availability.connection, !!loadError)}</h3><p>{record.availability.state}{record.availability.httpStatus ? ' · HTTP ' + record.availability.httpStatus : ''}</p>
        {record.availability.observedAt && <p><small>Sampled {new Date(record.availability.observedAt).toLocaleString()}</small></p>}
        {connectionNote && <p>{connectionNote}</p>}
        {record.lastReconnection && <p>Relay reconnected {new Date(record.lastReconnection.reconnectedUtc).toLocaleString()}</p>}
        {canManage && record.availability.connection === 'PlacementChanged' && <WorkspaceLink route={choose} navigate={navigate}>Review current placement</WorkspaceLink>}
        {canManage && record.availability.connection === 'ApplicationChanged' && <WorkspaceLink route={choose} navigate={navigate} className="dp-text-link">Review replacement application</WorkspaceLink>}</div>}
      {status === 'Succeeded' && <WorkspaceLink className="dp-text-link" route={{ view:'business-map', organization:route.organization,
        project:route.project, business:{ environment:plan.environment, node:'placement:' + plan.monitor } }} navigate={navigate}>Inspect connected system</WorkspaceLink>}
      <details className="dp-evidence"><summary>Deployment details</summary><dl><dt>Execution</dt><dd><code>{id}</code></dd>
        <dt>Reviewed plan</dt><dd><code>{record.fingerprint}</code></dd><dt>Execution target</dt><dd><code>{plan.target.id}</code></dd>
        <dt>Application image</dt><dd><code>{plan.endpoint.digest}</code></dd><dt>Monitoring image</dt><dd><code>{plan.template.image}</code></dd>
        <dt>Template fingerprint</dt><dd><code>{plan.template.fingerprint}</code></dd></dl></details></aside>
  </div>
}

function KumaDashboardSetup({ check, container }: { check: DashboardCheck; container: string }) {
  return <section aria-label="Kuma dashboard setup">
    <p>On the Docker host, run this from the Packboat repository. Open the printed local URL and finish the dashboard’s first-time setup.</p>
    <p className="dp-command"><code>node tools/kuma-dashboard.mjs {container}</code></p>
    <p>In Kuma, add one HTTP(s) monitor with these settings. If it already appears in the dashboard, inspect it and verify it below.</p>
    <KumaCheckSettings check={check}/>
  </section>
}

function KumaCheckSettings({ check }: { check: DashboardCheck }) {
  return <dl className="dp-facts">
      <dt>Friendly name</dt><dd><code>{check.name}</code></dd>
      <dt>Description</dt><dd><code>{check.description}</code></dd>
      <dt>URL</dt><dd><code>{check.url}</code></dd>
      <dt>Method</dt><dd>{check.method}</dd>
      <dt>Heartbeat interval</dt><dd>{check.intervalSeconds} seconds</dd>
      <dt>Retries</dt><dd>{check.retries}</dd>
      <dt>Max redirects</dt><dd>{check.redirects}</dd>
      <dt>Accepted status codes</dt><dd>{check.statusCodes}</dd>
  </dl>
}
