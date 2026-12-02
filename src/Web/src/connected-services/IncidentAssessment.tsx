export type Impact = { severity: string; detail: string }
export type ServiceKey = 'orchard' | 'postgres' | 'kuma'
export type ImpactEvent = {
  heartbeatId: number; observedUtc: string; checkedUtc: string | null; label: string; status: 'Up' | 'Down'
  severity: string; reason: string; intent: string; freshness: string; readiness: string
  services: Record<ServiceKey, Impact>; relationships: Record<'http' | 'database', Impact>
}
export type RunImpact = { runId: string; completedUtc: string; events: ImpactEvent[] }

export function Severity({ value }: { value: string }) {
  return <span className="cs-severity" data-severity={value}>{value}</span>
}

function Instant({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toISOString().replace('T', ' ').replace('Z', ' UTC')}</time>
}

const relationships = { http: 'Uptime Kuma → Orchard Core', database: 'Orchard Core → PostgreSQL' } as const
export function IncidentAssessment({ event }: { event: ImpactEvent }) {
  return <section className="pb-panel cs-assessment" aria-label="Incident assessment" data-heartbeat-id={event.heartbeatId}>
    <header><h2>Incident assessment</h2><Severity value={event.severity}/></header>
    <span className="sr-only" role="status" aria-atomic="true">Heartbeat #{event.heartbeatId}. {event.severity}. {event.reason}</span>
    <p className="cs-event-source"><strong>{event.label}</strong> · Uptime Kuma heartbeat #{event.heartbeatId} · <Instant value={event.observedUtc}/></p>
    <p>{event.reason}</p>
    <dl className="cs-facts">
      <dt>Operating intent</dt><dd>{event.intent}</dd>
      <dt>Blog readiness</dt><dd>{event.readiness}</dd>
      <dt>Supporting evidence</dt><dd>{event.freshness}{event.checkedUtc && <> · <Instant value={event.checkedUtc}/></>}</dd>
      <dt>Current health</dt><dd>Unknown. This run records past observations.</dd>
    </dl>
    <div className="cs-effects">{(Object.keys(relationships) as (keyof typeof relationships)[]).map(id => {
      const impact = event.relationships[id]
      return <div key={id} data-relationship={id}><div><strong>{relationships[id]}</strong><Severity value={impact.severity}/></div><p>{impact.detail}</p></div>
    })}</div>
  </section>
}
