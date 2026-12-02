import { useLayoutEffect, useRef } from 'react'
import { artwork, districts, sites, terrainModules, worldSize, type DistrictId, type SiteId } from './harborArt'
import { BerthArtwork, type BerthObservation } from './BerthArtwork'

export type HarborScale = 'harbor' | 'district' | 'facility'
type Site = typeof sites[number]
type Area = typeof districts[number]

interface HarborMapProps {
  scale: HarborScale
  area?: Area
  site?: Site
  visibleSites: Site[]
  observed: BerthObservation
  published?: number
  projectIdFor: (site: Site) => string | undefined
  inspector: string
  siteName: (site: Site) => string
  siteAuthority: (site: Site) => string
  onChoose: (site: SiteId, closeUp?: boolean) => void
  onFocusDistrict: (district: DistrictId) => void
}

export function HarborMap({ scale, area, site, visibleSites, observed, published, projectIdFor, inspector, siteName, siteAuthority, onChoose, onFocusDistrict }: HarborMapProps) {
  const frame = useRef<HTMLDivElement>(null)
  const map = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const viewport = frame.current
    const stage = map.current
    if (!viewport || !stage) return
    function center() {
      if (!viewport || !stage) return
      let x = 50, y = 50
      if (scale === 'facility' && site) {
        const facility = stage.querySelector<HTMLElement>(`[data-site="${site.id}"]`)
        if (facility) {
          const ground = stage.getBoundingClientRect()
          const box = facility.getBoundingClientRect()
          x = 100 * (box.left + box.width / 2 - ground.left) / ground.width
          y = 100 * (box.top + box.height / 2 - ground.top) / ground.height
        }
      } else if (scale === 'district' && area) {
        x = area.x
        y = area.y
      }
      viewport.scrollTo({ left: stage.offsetWidth * x / 100 - viewport.clientWidth / 2, top: stage.offsetHeight * y / 100 - viewport.clientHeight / 2 })
    }
    center()
    const resize = new ResizeObserver(center)
    resize.observe(viewport)
    resize.observe(stage)
    return () => resize.disconnect()
  }, [scale, area, site])

  return <div ref={frame} className="world-viewport" data-scale={scale} tabIndex={scale === 'harbor' ? undefined : 0} role="region" aria-label="Harbor map">
    <div ref={map} className="ahr-map world-map" data-scale={scale} data-labels="false" style={{ aspectRatio: worldSize.width / worldSize.height }}>
      {terrainModules.map(module => {
        const district = 'district' in module ? districts.find(item => item.id === module.district) : undefined
        const polygon = 'polygon' in module ? module.polygon : undefined
        return <div key={module.id} className="world-terrain-module" data-module={module.id}
          style={{ left: module.x + '%', top: module.y + '%', width: module.w + '%', height: module.h + '%', zIndex: module.order }}>
          <img className="world-terrain-art" src={module.src} width={module.width} height={module.height} alt="" draggable={false} />
          {district && polygon && <button type="button" className="world-district-ground"
            style={{ clipPath: 'polygon(' + polygon.map(([x, y]) => x + '% ' + y + '%').join(', ') + ')' }}
            aria-label={'Explore ' + district.title + ' from ' + module.id.replaceAll('-', ' ')}
            onClick={() => onFocusDistrict(district.id)} />}
          {visibleSites.filter(item => item.terrainModule === module.id).map(item => {
            const name = siteName(item)
            const authority = siteAuthority(item)
            const img = artwork[item.id]
            const placement = item.local
            return <button type="button" className="ahr-site" key={item.id} data-site={item.id} data-project-id={projectIdFor(item)}
              data-stock={item.id === 'yard' ? Math.min(3, published ?? 0) : undefined}
              style={{ left: placement.x + '%', top: placement.y + '%', width: placement.width + '%', zIndex: 2 + Math.round(placement.y) }}
              onClick={() => onChoose(item.id)} onDoubleClick={() => onChoose(item.id, true)}
              aria-pressed={site?.id === item.id} aria-controls={inspector} aria-label={name + ', ' + item.type + ', ' + authority}>
              {item.id === 'berth' ? <BerthArtwork {...observed} /> : <img src={img.src} width={img.width} height={img.height} alt="" draggable={false} />}
              <span className="ahr-site-label">{name}{item.id === 'berth' && <small>{authority}</small>}</span>
            </button>
          })}
        </div>
      })}
    </div>
  </div>
}
