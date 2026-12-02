import type { BerthRun } from '../builds/WorkshopCargo'
import type { BerthObservation, BerthPhase } from './BerthArtwork'

const phaseByStatus: Record<BerthRun['status'], BerthPhase> = {
  Pulling: 'pulling', Creating: 'creating', Created: 'created', Starting: 'starting', Running: 'running',
  Stopping: 'stopping', Stopped: 'stopped', Exited: 'exited', Failed: 'failed', Removing: 'removing',
  Removed: 'empty', Dead: 'dead', Paused: 'paused', Restarting: 'restarting', Unknown: 'unknown',
}

export function observeBerth(state: { enabled: boolean; run: BerthRun | null } | undefined, stale: boolean): BerthObservation | undefined {
  if (!state) return stale ? { phase: 'unavailable', occupied: null } : undefined
  if (!state.enabled) return { phase: 'unavailable', occupied: null }
  const { run } = state
  const occupied = Boolean(run?.containerId)
  if (stale) return { phase: 'unknown', occupied }
  return { phase: run ? phaseByStatus[run.status] ?? 'unknown' : 'empty', occupied }
}
