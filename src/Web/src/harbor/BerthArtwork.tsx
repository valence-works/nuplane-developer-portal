import { artwork } from './harborArt'

export type BerthPhase = 'empty' | 'pulling' | 'creating' | 'starting' | 'running' | 'stopping' | 'stopped' | 'failed' | 'unknown'
  | 'created' | 'paused' | 'restarting' | 'removing' | 'exited' | 'dead' | 'unavailable'
export type BerthObservation = { phase: BerthPhase; occupied: boolean | null }

export const phaseLabels: Record<BerthPhase, string> = {
  empty: 'Empty', pulling: 'Pulling image', creating: 'Creating', starting: 'Starting',
  running: 'Running', stopping: 'Stopping', stopped: 'Stopped', failed: 'Failed', unknown: 'Unknown',
  created: 'Created', paused: 'Paused', restarting: 'Restarting', removing: 'Removing',
  exited: 'Exited', dead: 'Dead', unavailable: 'Target unavailable',
}

export function BerthArtwork({ phase, occupied }: BerthObservation) {
  const active = ['pulling', 'creating', 'starting', 'stopping', 'restarting', 'removing'].includes(phase)
  const running = occupied === true && phase === 'running'
  return <span className="ahr-berth" data-phase={phase} aria-hidden="true">
    <img src={artwork.berth.src} width={600} height={397} alt="" draggable={false} />
    {occupied === true && <img className="ahr-container" src={artwork.container.src} alt="" draggable={false} />}
    {phase === 'pulling' && occupied !== true && <span className="ahr-delivery">
      <img src={artwork.container.src} alt="" draggable={false} />
    </span>}
    {running && <><i className="ahr-power-lead" /><i className="ahr-fan" /></>}
    {(running || active) && <i className="ahr-beacon" data-active={active} />}
    {(phase === 'unknown' || phase === 'unavailable') && <i className="ahr-alert" data-stale>?</i>}
    {(phase === 'failed' || phase === 'dead' || phase === 'exited') && <i className="ahr-alert">!</i>}
  </span>
}

export const stateStudies: { observation: BerthObservation; caption: string }[] = [
  { observation: { phase: 'empty', occupied: false }, caption: 'Vacancy observed. The hook is parked.' },
  { observation: { phase: 'pulling', occupied: false }, caption: 'The runner is pulling the digest. The slot is vacant.' },
  { observation: { phase: 'creating', occupied: false }, caption: 'Creation requested. No container observed yet.' },
  { observation: { phase: 'starting', occupied: true }, caption: 'Container identified. Start is in progress.' },
  { observation: { phase: 'running', occupied: true }, caption: 'Power connected. App readiness requires its own check.' },
  { observation: { phase: 'stopping', occupied: true }, caption: 'Stop in progress. The container stays on the pad.' },
  { observation: { phase: 'stopped', occupied: true }, caption: 'Container retained. Cabinet and fan are idle.' },
  { observation: { phase: 'failed', occupied: false }, caption: 'Pull failed before creation. The alert stays on the Berth.' },
  { observation: { phase: 'unknown', occupied: true }, caption: 'Connection lost. The last observed container stays visible.' },
]
