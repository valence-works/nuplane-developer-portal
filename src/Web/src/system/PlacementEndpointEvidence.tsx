import { useEffect, useState } from 'react'
import { request } from '../api'
import { HealthSignal, SignalMotionControl, useSignalMotion } from '../design/HealthSignals'
import { StatusBadge } from '../design/Primitives'
import type { WorkspaceLocation } from '../workspace/navigation'
import { WorkspaceLink } from '../workspace/WorkspaceShell'
import type { Binding, BusinessNode } from './businessGraph'
import type { MapGraph, Navigate, SelectedResource } from './operationsSelection'

const labels = {
  Responding: 'HTTP responding',
  Degraded: 'Degraded HTTP dependency',
  ExpectedStop: 'Expected stop',
  Stale: 'Stale',
  Unknown: 'Unknown',
  Unavailable: 'Unavailable',
} as const

type Sample = {
  environment: string; application: string; monitor: string; execution: string
  state: keyof typeof labels; observedAt?: string; httpStatus?: number
}
export type ObservedRelationship = { edge: Binding; source: BusinessNode; target: BusinessNode }

export function observedRelationship(graph: MapGraph | undefined, selection: SelectedResource | undefined): ObservedRelationship | undefined {
  if (!selection?.environment || !graph) return
  const placement = selection.realization?.key
  if (!placement && selection.selected.kind !== 'environment') return
  const edges = graph.bindings.filter(edge => edge.label === 'Observes' && (!placement || edge.source === placement || edge.target === placement))
  if (edges.length !== 1) return
  const [edge] = edges
  const source = graph.nodes.get(edge.source), target = graph.nodes.get(edge.target)
  if (source?.placement?.monitoringExecutionId && target?.placement?.environment?.id === selection.environment.id)
    return { edge, source, target }
}

export function usePlacementEndpoint(organization: string, relationship?: ObservedRelationship, refreshed?: string) {
  const environment = relationship?.target.placement?.environment?.id
  const monitor = relationship?.source.id, application = relationship?.target.id
  const execution = relationship?.source.placement?.monitoringExecutionId
  const path = environment && monitor
    ? '/api/orgs/' + organization + '/system/monitoring/environments/' + environment + '/observations/' + monitor : undefined
  const key = JSON.stringify([path, application, execution, refreshed])
  const [result, setResult] = useState<{ key: string; sample?: Sample }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      try {
        const sample = await request<Sample>(path!, { signal: controller.signal })
        if (!controller.signal.aborted) setResult({ key, sample: sample.environment === environment && sample.monitor === monitor
          && sample.application === application && sample.execution === execution ? sample : undefined })
      } catch {
        if (!controller.signal.aborted) setResult({ key })
      }
      if (!controller.signal.aborted) timer = setTimeout(read, 10000)
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [path, key, environment, monitor, application, execution])
  return result?.key === key ? { state: result.sample?.state ?? 'Unavailable' as const, sample: result.sample } : undefined
}
type EndpointRead = ReturnType<typeof usePlacementEndpoint>

export function PlacementEndpointEvidence({ relationship, read, motion, route, navigate, destination, inspect }: {
  relationship: ObservedRelationship; read: EndpointRead; motion: ReturnType<typeof useSignalMotion>
  route: WorkspaceLocation; navigate: Navigate; destination: (node: BusinessNode) => WorkspaceLocation; inspect: Navigate
}) {
  const { source, target } = relationship
  const sample = read?.sample, state = read?.state
  return <section className="pb-panel bm-layer bm-observed" aria-label="Observed HTTP relationship">
    <h2>Observed HTTP relationship</h2>
    <p><strong>{source.name}</strong> observes <WorkspaceLink route={destination(target)} navigate={inspect}>{target.name}</WorkspaceLink>.</p>
    <div className="bm-observed-state" data-observation={state} role="status">
      {state === 'Degraded' && <HealthSignal kind="smoke"/>}
      {state ? <StatusBadge tone={state === 'Degraded' ? 'warning' : 'neutral'}>{labels[state]}</StatusBadge>
        : <span>Reading endpoint evidence…</span>}
      {sample?.httpStatus != null && <span>HTTP {sample.httpStatus}</span>}
    </div>
    {state === 'Degraded' && <p>Dependency impact on the monitored HTTP path.</p>}
    {sample?.observedAt && <p>{state === 'Stale' ? 'Last observed by the HTTP history monitor'
      : state === 'ExpectedStop' ? 'Local Berth observation' : 'HTTP history monitor'} ·{' '}
      <time dateTime={sample.observedAt}>{new Date(sample.observedAt).toISOString().replace('T', ' ').replace('Z', ' UTC')}</time></p>}
    {sample && <WorkspaceLink className="project-text-link" route={{ ...route, view:'deployment-preview', project:target.projectId,
      preview:{ environment:sample.environment, execution:sample.execution } }} navigate={next => {
        document.getElementById('workspace-main')?.focus({ preventScroll: true })
        navigate(next)
      }}>Inspect monitoring execution</WorkspaceLink>}
    <SignalMotionControl motion={motion} label="Animate endpoint signals"/>
  </section>
}
