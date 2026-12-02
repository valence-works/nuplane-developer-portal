import { useId, useRef, useState } from 'react'
import { EmptyState, EntityIcon, Inspector } from '../design/Primitives'
import { readWorkspaceLocation, workspaceHref } from './navigation'
import '../design/catalog.css'

const ingredients = [
  { name: 'Elsa 4', category: 'Workflow engine', icon: 'blueprint', description: 'Compose workflows and orchestrate work.' },
  { name: 'Aster', category: 'Data modeling', icon: 'database', description: 'Define entities and their relationships.' },
  { name: 'CShells', category: 'Application shell', icon: 'stack', description: 'Compose a modular .NET host.' },
  { name: 'Nuplane', category: 'Dynamic modules', icon: 'package', description: 'Resolve and load package capabilities.' },
  { name: 'HTTP API', category: 'Web capability', icon: 'endpoint', description: 'Expose application endpoints over HTTP.' },
  { name: 'Persistence', category: 'Storage capability', icon: 'storage', description: 'Connect durable storage for application data.' },
] as const
type IngredientName = typeof ingredients[number]['name']

export default function IngredientCatalog() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [selection, setSelection] = useState<IngredientName[]>([])
  const [reviewing, setReviewing] = useState(false)
  const recipeHeading = useRef<HTMLDivElement>(null)
  const recipeId = useId()
  const search = query.trim().toLowerCase()
  const visible = ingredients.filter(item => (!category || item.category === category)
    && [item.name, item.category, item.description].some(text => text.toLowerCase().includes(search)))
  const selected = selection.map(name => ingredients.find(item => item.name === name)!)
  const { organization, project } = readWorkspaceLocation()
  const packages = workspaceHref({ view: 'packages', organization, project })

  function toggle(name: IngredientName) {
    setReviewing(false)
    setSelection(previous => previous.includes(name) ? previous.filter(item => item !== name) : [...previous, name])
  }

  return <div className="ingredient-catalog">
    <div className="ingredient-layout">
      <section className="ingredient-browse" aria-labelledby="ingredient-catalog-title">
        <header className="ingredient-header">
          <h1 id="ingredient-catalog-title">Discover ingredients</h1>
          <p>Explore the sample catalog. For project packages, open the <a href={packages}>Package library</a>.</p>
          <button type="button" className="ingredient-recipe-jump" aria-controls={recipeId}
            onClick={() => recipeHeading.current?.focus()}>View recipe ({selection.length})</button>
        </header>
        <div className="ingredient-filters" role="search" aria-label="Filter sample ingredients">
          <label>
            <span className="sr-only">Search ingredients</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search ingredients…" />
          </label>
          <label>
            <span className="sr-only">Ingredient category</span>
            <select value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {ingredients.map(item => <option key={item.category}>{item.category}</option>)}
            </select>
          </label>
        </div>
        {visible.length ? <ul className="ingredient-grid">
          {visible.map(item => {
            const included = selection.includes(item.name)
            return <li key={item.name} className="ingredient-card">
              <div className="ingredient-illustration"><EntityIcon kind={item.icon} size={136} /></div>
              <h2>{item.name}</h2>
              <p className="ingredient-category">{item.category}</p>
              <p className="ingredient-description">{item.description}</p>
              <button type="button" className="ingredient-add" aria-label={`Include ${item.name} in recipe`}
                aria-pressed={included} onClick={() => toggle(item.name)}>{included ? 'Selected' : 'Add ingredient'}</button>
            </li>
          })}
        </ul> : <EmptyState title="No matching ingredients" icon="package"
          action={<button type="button" className="secondary" onClick={() => { setQuery(''); setCategory('') }}>Clear filters</button>} />}
      </section>
      <div className="ingredient-recipe" id={recipeId} ref={recipeHeading} tabIndex={-1} aria-label="Application recipe" role="region">
        <Inspector eyebrow={reviewing ? 'Local review' : 'Local draft'} title={reviewing ? 'Recipe review' : 'Application recipe'}>
          <p className="recipe-count" aria-live="polite">{selection.length} {selection.length === 1 ? 'ingredient' : 'ingredients'} selected</p>
          {selected.length ? <ul className="recipe-ingredients">
            {selected.map(item => <li key={item.name}>
              <div><strong>{item.name}</strong><span>{item.category}</span></div>
              {!reviewing && <button type="button" className="recipe-remove" aria-label={`Remove ${item.name} from recipe`}
                onClick={() => { toggle(item.name); recipeHeading.current?.focus({ preventScroll: true }) }}><span aria-hidden="true">×</span></button>}
            </li>)}
          </ul> : <EmptyState title="Your recipe is empty" icon="manifest">Choose an ingredient to start a draft.</EmptyState>}
          {reviewing ? <>
            <div className="recipe-review-note" role="status"><strong>Unresolved inputs</strong>
              <p>Package versions, dependencies and configuration still need resolution in a Build Manifest.</p></div>
            <button type="button" className="secondary" onClick={() => setReviewing(false)}>Edit recipe</button>
          </> : <button type="button" className="primary recipe-review-action" disabled={!selected.length}
            onClick={() => setReviewing(true)}>Review draft recipe</button>}
          <p className="recipe-footnote">Sample selections stay on this page. Installation is outside this preview.</p>
        </Inspector>
      </div>
    </div>
  </div>
}
