import { useEffect, useState } from 'react'

type Appearance = 'system' | 'light' | 'dark'
const storageKey = 'nuplane.appearance'

function readAppearance(value: string | null | undefined): Appearance {
  return value === 'light' || value === 'dark' ? value : 'system'
}

function applyAppearance(appearance: Appearance) {
  if (appearance === 'system') delete document.documentElement.dataset.appearance
  else document.documentElement.dataset.appearance = appearance
}

export function AppearanceControl() {
  const [appearance, setAppearance] = useState(() => readAppearance(document.documentElement.dataset.appearance))

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return
      const next = readAppearance(event.newValue)
      applyAppearance(next)
      setAppearance(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  function changeAppearance(value: string) {
    const next = readAppearance(value)
    applyAppearance(next)
    setAppearance(next)
    try { localStorage.setItem(storageKey, next) }
    catch { /* The current tab still uses the selected appearance. */ }
  }

  return <label className="pb-appearance" title="Appearance">
    <span className="sr-only">Appearance</span>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>
    <select aria-label="Appearance" value={appearance} onChange={event => changeAppearance(event.currentTarget.value)} className="text-ink">
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  </label>
}
