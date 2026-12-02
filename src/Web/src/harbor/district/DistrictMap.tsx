import { useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { dragCargoImage, imageDragType } from '../../builds/WorkshopCargo'
import { worldArt, type WorldArtKey } from '../../design/art/art'
import { BerthArtwork, type BerthObservation } from '../BerthArtwork'
import { coastalOffsets, DistrictMaterials, SeaEdge, TerrainTile } from './Terrain'
import { projectGrid, tileCorners, type Direction, type DistrictFacility, type DistrictProp, type DistrictScene, type Point } from './scene'

export type MapSite = { placement: DistrictFacility; title: string; label: string; description: string; projectId?: string; artwork?: WorldArtKey; recordedSeverity?: string }
export const scales = [65, 100, 145, 210] as const
const vacant: BerthObservation = { phase: 'empty', occupied: false }
const unknown: BerthObservation = { phase: 'unknown', occupied: null }
const decorations = { cottage: 'house', olive: 'olive', cypress: 'cypress', flower: 'flowers', cat: 'cat', fountain: 'fountain', bench: 'bench', mooring: 'bollard' } as const
const propWidths = { cottage: 99, olive: 60, cypress: 24, flower: 40, cat: 17, fountain: 61, bench: 40, mooring: 22 } as const

function artFor(site: MapSite) {
  return worldArt[site.artwork ?? (site.placement.id === 'secondWorkshop' ? 'secondWorkshop' : site.placement.kind)]
}
function footprintCenter(facility: DistrictFacility) {
  return projectGrid(facility.x + facility.width / 2, facility.y + facility.depth / 2, facility.elevation)
}
function geometry(site: MapSite) {
  const f = site.placement
  const asset = artFor(site)
  const width = (f.width + f.depth) * 32 * (f.kind === 'berth' ? 1 : .97)
  const height = width * asset.height / asset.width
  const center = footprintCenter(f)
  return { x: center.x - width * asset.anchor[0], y: center.y - height * asset.anchor[1], width, height, center }
}
function Decoration({ prop }: { prop: DistrictProp }) {
  const { x, y } = prop.anchor
  if (prop.kind === 'rock') return <g transform={`translate(${x} ${y})`}><path d="m-15 2 4-8 9-4 9 2 5 7-5 4-15 1z" fill="#77765c"/><path d="m-11-6 9-4 9 2-1 4-13 2z" fill="#aaa584"/><path d="m4 5 3-5 7-1 5 3-6 5z" fill="#929178"/></g>
  const art = worldArt[decorations[prop.kind]]
  const width = propWidths[prop.kind] * (prop.kind === 'cottage' && prop.id.endsWith('loft') ? .82 : 1)
  const height = width * art.height / art.width
  const tint = prop.kind === 'cottage' && (prop.id.endsWith('loft') ? 'saturate(.58) hue-rotate(25deg)' : prop.id.endsWith('porch') ? 'saturate(.78) hue-rotate(-12deg)' : undefined)
  const mirrored = prop.kind === 'cottage' && prop.rotation === 'W'
  return <g data-prop={prop.kind} pointerEvents="none" transform={mirrored ? `translate(${2 * x} 0) scale(-1 1)` : undefined}><ellipse cx={x + width * .07} cy={y + 1} rx={width * .34} ry={width * .085} fill="#403c2b" opacity=".21"/>
    <image href={art.src} style={{ filter: tint || undefined }} x={x - width * art.anchor[0]} y={y - height * art.anchor[1]} width={width} height={height}/></g>
}

export function DistrictMap({ scene, sites, selected, observed, hostedObserved, zoom, labels, pan, onPan, onSelect, dragDigest, onDropImage }: {
  scene: DistrictScene; sites: MapSite[]; selected?: MapSite; observed?: BerthObservation; hostedObserved?: BerthObservation; zoom: number; labels: boolean;
  dragDigest?: string; onDropImage?: (digest: string) => void; pan: Point; onPan: (value: Point) => void; onSelect: (id: string) => void
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  const [dimensions, setDimensions] = useState({ width: 900, height: 640 })
  const gesture = useRef<{ id: number; x: number; y: number; origin: Point } | undefined>(undefined)
  useLayoutEffect(() => {
    const element = wrapper.current!
    const resize = () => setDimensions({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight) })
    const observer = new ResizeObserver(resize)
    resize()
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const cells = useMemo(() => new Map(scene.cells.map(cell => [`${cell.x},${cell.y}`, cell])), [scene])
  const approaches = useMemo(() => {
    const connections = new Map<string, Direction[]>()
    function connect(street: Point, door: Point) {
      const key = `${street.x},${street.y}`
      const edge = door.x < street.x ? 'W' : door.x > street.x ? 'E' : door.y < street.y ? 'N' : 'S'
      connections.set(key, [...(connections.get(key) ?? []), edge])
    }
    for (const { placement } of sites) connect(placement.access, placement.door)
    for (const prop of scene.props) if (prop.access) connect(prop.access, { x: Math.floor(prop.x), y: Math.floor(prop.y) })
    const shore = { x: Math.floor(scene.jetty.landing.x), y: scene.jetty.landing.y - 1 }
    connect(shore, { ...shore, y: shore.y + 1 })
    return connections
  }, [scene, sites])
  const offsets = useMemo(() => coastalOffsets(cells), [cells])
  const land = useMemo(() => scene.cells.filter(tile => tile.material !== 'water'), [scene])
  const groundOrder = useMemo(() => [...land].sort((a, b) => a.x + a.y - b.x - b.y || a.y - b.y), [land])
  const layers = useMemo(() => [
    ...sites.map(site => ({ key: site.placement.id, depth: site.placement.x + site.placement.width + site.placement.y + site.placement.depth, site })),
    ...scene.props.map(prop => ({ key: prop.id, depth: prop.x + prop.y, prop })),
  ].sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key)), [sites, scene])
  const landing = projectGrid(scene.jetty.landing.x, scene.jetty.landing.y, 1)
  const boat = projectGrid(scene.jetty.boat.x, scene.jetty.boat.y)
  const pierWidth = 128, pierHeight = pierWidth * worldArt.pier.height / worldArt.pier.width
  const boatWidth = 63, boatHeight = boatWidth * worldArt.boat.height / worldArt.boat.width

  const ground = useMemo(() => {
    const points = land.filter(tile => tile.y >= -2).flatMap(tileCorners)
    const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x))
    const top = Math.min(...points.map(p => p.y)) - 74, bottom = Math.max(...points.map(p => p.y)) + 48
    return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top }
  }, [land])
  // Fit both dimensions for an overview. At district scale the hillside fills the field;
  // zooming farther follows the selected footprint on the same projected grid.
  const fitWidth = zoom >= 100 && dimensions.width < 525 ? Math.max(525, dimensions.width) : dimensions.width
  const units = Math.max(ground.width / fitWidth, ground.height / dimensions.height) * 93 / zoom
  const focus = zoom > 100 && selected ? geometry(selected) : undefined
  const center = focus ? { x: focus.center.x, y: focus.center.y - focus.height * .25 } : { x: ground.x - (zoom === 100 ? 22 : 0), y: ground.y }
  const width = dimensions.width * units, height = dimensions.height * units
  const x = center.x + pan.x - width / 2, y = center.y + pan.y - height / 2

  function panTo(dx: number, dy: number) {
    onPan({ x: Math.max(-ground.width, Math.min(ground.width, dx)), y: Math.max(-ground.height, Math.min(ground.height, dy)) })
  }
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) return
    const directions: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }
    const step = directions[event.key]
    if (!step && event.key !== 'Home') return
    event.preventDefault()
    if (step) panTo(pan.x + step.x * 64 * units, pan.y + step.y * 64 * units)
    else onPan({ x: 0, y: 0 })
  }
  function start(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button')) return
    event.currentTarget.focus({ preventScroll: true })
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: pan }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function drag(event: PointerEvent<SVGSVGElement>) {
    const g = gesture.current
    if (g?.id === event.pointerId) panTo(g.origin.x - (event.clientX - g.x) * units, g.origin.y - (event.clientY - g.y) * units)
  }
  function cargoEvents(id: string) {
    if (id === 'yard' && dragDigest) return { draggable: true, onDragStart: (event: DragEvent) => dragCargoImage(event, dragDigest) }
    if (id !== 'berth-0' || !dragDigest) return {}
    return {
      onDragOver(event: DragEvent) {
        if (event.dataTransfer.types.includes(imageDragType)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }
      },
      onDrop(event: DragEvent) {
        if (!event.dataTransfer.types.includes(imageDragType)) return
        event.preventDefault()
        if (event.dataTransfer.getData(imageDragType) === dragDigest) onDropImage?.(dragDigest)
      },
    }
  }
  return <div ref={wrapper} className="harbor-viewport">
    <svg viewBox={`${x} ${y} ${width} ${height}`} className="harbor-mesh" role="group" aria-label="Artisan Harbor isometric map" aria-description="Use arrow keys to pan and Home to recenter." tabIndex={0}
      onKeyDown={keyboard} onPointerDown={start} onPointerMove={drag} onLostPointerCapture={() => { gesture.current = undefined }}>
      <DistrictMaterials/>
      <rect x={x-1} y={y-1} width={width+2} height={height+2} fill="url(#district-sea)"/>
      <rect x={x-1} y={y-1} width={width+2} height={height+2} fill="url(#district-sea-depth)"/>
      {land.filter(tile => tile.coast.length).map(tile => <SeaEdge key={`${tile.x},${tile.y}`} tile={tile} edges={tile.coast} offsets={offsets}/>)}
      {groundOrder.map(tile => <TerrainTile key={`${tile.x},${tile.y}`} tile={tile} offsets={offsets} routes={[...tile.roads, ...(approaches.get(`${tile.x},${tile.y}`) ?? [])]} stairs={tile.stairs} detailed
        neighbors={(dx, dy) => cells.get(`${tile.x + dx},${tile.y + dy}`)}/>)}
      <g aria-hidden="true" pointerEvents="none" data-scenery="public-jetty">
        <image href={worldArt.pier.src} x={landing.x-pierWidth*worldArt.pier.connections.far[0]} y={landing.y-pierHeight*worldArt.pier.connections.far[1]} width={pierWidth} height={pierHeight}/>
        <image href={worldArt.boat.src} x={boat.x-boatWidth*worldArt.boat.anchor[0]} y={boat.y-boatHeight*worldArt.boat.anchor[1]} width={boatWidth} height={boatHeight}/>
      </g>
      {layers.map(layer => {
        if ('prop' in layer) return <Decoration key={layer.key} prop={layer.prop}/>
        const site = layer.site, facility = site.placement, g = geometry(site)
        return <g key={layer.key} data-placement={facility.id}>
          <ellipse cx={g.center.x + g.width * .035} cy={g.center.y + 2} rx={g.width * .37} ry={g.width * .10} fill="#383830" opacity=".25"/>
          <foreignObject x={g.x} y={g.y} width={g.width} height={g.height}>
            <button type="button" className="harbor-landmark" data-site={facility.id} {...cargoEvents(facility.id)} data-project-id={site.projectId} aria-label={[site.title, site.description].filter(Boolean).join(', ')} aria-description={site.recordedSeverity} aria-pressed={selected?.placement.id === facility.id} onClick={() => onSelect(facility.id)}>
              {facility.kind === 'berth' ? <BerthArtwork {...(facility.planned ? vacant : facility.id === 'hosted-berth' ? hostedObserved ?? unknown : observed ?? unknown)}/> : <img alt="" src={artFor(site).src} draggable={false}/>}
            </button></foreignObject>
        </g>
      })}
      {labels && sites.map(site => {
        const g = geometry(site), isSelected = selected?.placement.id === site.placement.id
        return <g key={site.placement.id} transform={`translate(${g.center.x} ${g.y + g.height - 4}) scale(${units})`} aria-hidden="true">
          <foreignObject x="-89" y="-6" width="178" height={site.recordedSeverity ? 44 : 30} className="harbor-label-wrap"><button tabIndex={-1} type="button" data-selected={isSelected || undefined}
            className="harbor-label" {...cargoEvents(site.placement.id)} onClick={() => onSelect(site.placement.id)}>{site.label}{site.recordedSeverity && <span className="cs-map-impact" data-severity={site.recordedSeverity}>{site.recordedSeverity}</span>}</button></foreignObject></g>
      })}
    </svg>
  </div>
}
