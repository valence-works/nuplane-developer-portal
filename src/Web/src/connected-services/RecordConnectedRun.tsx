import { useEffect, useRef, useState } from 'react'
import { HttpError, request } from '../api'

type ObservationFile = { schemaVersion: number; runId: string; platform: string; completedUtc: string }
const fields = ['schemaVersion', 'runId', 'startedUtc', 'completedUtc', 'platform', 'services', 'route', 'tablesBefore', 'tablesAfter', 'heartbeats']

function exactFields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.keys(value).length === keys.length
    && keys.every(key => Object.hasOwn(value, key))
}

function validEnvelope(value: unknown): value is Record<string, unknown> {
  if (exactFields(value, fields)) return value.schemaVersion === 1
  if (!exactFields(value, [...fields, 'incident']) || value.schemaVersion !== 2) return false
  const drill = value.incident
  return exactFields(drill, ['kind', 'desiredState', 'intervalSeconds', 'samples'])
    && drill.kind === 'ProcessExitDrill' && drill.desiredState === 'Running' && drill.intervalSeconds === 20
    && Array.isArray(drill.samples) && drill.samples.length === 3
    && drill.samples.every(sample => exactFields(sample, ['id','status','observedUtc','checkedUtc','containerId','containerState','blog']))
}

async function readObservation(file: File): Promise<ObservationFile> {
  if (file.size > 8192) throw new Error('Choose the observation.json produced by the connected application check.')
  const record: unknown = JSON.parse(await file.text())
  if (!validEnvelope(record) || typeof record.runId !== 'string'
      || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(record.runId)
      || (record.platform !== 'linux/arm64' && record.platform !== 'linux/amd64')
      || typeof record.completedUtc !== 'string' || !Number.isFinite(Date.parse(record.completedUtc))
      || !exactFields(record.services, ['orchard','postgres','kuma'])
      || !Object.values(record.services).every(service => exactFields(service, ['image','before','after','volume']))
      || !Array.isArray(record.heartbeats) || record.heartbeats.length !== 4
      || !record.heartbeats.every(row => exactFields(row, ['phase','id','status','observedUtc']))) {
    throw new Error('Choose a connected application observation with the four qualification heartbeats and, for version 2, the process-exit drill.')
  }
  return record as ObservationFile
}

export function RecordConnectedRun({ organizationId, organizationName, token, onRecorded }: {
  organizationId: string; organizationName: string; token: string; onRecorded: (runId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [record, setRecord] = useState<ObservationFile>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const selection = useRef(0)
  useEffect(() => () => { selection.current++ }, [])
  async function choose(file?: File) {
    const current = ++selection.current
    setRecord(undefined)
    setError('')
    if (!file) return
    try {
      const result = await readObservation(file)
      if (current === selection.current) setRecord(result)
    } catch (reason) {
      if (current === selection.current) setError(reason instanceof SyntaxError ? 'The file could not be read as JSON.' : (reason as Error).message)
    }
  }
  async function publish() {
    if (!record || busy) return
    setError('')
    setBusy(true)
    const current = selection.current
    try {
      await request('/api/orgs/' + organizationId + '/system/connected-service-runs', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': token }, body: JSON.stringify(record),
      })
      if (current !== selection.current) return
      setOpen(false)
      setRecord(undefined)
      onRecorded(record.runId)
    } catch (reason) {
      setError(reason instanceof HttpError && reason.status === 409
        ? 'This run ID already has different evidence. The existing record was kept.'
        : reason instanceof HttpError && [401,403,404].includes(reason.status)
          ? 'Recording a run requires owner access to this organization.'
          : reason instanceof HttpError && reason.status === 400
            ? 'The server could not verify the observation format or its service records.'
            : 'Could not confirm the save. You can try the same file again.')
    } finally { setBusy(false) }
  }
  function cancel() {
    selection.current++
    setOpen(false)
    setRecord(undefined)
    setError('')
  }
  if (!open) return <button type="button" className="secondary" onClick={() => setOpen(true)}>Record a run</button>
  return <section className="panel grid gap-3 max-w-2xl" aria-label="Record a qualification run">
    <h2>Record a qualification run</h2>
    <p>Choose the observation.json from the controlled Docker run. Members of {organizationName} can inspect the saved evidence.</p>
    <label className="grid gap-1">Observation file<input type="file" accept=".json,application/json" disabled={busy}
      onChange={event => void choose(event.target.files?.[0])}/></label>
    {record && <div aria-live="polite"><p><strong>Orchard Core, PostgreSQL and Uptime Kuma</strong></p>
      <p>Controlled Docker · {record.platform} · <time dateTime={record.completedUtc}>{new Date(record.completedUtc).toLocaleString()}</time></p>
      {record.schemaVersion === 2 && <p>Includes the controlled Orchard process exit, two failed HTTP checks and the Blog recovery check.</p>}
      <p>Run <code className="break-all">{record.runId}</code></p></div>}
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2"><button type="button" className="primary" disabled={!record || busy} onClick={() => void publish()}>
      {busy ? 'Recording…' : 'Save observation'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button></div>
  </section>
}
