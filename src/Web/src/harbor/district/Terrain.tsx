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
    return projectGrid(x+(d?.x ?? 0),y+(d?.y ?? 0),elevation)
  })
}
function edgeOf(quad: Point[], edge: Edge) { return corners[edge].map(index => quad[index]) }

export function DistrictMaterials() {
  return <defs>
    <pattern id="district-sea" patternUnits="userSpaceOnUse" width="91" height="63">
      <rect width="91.4" height="63.4" fill="#227c87"/><image href={materials.water.src} width="91.4" height="63.4" preserveAspectRatio="none" opacity=".28"/>
    </pattern>
    {[{id:'paving',src:materials.paving.src,w:61,h:61}, {id:'grass',src:materials.grass.src,w:75,h:75}].map(m =>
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
  const fill=colors[tile.material] ?? colors.stone
  const planted=tile.material==='grass'
  const isQuay=tile.material==='quay'
  return <g data-terrain={tile.material}>
    <polygon points={points(quad)} fill={fill} stroke={fill} strokeWidth=".65" />
    {detailed && <polygon points={points(quad)} fill={tile.material==='shore'?'url(#district-sand)':planted?'url(#district-grass)':'url(#district-paving)'} opacity={planted?.56:.70}/>}
    {routes.length > 0 && <g fill="none" strokeLinecap="butt">
      {routes.map(edge => {
        const [a,b]=edgeOf(quad,edge), end=blend(a,b,.5)
        return <path key={edge} d={'M'+center.x+' '+center.y+' L'+end.x+' '+end.y} stroke="#d8c29b" strokeOpacity=".44" strokeWidth="17"/>
      })}
      {detailed && (['N','E','S','W'] as Edge[]).filter(edge=>!routes.includes(edge)).map(edge=>{
        const [a,b]=edgeOf(quad,edge)
        const [dx,dy]=directions[edge]
        if(neighbors(dx,dy)?.material==='stone' || isQuay) return null
        return <polyline key={edge} points={points([a,b])} stroke="#a78b63" strokeWidth="1.25" opacity=".8"/>
      })}
    </g>}
    {(['E','S'] as Edge[]).map(edge => {
      const [dx,dy]=directions[edge]
      const other=neighbors(dx,dy)
      const low=other?.elevation ?? 0
      if(low>=tile.elevation) return null
      const [a,b] = edgeOf(quad,edge)
      const drop=projectGrid(0,0,low).y-projectGrid(0,0,tile.elevation).y
      const face=points([a,b,{x:b.x,y:b.y+drop},{x:a.x,y:a.y+drop}])
      const stone = isQuay || tile.material==='stone' || tile.material==='road'
      return <g key={edge}><polygon points={face} fill={stone?(edge==='E'?'#9b7955':'#b89a6f'):(edge==='E'?'#8f8058':'#ac9b6e')}/>
        {detailed && <polygon points={face} fill={edge==='E'?'url(#district-masonry-east)':'url(#district-masonry-south)'} opacity={stone?.88:.51}/>}
        <path d={'M'+a.x+' '+a.y+' L'+b.x+' '+b.y} stroke={stone?'#ecd9af':'#a0a16c'} strokeWidth={isQuay?2.3:1.2}/>
        {detailed && !stone && (!other || other.material==='water') && (tile.x*3+tile.y+(edge==='S'?1:0))%3!==0 && <g transform={`translate(${(a.x+b.x)/2},${(a.y+b.y)/2+drop-2})`}>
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
