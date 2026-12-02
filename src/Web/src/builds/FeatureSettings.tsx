import { useRef, useState } from 'react'

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
type Fields = { [key: string]: Json }

export interface Feature {
  id: string; displayName?: string; description?: string
  dependencies?: { featureId: string; optional?: boolean }[]
  settings?: { name: string; displayName?: string; jsonType?: string; defaultValue?: Json; required?: boolean; secret?: boolean }[]
}
export interface PackageFeatures { name: string; features: Feature[]; error?: string }

function fields(value: Json | undefined): Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}
}

function actualKey(object: Fields, key: string) {
  return Object.keys(object).find(entry => entry.toLowerCase() === key.toLowerCase()) ?? key
}

function jsonObject(source: string): Fields | undefined {
  try {
    const value = JSON.parse(source)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* The raw editor can hold partial JSON. */ }
}

function featureMap(value: Json | undefined): Fields | undefined {
  if (!Array.isArray(value)) return value === undefined || value && typeof value === 'object' ? fields(value) : undefined
  const entries: [string, Json][] = []
  for (const item of value) {
    if (typeof item === 'string') { entries.push([item, true]); continue }
    const props = fields(item)
    const key = actualKey(props, 'Name')
    if (typeof props[key] !== 'string') return undefined
    const config = Object.fromEntries(Object.entries(props).filter(([k]) => k !== key))
    const wrapper = actualKey(config, 'Settings')
    entries.push([props[key], Object.keys(config).length === 1 && Object.hasOwn(config, wrapper) ? config[wrapper] : config])
  }
  return Object.fromEntries(entries)
}

export function removeFeatures(settings: string, ids: string[]): string {
  const root = jsonObject(settings)
  if (!root || !ids.length) return settings
  const cshells = fields(root[actualKey(root, 'CShells')])
  const shells = fields(cshells[actualKey(cshells, 'Shells')])
  for (const entry of Object.values(shells)) {
    const shell = fields(entry)
    const key = actualKey(shell, 'Features')
    const features = featureMap(shell[key])
    if (!features || !ids.some(id => Object.hasOwn(features, actualKey(features, id)))) continue
    for (const id of ids) delete features[actualKey(features, id)]
    shell[key] = features
  }
  return JSON.stringify(root, null, 2)
}

function JsonSetting({ label, value, array, required, change }: {
  label: string; value?: Json; array?: boolean; required?: boolean; change: (value: Json | undefined) => void
}) {
  return <label className="grid gap-1">{label}<textarea className="field font-mono" required={required}
    key={JSON.stringify(value)} defaultValue={value == null ? '' : JSON.stringify(value, null, 2)}
    onChange={e => {
      const field = e.currentTarget
      if (!field.value) { field.setCustomValidity(''); return }
      try {
        const parsed = JSON.parse(field.value)
        const valid = array ? Array.isArray(parsed) : parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        field.setCustomValidity(valid ? '' : array ? 'Enter a JSON array.' : 'Enter a JSON object.')
      } catch { field.setCustomValidity('Enter valid JSON.') }
    }}
    onBlur={e => { if (e.currentTarget.validity.valid) change(e.currentTarget.value ? JSON.parse(e.currentTarget.value) : undefined) }} /></label>
}

export function FeatureSettings({ groups, settings, onChange }: {
  groups: PackageFeatures[]; settings: string; onChange: (value: string) => void
}) {
  const [pickedShell, setPickedShell] = useState('')
  const remembered = useRef(new Map<string, Json>())
  const root = jsonObject(settings)
  const cshellsKey = actualKey(root ?? {}, 'CShells')
  const cshells = fields(root?.[cshellsKey])
  const shellsKey = actualKey(cshells, 'Shells')
  const shells = fields(cshells[shellsKey])
  const names = Object.keys(shells)
  const name = names.includes(pickedShell) ? pickedShell : names[0] ?? 'default'
  const shell = fields(shells[name])
  const featureKey = actualKey(shell, 'Features')
  const map = featureMap(shell[featureKey])
  const features = map ?? {}
  const guided = root && map && !Array.isArray(cshells[shellsKey])
  function changeFeature(id: string, value: Json) {
    onChange(JSON.stringify({ ...root, [cshellsKey]: { ...cshells, [shellsKey]: { ...shells, [name]: {
      ...shell, [featureKey]: { ...features, [id]: value },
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
        const id = actualKey(features, f.id)
        const entryKey = JSON.stringify([name, id])
        const current = Object.hasOwn(features, id) ? features[id] : undefined
        const enabled = current === true || typeof current === 'string' && current.toLowerCase() === 'true' || typeof current === 'object' && current !== null
        const config = fields(current)
        return <div key={id} className="grid gap-2 rounded border border-line p-3">
          <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} disabled={!guided}
            onChange={e => {
              if (enabled && current !== undefined) remembered.current.set(entryKey, current)
              changeFeature(id, e.target.checked ? remembered.current.get(entryKey) ?? true : false)
            }} />{f.displayName || id}</label>
          {f.description && <p className="text-sm text-muted">{f.description}</p>}
          {f.dependencies?.some(d => !d.optional) && <p className="text-sm">Requires {f.dependencies.filter(d => !d.optional).map(d => d.featureId).join(', ')}</p>}
          {guided && enabled && f.settings?.map(s => {
            if (s.secret) return <p key={s.name} className="text-sm">{s.displayName || s.name} is supplied at runtime.</p>
            const label = s.displayName || s.name
            const settingKey = actualKey(config, s.name)
            const value = config[settingKey] ?? s.defaultValue
            const set = (next: Json | undefined) => {
              const props = { ...config }
              if (next === undefined) delete props[settingKey]
              else props[settingKey] = next
              changeFeature(id, props)
            }
            if (s.jsonType === 'boolean') return <label key={s.name} className="flex items-center gap-2">
              <input type="checkbox" checked={value === true} onChange={e => set(e.target.checked)} />{label}</label>
            if (s.jsonType === 'object' || s.jsonType === 'array') return <JsonSetting key={s.name} label={label}
              array={s.jsonType === 'array'} required={s.required} value={value} change={set} />
            const numeric = s.jsonType === 'number' || s.jsonType === 'integer'
            return <label key={s.name} className="grid gap-1">{label}
              <input className="field" type={numeric ? 'number' : 'text'} step={s.jsonType === 'integer' ? 1 : 'any'}
                required={s.required} value={value == null ? '' : String(value)}
                onChange={e => set(numeric ? e.target.value === '' ? undefined : e.target.valueAsNumber : e.target.value)} /></label>
          })}
          {guided && enabled && !f.settings?.length && <details><summary>Feature configuration JSON</summary>
            <JsonSetting label={id + ' settings'} value={config} change={v => changeFeature(id, v ?? true)}/></details>}
        </div>
      })}
    </div>)}
    <details open={!root || undefined}><summary className="cursor-pointer">Shell settings JSON</summary>
      <textarea className="field mt-2 w-full font-mono" aria-label="Profile shell settings JSON" rows={8} maxLength={65536}
        required value={settings} onChange={e => onChange(e.target.value)} />
    </details>
  </section>
}
