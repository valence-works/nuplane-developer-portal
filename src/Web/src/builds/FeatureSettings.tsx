type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export type FeatureMemory = Record<string, Json>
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

function enabled(value: Json | undefined) {
  return value === true || typeof value === 'string' && value.toLowerCase() === 'true' || value !== null && typeof value === 'object'
}

export function reviewedShells(settings: string) {
  const root = jsonObject(settings)
  const cshells = fields(root?.[actualKey(root ?? {}, 'CShells')])
  const shells = fields(cshells[actualKey(cshells, 'Shells')])
  return Object.entries(shells).map(([name, value]) => {
    const shell = fields(value)
    const map = featureMap(shell[actualKey(shell, 'Features')])
    return { name, enabled: map && Object.keys(map).filter(id => enabled(map[id])) }
  })
}

export function removeFeatures(settings: string, ids: string[]) {
  const root = jsonObject(settings)
  const affected: string[] = []
  if (!root || !ids.length) return { settings, affected }
  const cshells = fields(root[actualKey(root, 'CShells')])
  const shells = fields(cshells[actualKey(cshells, 'Shells')])
  for (const [name, entry] of Object.entries(shells)) {
    const shell = fields(entry)
    const key = actualKey(shell, 'Features')
    const features = featureMap(shell[key])
    if (!features) continue
    const keys = ids.map(id => actualKey(features, id)).filter(id => Object.hasOwn(features, id))
    if (!keys.length) continue
    affected.push(name + ' · ' + keys.join(', '))
    for (const id of keys) delete features[id]
    shell[key] = features
  }
  return { settings: affected.length ? JSON.stringify(root, null, 2) : settings, affected }
}

export function settingsIssue(source: string, groups: PackageFeatures[]) {
  const root = jsonObject(source)
  if (!root) return 'Check the shell settings JSON in Configuration before reviewing.'
  const cshells = fields(root[actualKey(root, 'CShells')])
  for (const [name, node] of Object.entries(fields(cshells[actualKey(cshells, 'Shells')]))) {
    const shell = fields(node)
    const features = featureMap(shell[actualKey(shell, 'Features')])
    if (!features) continue
    for (const feature of groups.flatMap(group => group.features)) {
      const value = features[actualKey(features, feature.id)]
      if (!enabled(value)) continue
      const config = fields(value)
      for (const field of feature.settings ?? []) {
        if (field.secret) continue
        const setting = config[actualKey(config, field.name)] ?? field.defaultValue
        const label = [name, feature.displayName || feature.id, field.displayName || field.name].join(' · ')
        if (setting == null || setting === '') {
          if (field.required) return label + ' is required.'
        } else if (field.jsonType === 'integer') {
          const integer = typeof setting === 'string' ? /^[+-]?\d+$/.test(setting.trim()) : Number.isInteger(setting)
          if (!integer) return label + ' requires an integer.'
        }
      }
    }
  }
}

export interface FieldEdit { key: string; text?: string }
function JsonSetting({ label, value, array, required, editKey, edits, change, pending }: {
  label: string; value?: Json; array?: boolean; required?: boolean; editKey: string; edits: Record<string, string>
  change: (value: Json | undefined, edit: FieldEdit) => void; pending: (edit: FieldEdit) => void
}) {
  const invalid = Object.hasOwn(edits, editKey)
  return <label className="grid gap-1">{label}<textarea className="field font-mono" required={required}
    aria-invalid={invalid} value={edits[editKey] ?? (value == null ? '' : JSON.stringify(value, null, 2))}
    onChange={e => {
      const text = e.target.value
      if (!text) { change(undefined, { key: editKey }); return }
      try {
        const parsed = JSON.parse(text)
        if (array ? Array.isArray(parsed) : parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          change(parsed, { key: editKey }); return
        }
      } catch { /* Retain incomplete input for correction. */ }
      pending({ key: editKey, text })
    }}/>
    {invalid && <span role="alert">{array ? 'Enter a JSON array.' : 'Enter a JSON object.'}</span>}</label>
}

export function FeatureSettings({ groups, settings, onChange, configuration, pickedShell, pickShell, pickedFeature, pickFeature, configure, edits, pending, remembered }: {
  configuration: boolean; pickedShell: string; pickShell: (shell: string) => void; pickedFeature: string; pickFeature: (id: string) => void; configure: (id: string) => void
  groups: PackageFeatures[]; settings: string; onChange: (value: string, edit?: FieldEdit, remember?: FeatureMemory) => void; remembered: FeatureMemory; edits: Record<string, string>; pending: (edit: FieldEdit) => void
}) {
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
  const validObject = (value: Json | undefined) => value === undefined || value !== null && typeof value === 'object' && !Array.isArray(value)
  const guided = root && map && validObject(root[cshellsKey]) && validObject(cshells[shellsKey]) && validObject(shells[name])
  const declared = new Set(groups.flatMap(g => g.features.map(f => f.id.toLowerCase())))
  function dependencyState(id: string) {
    if (enabled(features[actualKey(features, id)])) return 'enabled in this shell'
    return declared.has(id.toLowerCase()) ? 'off in this shell' : 'may be supplied by the host'
  }
  const enabledFeatures = groups.flatMap(group => group.features).filter(f => {
    const value = features[actualKey(features, f.id)]
    return enabled(value)
  })
  const chosen = enabledFeatures.find(f => f.id === pickedFeature) ?? enabledFeatures[0]
  function changeFeature(id: string, value: Json, edit?: FieldEdit, remember?: FeatureMemory) {
    onChange(JSON.stringify({ ...root, [cshellsKey]: { ...cshells, [shellsKey]: { ...shells, [name]: {
      ...shell, [featureKey]: { ...features, [id]: value },
    } } } }, null, 2), edit, remember)
  }
  return <section className="grid min-w-0 gap-3" aria-label="Shell features">
    <h2>{configuration ? 'Configuration' : 'Features'}</h2>
    {root && names.length <= 1 && <p className="text-sm text-muted">Shell · {name}</p>}
    {root && names.length > 1 && <label className="grid gap-1">Shell<select aria-label="Shell" value={name} onChange={event => pickShell(event.target.value)}>
      {(names.length ? names : [name]).map(n => <option key={n}>{n}</option>)}</select></label>}
    {configuration && enabledFeatures.length > 1 && <label>Capability<select aria-label="Capability" value={chosen?.id ?? ''} onChange={e => pickFeature(e.target.value)}>
      {enabledFeatures.map(f => <option key={f.id} value={f.id}>{f.displayName || f.id}</option>)}</select></label>}
    {configuration && !chosen && <p>Enable a feature to see its settings, or edit the shell JSON.</p>}
    {!guided && <p className="notice">Edit this shell’s settings in Configuration using shell settings JSON.</p>}
    {!configuration && !groups.length && <p>Select a package to discover its features.</p>}
    {groups.filter(group => !configuration || group.features.some(f => f.id === chosen?.id)).map(group => <div key={group.name} className="grid gap-2">
      <small className="text-muted wrap-anywhere">Provided by {group.name}</small>
      {group.error ? <p role="alert">{group.error}</p> : !group.features.length &&
        <p className="text-sm text-muted">No features declared. You can enter documented feature IDs in shell settings JSON.</p>}
      {group.features.filter(f => !configuration || f.id === chosen?.id).map(f => {
        const id = actualKey(features, f.id)
        const entryKey = JSON.stringify([name, id])
        const current = Object.hasOwn(features, id) ? features[id] : undefined
        const active = enabled(current)
        const config = fields(current)
        return <div key={id} className="grid gap-2 rounded border border-line p-3">
          <h3>{f.displayName || id}</h3>
          {!configuration && <label className="flex items-center gap-2"><input aria-label={f.displayName || id} type="checkbox" checked={active} disabled={!guided}
            onChange={e => {
              const memory = { ...remembered }
              if (active && current !== undefined) memory[entryKey] = current
              changeFeature(id, e.target.checked ? memory[entryKey] ?? true : false, undefined, memory)
            }} />Enabled</label>}
          {f.description && <p className="text-sm text-muted">{f.description}</p>}
          {!!f.dependencies?.length && <ul aria-label="Feature dependencies">{f.dependencies.map(d =>
            <li className="text-sm" key={d.featureId}>{d.optional ? 'Optional' : 'Requires'} · {d.featureId} · {dependencyState(d.featureId)}</li>)}</ul>}
          {!configuration && active && <button className="secondary justify-self-start" onClick={() => configure(f.id)}>Configure {f.displayName || id}</button>}
          {configuration && guided && active && f.settings?.map(s => {
            if (s.secret) return <p key={s.name} className="text-sm">{s.displayName || s.name} is supplied at runtime.</p>
            const label = s.displayName || s.name
            const settingKey = actualKey(config, s.name)
            const value = config[settingKey] ?? s.defaultValue
            const set = (next: Json | undefined, edit?: FieldEdit) => {
              const props = { ...config }
              if (next === undefined) delete props[settingKey]
              else props[settingKey] = next
              changeFeature(id, props, edit)
            }
            if (s.jsonType === 'boolean') return <label key={s.name} className="flex items-center gap-2">
              <input type="checkbox" checked={value === true} onChange={e => set(e.target.checked)} />{label}</label>
            if (s.jsonType === 'object' || s.jsonType === 'array') return <JsonSetting key={s.name} label={label}
              editKey={JSON.stringify([name,id,settingKey])} edits={edits} pending={pending} array={s.jsonType === 'array'} required={s.required} value={value} change={set} />
            const numeric = s.jsonType === 'number' || s.jsonType === 'integer'
            return <label key={s.name} className="grid gap-1">{label}
              <input className="field" type={numeric ? 'number' : 'text'} step={s.jsonType === 'integer' ? 1 : 'any'}
                required={s.required} value={value == null ? '' : String(value)}
                onChange={e => set(numeric ? e.target.value === '' ? undefined : e.target.valueAsNumber : e.target.value)} /></label>
          })}
          {configuration && guided && active && !f.settings?.length && <details><summary>Feature configuration JSON</summary>
            <JsonSetting label={id + ' settings'} editKey={JSON.stringify([name,id])} edits={edits} pending={pending} value={config} change={(v, edit) => changeFeature(id, v ?? true, edit)}/></details>}
        </div>
      })}
    </div>)}
    {configuration && Object.keys(edits).length > 0 && <div role="alert" className="notice">Unfinished JSON fields
      <ul>{Object.keys(edits).map(key => <li key={key}>{(JSON.parse(key) as string[]).join(' · ')} <button className="plan-text" onClick={() => pending({key})}>Discard field edit</button></li>)}</ul></div>}
    {configuration && <details open={!root || undefined}><summary className="cursor-pointer">Shell settings JSON</summary>
      <textarea className="field mt-2 w-full font-mono" aria-label="Profile shell settings JSON" rows={8} maxLength={65536}
        required value={settings} onChange={e => onChange(e.target.value)} />
    </details>}
  </section>
}
