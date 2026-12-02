import { useState } from 'react'

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
type Fields = { [key: string]: Json }

export interface Feature {
  id: string; displayName?: string; description?: string; extensions?: { cshellsFeatureName?: string }
  dependencies?: { featureId: string; optional?: boolean }[]
  settings?: { name: string; displayName?: string; jsonType?: string; defaultValue?: Json; required?: boolean; secret?: boolean }[]
}
export interface PackageFeatures { name: string; features: Feature[]; error?: string }

function fields(value: Json | undefined): Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}
}

export function FeatureSettings({ groups, settings, onChange }: {
  groups: PackageFeatures[]; settings: string; onChange: (value: string) => void
}) {
  const [pickedShell, setPickedShell] = useState('')
  let root: Fields | undefined
  try {
    const value = JSON.parse(settings)
    if (value && typeof value === 'object' && !Array.isArray(value)) root = value
  } catch { /* The raw editor can hold partial JSON. */ }
  const cshells = fields(root?.CShells)
  const shells = fields(cshells.Shells)
  const names = Object.keys(shells)
  const name = names.includes(pickedShell) ? pickedShell : names[0] ?? 'default'
  const shell = fields(shells[name])
  const features = fields(shell.Features)
  function changeFeature(id: string, value: Json) {
    onChange(JSON.stringify({ ...root, CShells: { ...cshells, Shells: { ...shells, [name]: {
      ...shell, Features: { ...features, [id]: value },
    } } } }, null, 2))
  }
  return <section className="grid min-w-0 gap-3" aria-label="Shell features">
    <h3>Features</h3>
    {root && <label className="grid gap-1">Shell<select value={name} onChange={event => setPickedShell(event.target.value)}>
      {(names.length ? names : [name]).map(n => <option key={n}>{n}</option>)}</select></label>}
    {groups.map(group => <div key={group.name} className="grid gap-2">
      <strong className="wrap-anywhere">{group.name}</strong>
      {group.error ? <p role="alert">{group.error}</p> : !group.features.length &&
        <p className="text-sm text-muted">No features declared. You can enter documented feature IDs in shell settings JSON.</p>}
      {group.features.map(f => {
        const id = f.extensions?.cshellsFeatureName || f.id
        const current = Object.hasOwn(features, id) ? features[id] : undefined
        const enabled = current === true || typeof current === 'object' && current !== null
        const config = fields(current)
        return <div key={id} className="grid gap-2 rounded border border-line p-3">
          <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} disabled={!root}
            onChange={e => changeFeature(id, e.target.checked)} />{f.displayName || id}</label>
          {f.description && <p className="text-sm text-muted">{f.description}</p>}
          {f.dependencies?.some(d => !d.optional) && <p className="text-sm">Requires {f.dependencies.filter(d => !d.optional).map(d => d.featureId).join(', ')}</p>}
          {enabled && f.settings?.map(s => {
            if (s.secret) return <p key={s.name} className="text-sm">{s.displayName || s.name} is supplied at runtime.</p>
            const label = s.displayName || s.name
            const value = config[s.name] ?? s.defaultValue
            const set = (next: Json | undefined) => {
              const props = { ...config }
              if (next === undefined) delete props[s.name]
              else props[s.name] = next
              changeFeature(id, props)
            }
            if (s.jsonType === 'boolean') return <label key={s.name} className="flex items-center gap-2">
              <input type="checkbox" checked={value === true} onChange={e => set(e.target.checked)} />{label}</label>
            if (s.jsonType === 'object' || s.jsonType === 'array') return <label key={s.name} className="grid gap-1">{label}
              <textarea key={JSON.stringify(value)} defaultValue={value == null ? '' : JSON.stringify(value, null, 2)} className="field font-mono"
                onChange={e => { try { const v = JSON.parse(e.target.value); e.target.setCustomValidity((s.jsonType === 'array' ? Array.isArray(v) : v !== null && typeof v === 'object' && !Array.isArray(v)) ? '' : 'Check the JSON type.') }
                  catch { e.target.setCustomValidity(e.target.value ? 'Enter valid JSON.' : '') } }}
                onBlur={e => { if (e.target.validity.valid) set(e.target.value ? JSON.parse(e.target.value) : undefined) }} /></label>
            const numeric = s.jsonType === 'number' || s.jsonType === 'integer'
            return <label key={s.name} className="grid gap-1">{label}
              <input className="field" type={numeric ? 'number' : 'text'} step={s.jsonType === 'integer' ? 1 : 'any'}
                required={s.required && value == null} value={value == null ? '' : String(value)}
                onChange={e => set(numeric ? e.target.value === '' ? undefined : e.target.valueAsNumber : e.target.value)} /></label>
          })}
        </div>
      })}
    </div>)}
    <details open={!root || undefined}><summary className="cursor-pointer">Shell settings JSON</summary>
      <textarea className="field mt-2 w-full font-mono" aria-label="Profile shell settings JSON" rows={8} maxLength={65536}
        required value={settings} onChange={e => onChange(e.target.value)} />
    </details>
  </section>
}
