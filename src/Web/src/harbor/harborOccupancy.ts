import type { Project } from '../api'
import type { SiteId } from './harborArt'

export type HarborProject = Pick<Project, 'id' | 'name'>
export type WorkshopSite = typeof workshopSites[number]
export type WorkshopSocketIds = Partial<Record<WorkshopSite, string>>

export interface HarborWorkshopLayout {
  workshops: { site: WorkshopSite; project: HarborProject }[]
  overflow: HarborProject[]
}

// These are the only authored building footprints on Workshop lane. The renderer gets
// their anchors, art variant, camera district and clearance from the matching site IDs.
const workshopSites = ['workshop', 'secondWorkshop'] as const satisfies readonly SiteId[]

export function placeHarborWorkshops(visible: readonly HarborProject[], previous: WorkshopSocketIds = {}): HarborWorkshopLayout {
  const available = new Map(visible.map(project => [project.id, project]))
  const occupied = new Map<WorkshopSite, HarborProject>()
  for (const site of workshopSites) {
    const id = previous[site]
    if (!id) continue
    const project = available.get(id)
    if (project) {
      occupied.set(site, project)
      available.delete(id)
    }
  }

  // The project API has no creation order. Establish the initial street by immutable ID;
  // subsequent visits keep surviving occupants even if names or server ordering change.
  const unplaced = [...available.keys()].sort().map(id => available.get(id)!)
  for (const site of workshopSites) {
    if (occupied.has(site)) continue
    const project = unplaced.shift()
    if (project) occupied.set(site, project)
  }
  const workshops = workshopSites.flatMap(site => {
    const project = occupied.get(site)
    return project ? [{ site, project }] : []
  })
  return { workshops, overflow: unplaced }
}

export function workshopSocketIds(layout: HarborWorkshopLayout): WorkshopSocketIds {
  return Object.fromEntries(layout.workshops.map(({ site, project }) => [site, project.id]))
}

export function parseWorkshopSocketIds(value: string | null): WorkshopSocketIds {
  if (!value) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const hints = parsed as Record<string, unknown>
    return Object.fromEntries(workshopSites.filter(site => typeof hints[site] === 'string').map(site => [site, hints[site]]))
  } catch { return {} }
}

export type HarborReleaseInventory = { destination: string | null; candidates?: { digest: string }[] }

export function publishedImageDigests(inventory?: HarborReleaseInventory): string[] | undefined {
  if (!inventory?.destination || !inventory.candidates) return undefined
  return [...new Set(inventory.candidates.map(item => item.digest))]
}
