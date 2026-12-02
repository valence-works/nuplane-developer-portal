import { useEffect, useState } from 'react'

export type LaunchDraft = { id: string; publicationId: string; containerPort: number; appPath: string }
export type WorkshopSelection = { inspector?: 'cargo' | 'berth'; digest?: string; review?: LaunchDraft }
const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function restore(key: string): WorkshopSelection {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
    const draft = saved.review
    return {
      inspector: saved.inspector === 'cargo' || saved.inspector === 'berth' ? saved.inspector : undefined,
      digest: typeof saved.digest === 'string' && /^sha256:[0-9a-f]{64}$/.test(saved.digest) ? saved.digest : undefined,
      review: draft && guid.test(draft.id) && guid.test(draft.publicationId) && Number.isInteger(draft.containerPort) &&
        typeof draft.appPath === 'string' && draft.appPath.length <= 300 ? draft : undefined,
    }
  } catch { return {} }
}

export function useWorkshopSelection(key: string) {
  const [selection, setSelection] = useState<WorkshopSelection>(() => restore(key))
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(selection)) } catch { /* Tab storage can be disabled. */ }
  }, [key, selection])
  function update(patch: Partial<WorkshopSelection>) {
    setSelection(previous => ({ ...previous, ...patch }))
  }
  return { selection, update }
}
