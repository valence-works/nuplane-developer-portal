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

  return <label className="flex flex-wrap items-center gap-2 text-muted">
    Appearance
    <select value={appearance} onChange={event => changeAppearance(event.currentTarget.value)} className="text-ink">
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  </label>
}
