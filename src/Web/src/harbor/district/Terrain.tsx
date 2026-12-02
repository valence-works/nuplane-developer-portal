import { materials } from '../../design/art/art'
import { cellKey, projectGrid, type Direction as Edge, type DistrictCell as Ground } from './scene'

type Point = { x: number; y: number }
const directions: Record<Edge, readonly [number, number]> = { N: [0,-1], E: [1,0], S: [0,1], W: [-1,0] }
const corners = { N: [0,1], E: [1,2], S: [2,3], W: [3,0] } as const
const colors: Record<string,string> = { grass:'#919d60', shore:'#cfb57b', stone:'#d8c39b', road:'#d7c09a', quay:'#cfb68a', water:'#438f96' }
const points = (list: readonly Point[]) => list.map(p => p.x + ',' + p.y).join(' ')
function blend(a: Point, b: Point, t: number) { return { x: a.x+(b.x-a.x)*t, y: a.y+(b.y-a.y)*t } }
type CornerOffsets = ReadonlyMap<string,Point>

// Shore corners use the same displaced world vertex from both adjoining tiles. Quay
// sockets, paved streets and facility foundations retain their exact grid coordinates.
export function coastalOffsets(cells:ReadonlyMap<string,Ground>):CornerOffsets {
  const offsets=new Map<string,Point>()
  for(const tile of cells.values()) {
    if(!tile.coast.length || tile.material==='quay') continue
    for(const [x,y] of [[tile.x,tile.y],[tile.x+1,tile.y],[tile.x+1,tile.y+1],[tile.x,tile.y+1]]) {
      const key=cellKey(x,y)
      if(offsets.has(key)) continue
      const around=[[-1,-1],[0,-1],[-1,0],[0,0]].map(([dx,dy])=>cells.get(cellKey(x+dx,y+dy)))
      const land=around.filter((cell):cell is Ground=>Boolean(cell && cell.material!=='water'))
      if(!land.length || land.length===4 || land.some(cell=>cell.material!=='shore' && cell.material!=='grass')) continue
      const pool=land.length===3 ? around.filter((c):c is Ground=>c?.material==='water') : land
      const dx=pool.reduce((sum,c)=>sum+c.x+.5-x,0)/pool.length
      const dy=pool.reduce((sum,c)=>sum+c.y+.5-y,0)/pool.length
      offsets.set(key,{x:dx*.72+.06*Math.sin(x*11+y*7),y:dy*.72+.06*Math.sin(y*13+x*5)})
    }
  }
  return offsets
}
function cornersOf(tile: Ground, offsets:CornerOffsets, elevation=tile.elevation) {
  return [[tile.x,tile.y],[tile.x+1,tile.y],[tile.x+1,tile.y+1],[tile.x,tile.y+1]].map(([x,y])=>{
    const d=offsets.get(cellKey(x,y))
    return projectGrid(x+(d?.x ?? 0),y+(d?.y ?? 0),Math.max(0, elevation - (d ? .8 : 0)))
  })
}
function edgeOf(quad: Point[], edge: Edge) { return corners[edge].map(index => quad[index]) }

export function DistrictMaterials() {
  return <defs>
    <pattern id="district-sea" patternUnits="userSpaceOnUse" width="91" height="63">
      <rect width="91.4" height="63.4" fill="#227c87"/><image href={materials.water.src} width="91.4" height="63.4" preserveAspectRatio="none" opacity=".28"/>
    </pattern>
    {[{id:'paving',src:materials.paving.src,w:34,h:34}, {id:'grass',src:materials.grass.src,w:75,h:75}].map(m =>
      <pattern key={m.id} id={'district-'+m.id} patternUnits="userSpaceOnUse" width={m.w} height={m.h} patternTransform="matrix(.62 .31 -.62 .31 0 0)">
        <image href={m.src} width={m.w+.4} height={m.h+.4} preserveAspectRatio="none"/>
      </pattern>)}
    <pattern id="district-masonry" patternUnits="userSpaceOnUse" width="48" height="26">
      <image href={materials.quayStone.src} width="48.25" height="26.2" preserveAspectRatio="none"/>
    </pattern>
    <pattern id="district-sand" width="19" height="12" patternUnits="userSpaceOnUse"><path d="M2 5h1.7m7-3h1m1 8h2.3" fill="none" stroke="#967f52" strokeWidth="1" opacity=".55"/></pattern>
    <linearGradient id="district-sea-depth" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-210" y2="610">
      <stop stopColor="#20508a" stopOpacity=".44"/><stop offset=".55" stopColor="#007584" stopOpacity=".15"/><stop offset="1" stopColor="#07b5a5" stopOpacity=".28"/>
    </linearGradient>
    <pattern id="district-masonry-east" href="#district-masonry" patternTransform="skewY(-26.565)"/>
    <pattern id="district-masonry-south" href="#district-masonry" patternTransform="skewY(26.565)"/>
  </defs>
}

export function SeaEdge({tile, edges, offsets}: {tile:Ground; edges: readonly Edge[]; offsets:CornerOffsets}) {
  const sea = cornersOf(tile,offsets,0)
  return <g fill="none" strokeLinecap="round">{edges.map(edge => {
    const [a,b] = edgeOf(sea,edge)
    const chain = points([a,b])
    return <g key={edge}><polyline points={chain} stroke="#47bca9" strokeWidth="25" opacity=".23"/>
      <polyline points={chain} stroke="#76cfc0" strokeWidth="12" opacity=".35"/>
      <polyline points={chain} stroke="#bcf1d8" strokeWidth="2.3" opacity=".55"/></g>
  })}</g>
}

export function TerrainTile({tile, neighbors, routes, stairs, detailed, offsets}: {
  tile:Ground; neighbors: (dx:number,dy:number)=>Ground|undefined; routes: readonly Edge[]; stairs:readonly Edge[]; detailed:boolean; offsets:CornerOffsets
}) {
  const quad = cornersOf(tile,offsets)
  const center=blend(quad[0],quad[2],.5)
  const narrowRoad = tile.material === 'road'
  const planted = tile.material === 'grass' || narrowRoad
  const fill = planted ? colors.grass : colors[tile.material]
  const isQuay = tile.material === 'quay'
  // Each lane meets its neighbor at the edge midpoint. The same geometry also opens
  // the verge at a cottage threshold or facility door. Public courts keep their paving.
  const laneWidth = .29
  const laneShape = narrowRoad && [
    [[.5-laneWidth,.5-laneWidth],[.5+laneWidth,.5-laneWidth],[.5+laneWidth,.5+laneWidth],[.5-laneWidth,.5+laneWidth]],
    ...[...new Set(routes)].map(edge => {
      const [dx,dy] = directions[edge], u = dy * laneWidth, v = -dx * laneWidth
      return [[.5+u,.5+v],[.5+dx*.5+u,.5+dy*.5+v],[.5+dx*.5-u,.5+dy*.5-v],[.5-u,.5-v]]
    }),
  ].map(polygon => polygon.map(([u,v], i) => {
    const pos = blend(blend(quad[0],quad[1],u),blend(quad[3],quad[2],u),v)
    return (i ? 'L' : 'M') + pos.x + ' ' + pos.y
  }).join(' ') + 'Z').join(' ')
  const sandy = tile.material === 'shore' && tile.coast.length > 0
  const shoreline = sandy && tile.coast.flatMap(edge => edgeOf(quad, edge))
  const bank = shoreline && { x: shoreline.reduce((v,p) => v+p.x,0)/shoreline.length, y: shoreline.reduce((v,p) => v+p.y,0)/shoreline.length }
  const sandId = `sand-${tile.x}-${tile.y}`
  return <g data-terrain={tile.material}>
    {bank && <defs><linearGradient id={sandId} gradientUnits="userSpaceOnUse" x1={center.x*2-bank.x} y1={center.y*2-bank.y} x2={bank.x} y2={bank.y}>
      <stop stopColor={colors.grass}/><stop offset=".32" stopColor="#a7a76b"/><stop offset=".73" stopColor="#c5b781"/><stop offset="1" stopColor="#d5c293"/>
    </linearGradient></defs>}
    <polygon points={points(quad)} fill={bank ? `url(#${sandId})` : fill} stroke={bank ? 'none' : fill} strokeWidth=".65" />
    {detailed && <polygon points={points(quad)} fill={tile.material==='shore'?'url(#district-sand)':planted?'url(#district-grass)':'url(#district-paving)'} opacity={planted?.56:.70}/>}
    {laneShape && <><path d={laneShape} fill="#c6b78f"/><path d={laneShape} fill="url(#district-paving)" opacity=".61"/></>}
    {(['E','S'] as Edge[]).map(edge => {
      const [dx,dy]=directions[edge]
      const other=neighbors(dx,dy)
      const low=other?.elevation ?? 0
      if(low>=tile.elevation) return null
      const [a,b] = edgeOf(quad,edge)
      const drop=projectGrid(0,0,low).y-projectGrid(0,0,tile.elevation).y
      const [lowerA,lowerB] = edgeOf(cornersOf(tile,offsets,low),edge)
      const face=points([a,b,lowerB,lowerA])
      const stone = isQuay || tile.material==='stone' || tile.material==='road'
      return <g key={edge}><polygon points={face} fill={stone?(edge==='E'?'#9b7955':'#b89a6f'):(edge==='E'?'#91885b':'#acaa70')}/>
        {detailed && <polygon points={face} fill={edge==='E'?'url(#district-masonry-east)':'url(#district-masonry-south)'} opacity={stone?.88:.17}/>}
        <path d={'M'+a.x+' '+a.y+' L'+b.x+' '+b.y} stroke={stone?'#ecd9af':'#a0a16c'} strokeWidth={isQuay?2.3:1.2}/>
        {detailed && !stone && (!other || other.material==='water') && (tile.x*3+tile.y+(edge==='S'?1:0))%3!==0 && <g transform={`translate(${(lowerA.x+lowerB.x)/2},${(lowerA.y+lowerB.y)/2-2})`}>
          <path d="m-9 0 2-4 6-3 6 1 4 5-6 3-10 1z" fill="#848570"/><path d="m-7-4 6-3 6 1-3 3-8 2z" fill="#bbb495"/></g>}
        {detailed && isQuay && (!other || other.material==='water') && (tile.x+tile.y)%2===0 && <g transform={'translate('+((a.x+b.x)/2)+' '+((a.y+b.y)/2)+')'}>
          <ellipse cy={drop*.62} rx="3" ry="3.7" fill="#3c423b" stroke="#847862" strokeWidth=".9"/>
          <ellipse cy="-.3" rx="3" ry="1.5" fill="#423c31"/><rect x="-1.7" y="-3.6" width="3.4" height="3.2" fill="#514936"/>
          <ellipse cy="-3.5" rx="2.6" ry="1.35" fill="#8b8064"/>
        </g>}
      </g>
    })}
    {stairs.map(edge => {
      const [dx,dy]=directions[edge]
      const next=neighbors(dx,dy)
      if(!next || next.elevation<=tile.elevation) return null
      const [a,b]=edgeOf(quad,edge)
      const rise=projectGrid(0,0,tile.elevation).y-projectGrid(0,0,next.elevation).y
      const end={x:(a.x+b.x)/2,y:(a.y+b.y)/2-rise}
      const u={x:(b.x-a.x)*.24,y:(b.y-a.y)*.24}
      return <g key={edge}>{Array.from({length:7},(_,i)=>{
        const start=blend(center,end,i/7),finish=blend(center,end,(i+1)/7)
        const left={x:start.x-u.x,y:start.y-u.y},right={x:start.x+u.x,y:start.y+u.y}
        return <g key={i}><polygon fill="#dbc59b" points={points([left,right,{x:finish.x+u.x,y:finish.y+u.y},{x:finish.x-u.x,y:finish.y-u.y}])}/>
          <polyline points={points([left,right])} stroke="#947954" strokeWidth="1.1"/></g>
      })}</g>
    })}
  </g>
}
