import { useEffect, useMemo, useState } from 'react'
import { artwork } from '../harborArt'
import { BerthArtwork, phaseLabels, type BerthObservation } from '../BerthArtwork'
import { buildDistrict, extendQuay, initialDistrict, restoreDistrict, tileCorners, MAX_QUAY_BAYS } from './scene'
import { coastalOffsets, DistrictMaterials, SeaEdge, TerrainTile } from './Terrain'
import cottage from './art/harbor-house.webp'
import cypress from './art/cypress.webp'
import olive from './art/olive-planter.webp'
import rocks from './art/coastal-rocks.webp'
import flowers from './art/flowering-verge.webp'
import './district.css'

type District = ReturnType<typeof buildDistrict>
type Facility = District['facilities'][number]
type Decoration = District['props'][number]
type Zoom = 'overview' | 'district' | 'facility'
type Rect = { x:number; y:number; width:number; height:number }
type Project = { id:string; name:string }
const planOnly: BerthObservation = { phase:'empty', occupied:false }
const unknown: BerthObservation = { phase:'unknown', occupied:null }

function readLayout(key:string) {
  try {
    const saved=localStorage.getItem(key)
    return saved ? restoreDistrict(JSON.parse(saved)) : initialDistrict()
  } catch { return initialDistrict() }
}

function facilityName(facility:Facility, project:Project) {
  if (facility.kind==='workshop') return project.name
  if (facility.kind==='yard') return 'Cargo Yard'
  return facility.planned ? 'Berth '+(Number(facility.id.split('-')[1])+1) : 'Service Berth'
}

function facilitySize(facility:Facility) {
  const img=artwork[facility.kind]
  const width=(facility.width+facility.depth)*32*(facility.kind==='workshop'?.81:facility.kind==='yard'?.79:.94)
  return { width, height:width*img.height/img.width }
}

function camera(scene:District, zoom:Zoom, selected:Facility):Rect {
  const b=scene.bounds
  if (zoom==='overview') return {x:b.x-b.width*.1,y:b.y-b.height*.08,width:b.width*1.2,height:b.height*1.16}
  if (zoom==='facility') {
    const {width,height}=facilitySize(selected), {x,y}=selected.anchor
    return {x:x-width*1.28,y:y-height*1.34,width:width*2.56,height:height*1.85}
  }
  const ground=scene.cells.filter(cell=>cell.material!=='water').flatMap(tileCorners)
  const roofs=scene.facilities.map(f=>({x:f.anchor.x,y:f.anchor.y-facilitySize(f).height}))
  const treetops=scene.props.map(p=>({x:p.anchor.x,y:p.anchor.y-(p.kind==='cottage'?103:p.kind==='cypress'?68:51)}))
  const all=[...ground,...roofs,...treetops]
  const x=Math.min(...all.map(p=>p.x))-52, y=Math.min(...all.map(p=>p.y))-38
  return {x,y,width:Math.max(...all.map(p=>p.x))-x+52,height:Math.max(...all.map(p=>p.y))-y+48}
}

function FacilityDrawing({facility, project, observed, selected, focused, onSelect}:{
  facility:Facility; project:Project; observed:BerthObservation; selected:boolean; focused:boolean; onSelect:()=>void
}) {
  const {width,height}=facilitySize(facility)
  const {x,y}=facility.anchor
  const name=facilityName(facility,project)
  const img=artwork[facility.kind]
  const state=facility.kind==='berth' ? facility.planned ? 'Study placement' : phaseLabels[observed.phase] : facility.kind==='workshop' ? 'Project' : 'Registry site'
  return <g data-placement={facility.id}>
    <ellipse cx={x+width*.035} cy={y-width*.096} rx={width*.39} ry={width*.097} fill="#493e29" opacity=".23"/>
    <foreignObject x={x-width/2} y={y-height} width={width} height={height} overflow="visible">
      <button type="button" className={'district-facility district-'+facility.kind} aria-label={name+', '+state}
        aria-pressed={selected} onClick={onSelect}>
        {facility.kind==='berth' ? <BerthArtwork {...(facility.planned ? planOnly : observed)}/> :
          <img src={img.src} width={img.width} height={img.height} alt="" draggable={false}/>}
      </button>
    </foreignObject>
    {selected && focused && <g aria-hidden="true" pointerEvents="none"><path d={'M '+(x-8)+' '+(y+3)+' l 8 4 8 -4'} fill="none" stroke="#ffefb6" strokeWidth="2.4"/></g>}
  </g>
}

const scenery = {
  cottage: {src:cottage,w:95,h:114,ax:.54,ay:.85},
  olive: {src:olive,w:72,h:73,ax:.48,ay:.86},
  cypress: {src:cypress,w:28,h:87,ax:.49,ay:.95},
  flower: {src:flowers,w:54,h:28,ax:.51,ay:.78},
  rock: {src:rocks,w:67,h:38,ax:.52,ay:.72},
}

function DecorationDrawing({prop}: {prop:Decoration}) {
  const {x,y}=prop.anchor
  if(prop.kind==='mooring') return <g transform={'translate('+x+' '+y+')'}>
    <ellipse rx="4" ry="1.6" fill="#534d3d"/><path d="M-2 0 L-2 -4 Q0 -6 2 -4 L2 0" fill="#5b594b"/><ellipse cy="-4" rx="3.3" ry="1.4" fill="#97886b"/>
  </g>
  const art=scenery[prop.kind]
  return <g pointerEvents="none"><ellipse cx={x+art.w*.06} cy={y-2} rx={art.w*.33} ry={art.w*.085} fill="#4a4328" opacity=".20"/>
    <image href={art.src} x={x-art.w*art.ax} y={y-art.h*art.ay} width={art.w} height={art.h}/></g>
}

function SurveyMarker({facility, count, project, observed, onSelect}:{
  facility:Facility; count:number; project:Project; observed:BerthObservation; onSelect:()=>void
}) {
  const {x,y}=facility.anchor
  const label=facility.kind==='berth' ? 'Waterfront · '+count+(count===1?' bay':' bays') :
    facility.kind==='workshop' ? project.name : 'Cargo Yard'
  return <foreignObject x={x-76} y={y-44} width="152" height="45">
    <button className="district-survey-pin" onClick={onSelect} aria-label={'Inspect '+label}>
      <span>{label}</span>{facility.kind==='berth' && <small>{phaseLabels[observed.phase]}</small>}
    </button>
  </foreignObject>
}

export default function ConstructionStudy({project, layoutScope, berth, image, published, registry, onWorkbench, onRegistry, onRuntime}:{
  project:Project; layoutScope:string; berth?:BerthObservation; image?:string; published?:number; registry?:string|null
  onWorkbench:()=>void; onRegistry:()=>void; onRuntime:()=>void
}) {
  const key='packboat.construction.v1.'+layoutScope
  const [layout,setLayout]=useState(()=>readLayout(key))
  const [storageError,setStorageError]=useState(false)
  const [selectedId,select]=useState('berth-0')
  const [zoom,setZoom]=useState<Zoom>('district')
  const scene=useMemo(()=>buildDistrict(layout),[layout])
  const cells=useMemo(()=>new Map(scene.cells.map(cell=>[cell.x+','+cell.y,cell])),[scene])
  const offsets=useMemo(()=>coastalOffsets(cells),[cells])
  const land=useMemo(()=>scene.cells.filter(cell=>cell.material!=='water').sort((a,b)=>a.x+a.y-b.x-b.y || a.y-b.y),[scene])
  const selected=scene.facilities.find(entry=>entry.id===selectedId) ?? scene.facilities[0]
  const active=berth ?? unknown
  const view=useMemo(()=>camera(scene,zoom,selected),[scene,zoom,selected])
  const detailed=zoom!=='overview'

  useEffect(()=>{
    function sync(event:StorageEvent) { if(event.key===key || event.key===null) setLayout(readLayout(key)) }
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[key])

  function changeBays(grow:boolean) {
    const current=storageError ? layout : readLayout(key)
    const next=grow ? extendQuay(current) : restoreDistrict({...current,quayBays:Math.max(1,current.quayBays-1)})
    try { localStorage.setItem(key,JSON.stringify(next)); setStorageError(false) } catch { setStorageError(true) }
    setLayout(next)
    select('berth-'+(next.quayBays-1))
    setZoom('district')
  }

  const layers=useMemo(()=>[
    ...land.map(tile=>({key:'tile-'+tile.x+'-'+tile.y, depth:tile.x+tile.y+2, priority:0, tile})),
    ...scene.facilities.map(f=>({key:f.id, depth:f.x+f.width+f.y+f.depth, priority:1, facility:f})),
    ...scene.props.map(p=>({key:p.id, depth:p.x+p.y, priority:1, prop:p})),
  ].sort((a,b)=>a.depth-b.depth || a.priority-b.priority || a.key.localeCompare(b.key)),[land,scene])
  const status=selected.kind==='berth' ? selected.planned ? 'Unassigned study placement' : phaseLabels[active.phase] :
    selected.kind==='yard' ? registry ?? 'Registry unconfirmed' : project.name

  return <section className="district-study" aria-label="Modular district construction study">
    <div className="world-toolbar district-toolbar">
      <div><p className="ahr-eyebrow">Artisan Harbor · Construction study</p><h1>Olive Quay</h1></div>
      <div className="district-tools">
        <label>Map scale<select aria-label="Map scale" value={zoom} onChange={event=>setZoom(event.target.value as Zoom)}>
          <option value="overview">Coastal overview</option><option value="district">District</option><option value="facility">Facility detail</option>
        </select></label>
        <label>Facility<select aria-label="District facility" value={selected.id} onChange={event=>{select(event.target.value);setZoom('facility')}}>
          {scene.facilities.map(item=><option key={item.id} value={item.id}>{facilityName(item,project)}</option>)}
        </select></label>
      </div>
    </div>
    <div className="district-camera" data-lod={zoom}>
      <svg className="district-render" viewBox={[view.x,view.y,view.width,view.height].join(' ')} role="group" aria-label="Olive Quay isometric map">
        <DistrictMaterials/>
        <rect x="-10000" y="-10000" width="30000" height="30000" fill={detailed?'url(#district-sea)':'#49909a'}/>
        <rect x="-10000" y="-10000" width="30000" height="30000" fill="url(#district-sea-depth)" pointerEvents="none"/>

        {land.filter(cell=>cell.coast.length>0).map(cell=><SeaEdge key={cell.x+','+cell.y} tile={cell} edges={cell.coast} offsets={offsets}/>)}
        {layers.map(item=>{
          if ('tile' in item) return <TerrainTile key={item.key} tile={item.tile} offsets={offsets}
            neighbors={(dx,dy)=>cells.get((item.tile.x+dx)+','+(item.tile.y+dy))} routes={item.tile.roads} stairs={item.tile.stairs} detailed={detailed}/>
          if ('facility' in item) return detailed && <FacilityDrawing key={item.key} facility={item.facility} project={project}
            observed={active} selected={selected.id===item.key} focused={zoom==='facility'} onSelect={()=>select(item.key)}/>
          return (detailed || item.prop.kind==='cottage') && <DecorationDrawing key={item.key} prop={item.prop}/>
        })}
        {zoom==='overview' && scene.facilities.filter(f=>!f.planned).map(f=><SurveyMarker key={f.id} facility={f} count={layout.quayBays}
          project={project} observed={active} onSelect={()=>{select(f.id);setZoom('facility')}}/>)}
        {zoom==='overview' && <g className="district-survey" aria-hidden="true">
          <text x={scene.bounds.x+scene.bounds.width*.35} y={scene.bounds.y+scene.bounds.height*.9}>OLIVE QUAY</text>
        </g>}
      </svg>
    </div>
    <div className="district-bottom">
      <section className="district-selection" aria-label="Construction facility inspector" aria-live="polite">
        <p className="ahr-eyebrow">{selected.kind==='workshop'?'Project Workshop':selected.kind==='yard'?'Image inventory':selected.planned?'Berth footprint':'Container runtime'}</p>
        <h2>{facilityName(selected,project)}</h2>
        <p>{status}</p>
        {selected.kind==='berth' && !selected.planned && image && <code>{image}</code>}
        {selected.kind==='yard' && published!==undefined && <p>{published} published image digest{published===1?'':'s'}</p>}
        <div className="world-actions">
          {zoom!=='facility' && <button onClick={()=>setZoom('facility')}>Focus facility</button>}
          {selected.kind==='workshop' && <button onClick={onWorkbench}>Open workbench</button>}
          {selected.kind==='yard' && registry && <button onClick={onRegistry}>Open releases</button>}
          {selected.kind==='berth' && !selected.planned && <button onClick={onRuntime}>Open Release Workshop</button>}
        </div>
      </section>
      <section className="district-growth" aria-label="Waterfront layout">
        <p className="ahr-eyebrow">Waterfront layout</p>
        <h2>{layout.quayBays} quay {layout.quayBays===1?'bay':'bays'}</h2>
        <p>{storageError?'Layout is available for this visit.':'Study layout saved in this browser.'}</p>
        <div className="world-actions"><button className="district-extend" disabled={layout.quayBays>=MAX_QUAY_BAYS} onClick={()=>changeBays(true)}>Extend quay</button>
          {layout.quayBays>1 && <button onClick={()=>changeBays(false)}>Remove last extension</button>}</div>
      </section>
    </div>
  </section>
}
