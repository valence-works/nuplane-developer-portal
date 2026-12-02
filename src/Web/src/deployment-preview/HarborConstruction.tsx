import { memo, useId, type CSSProperties } from 'react'
import { entityArt, worldArt, type WorldArtKey } from '../design/art/art'
import { buildDistrict, cellKey, projectGrid, type DistrictFacility, type Point } from '../harbor/district/scene'
import { coastalOffsets, DistrictMaterials, SeaEdge, TerrainTile } from '../harbor/district/Terrain'
import './HarborConstruction.css'

// A fixed study of the Harbor's standard terraces. No organization layout or runtime observations are read here.
const district = buildDistrict()
const cells = new Map(district.cells.map(tile => [cellKey(tile.x, tile.y), tile]))
const offsets = coastalOffsets(cells)
const land = district.cells.filter(tile => tile.material !== 'water').sort((a, b) => a.x + a.y - b.x - b.y || a.y - b.y)
const applicationLot = district.facilities.find(site => site.id === 'workshop')!
const monitorLot = district.facilities.find(site => site.id === 'yard')!
const camera = { x: -350, y: -86, width: 760, height: 552 }
const viewBox = [camera.x, camera.y, camera.width, camera.height].join(' ')
const decorations = {
  cottage: ['house', 91], olive: ['olive', 60], cypress: ['cypress', 24], flower: ['flowers', 40],
  cat: ['cat', 17], fountain: ['fountain', 61], bench: ['bench', 40], mooring: ['bollard', 22],
} as const
const propLayers = district.props.flatMap(prop => {
  if (prop.kind === 'rock') return []
  const [art, width] = decorations[prop.kind]
  return [{ id: prop.id, depth: prop.x + prop.y, art, width, anchor: prop.anchor }]
})

function points(vertices: Point[]) {
  return vertices.map(p => p.x + ',' + p.y).join(' ')
}
function foundation(site: DistrictFacility) {
  const { x, y, width, depth, elevation } = site
  return points([[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]]
    .map(([u, v]) => projectGrid(u, v, elevation)))
}
function center(site: DistrictFacility) {
  return projectGrid(site.x + site.width / 2, site.y + site.depth / 2, site.elevation)
}
// The proposed direction follows the promenade and the hill stairs, ending at the application door.
const street = [
  monitorLot.door, monitorLot.access, { x: 8, y: 10 }, { x: 8, y: 8 }, { x: 8, y: 7 }, { x: 7, y: 7 },
  { x: 6, y: 7 }, applicationLot.access, applicationLot.door,
].map(p => projectGrid(p.x + .5, p.y + .5, cells.get(cellKey(p.x, p.y))!.elevation))
const connection = points(street)
// Short arrows remain visible on both sides of the stairs, even when the map pins cover a door.
const arrows = [1, 6].map(index => {
  const from = street[index], to = street[index + 1]
  return `translate(${(from.x + to.x) / 2} ${(from.y + to.y) / 2}) rotate(${Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI})`
})

function Sprite({ art, width, anchor, socket }: { art: WorldArtKey; width: number; anchor: Point; socket?: readonly [number, number] }) {
  const asset = worldArt[art]
  const height = width * asset.height / asset.width
  const [u, v] = socket ?? asset.anchor
  return <image href={asset.src} x={anchor.x - width * u} y={anchor.y - height * v} width={width} height={height}/>
}

const Ground = memo(function Ground() {
  const { landing, boat } = district.jetty
  return <>
    <DistrictMaterials/>
    <rect {...camera} fill="url(#district-sea)"/>
    <rect {...camera} fill="url(#district-sea-depth)"/>
    {land.filter(tile => tile.coast.length).map(tile => <SeaEdge key={cellKey(tile.x, tile.y)} tile={tile} edges={tile.coast} offsets={offsets}/>)}
    {land.map(tile => <TerrainTile key={cellKey(tile.x, tile.y)} tile={tile} offsets={offsets} routes={tile.roads} stairs={tile.stairs} detailed
      neighbors={(dx, dy) => cells.get(cellKey(tile.x + dx, tile.y + dy))}/>)}
    <Sprite art="pier" width={128} anchor={projectGrid(landing.x, landing.y, 1)} socket={worldArt.pier.connections.far}/>
    <Sprite art="boat" width={63} anchor={projectGrid(boat.x, boat.y)}/>
  </>
})

const scenery = [
  ...propLayers.map(prop => ({ depth: prop.depth, id: prop.id, decoration: <Sprite key={prop.id} art={prop.art} width={prop.width} anchor={prop.anchor}/> })),
  ...[applicationLot, monitorLot].map(site => ({ depth: site.x + site.y + site.width + site.depth, id: site.id, decoration: null })),
].sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id))

type Props = { preview: { application: { name: string }; environment: { name: string }; monitor: { name: string } | null }; completed?: string[]; selectedStep: string; onSelectStep: (id: string) => void }
type Pin = { id: string; name: string; role: string; location: Point; proposed: boolean }

export function HarborConstruction({ preview, completed = [], selectedStep, onSelectStep }: Props) {
  const arrow = useId()
  const bindingDescription = useId()
  const reuse = preview.monitor !== null
  const installed = reuse || completed.includes('monitor')
  const history = completed.includes('history')
  const connected = completed.includes('connect')
  const pins: Pin[] = [
    { id: 'application', name: preview.application.name, role: 'Existing application', location: { x: -104, y: 150 }, proposed: false },
    ...(reuse ? [] : [{ id: 'data', name: 'Retained storage', role: history ? 'Created volume' : 'Proposed data', location: { x: 271, y: 359 }, proposed: !history }]),
    { id: 'monitor', name: preview.monitor?.name ?? 'HTTP monitor', role: reuse ? 'Existing monitor' : installed ? 'Deployed monitor' : 'Proposed service', location: { x: 92, y: 385 }, proposed: !installed },
    { id: 'binding', name: 'HTTP binding', role: connected ? 'Configured connection' : 'Proposed connection', location: { x: -125, y: 296 }, proposed: !connected },
  ]
  const picked = (id: string) => selectedStep === id || undefined
  return <figure className="hc-study" aria-label="Harbor construction preview">
    <figcaption className="hc-heading"><span>{connected ? 'Connected monitoring' : 'Construction study'}</span><strong>{preview.environment.name}</strong></figcaption>
    <div className="hc-chart">
      <p className="hc-reading" id={bindingDescription}>{preview.monitor?.name ?? 'The HTTP monitor'} {connected ? 'checks' : 'would check'} the HTTP endpoint of {preview.application.name} in {preview.environment.name}.</p>
      <svg viewBox={viewBox} aria-hidden="true" focusable="false" className="hc-map">
        <defs><marker id={arrow} viewBox="0 0 14 12" refX="10" refY="6" markerWidth="15" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto">
          <path d="M1 1 12 6 1 11 4 6Z" fill="#caf9ff" stroke="#154666" strokeWidth="1.5"/>
        </marker></defs>
        <Ground/>
        <g className="hc-footprints">
          {[applicationLot, monitorLot].map(site => <polygon key={site.id} points={foundation(site)}
            data-proposed={site === monitorLot && !installed || undefined} data-selected={picked(site === monitorLot ? 'monitor' : 'application')}/>)}
        </g>
        <g className="hc-line" data-connected={connected || undefined} data-selected={picked('binding')} onClick={() => onSelectStep('binding')}>
          <polyline className="hc-line-hit" points={connection}/>
          <polyline className="hc-line-edge" points={connection}/><polyline className="hc-line-dash" points={connection} markerEnd={'url(#' + arrow + ')'}/>
          {arrows.map(transform => <path key={transform} className="hc-direction" transform={transform} d="M-5-6 4 0-5 6" />)}
        </g>
        {scenery.map(({ id, decoration }) => {
          if (decoration) return decoration
          const isMonitor = id === monitorLot.id
          const step = isMonitor ? 'monitor' : 'application'
          return <g key={id} className="hc-building" data-proposed={isMonitor && !installed || undefined} data-selected={picked(step)} onClick={() => onSelectStep(step)}>
            <Sprite art={isMonitor ? 'runner' : 'workshop'} anchor={center(isMonitor ? monitorLot : applicationLot)} width={isMonitor ? 166 : 206}/>
          </g>
        })}
        {!reuse && <g className="hc-storage" data-selected={picked('data')} onClick={() => onSelectStep('data')}>
          <path d="m169 312 34-17 33 17-34 18z"/><image href={entityArt.storage.src} x={182} y={277} width={42} height={37}/>
        </g>}
      </svg>
      <div className="hc-pins">
        {pins.map(pin => <button key={pin.id} type="button" className="hc-pin" data-step={pin.id}
          aria-pressed={selectedStep === pin.id} aria-describedby={pin.id === 'binding' ? bindingDescription : undefined}
          title={pin.role + ' · ' + pin.name} data-proposed={pin.proposed || undefined} onClick={() => onSelectStep(pin.id)}
          style={{ '--hc-x': (pin.location.x - camera.x) / camera.width * 100 + '%', '--hc-y': (pin.location.y - camera.y) / camera.height * 100 + '%' } as CSSProperties}>
          <span>{pin.role}</span><strong>{pin.name}</strong>
        </button>)}
      </div>
    </div>
    <div className="hc-legend"><span><i className="hc-existing"/>Existing placement</span>{!connected && <span><i className="hc-proposal"/>Proposed change</span>}</div>
  </figure>
}
