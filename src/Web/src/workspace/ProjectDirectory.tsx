import { useState, type ReactNode } from 'react'
import type { Project } from '../api'
import './project-directory.css'

const pageSize = 12

type DirectoryProject = Pick<Project, 'id' | 'name'>

export function ProjectDirectory({ projects, renderLink, label, navigationLabel, className }: {
  label: string; navigationLabel: string; className?: string
  projects: DirectoryProject[]; renderLink: (project: DirectoryProject) => ReactNode
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const term = query.trim().toLowerCase()
  const matches = term ? projects.filter(project => project.name.toLowerCase().includes(term) || project.id.toLowerCase().includes(term)) : projects
  const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1)
  const current = Math.min(page, last)
  const start = current * pageSize
  return <details className={'pb-project-directory ' + (className ?? '')}>
    <summary>{label}</summary>
    {(projects.length > pageSize || query) && <label>Find project<input type="search" value={query} onChange={event => {
      setQuery(event.target.value)
      setPage(0)
    }} placeholder="Name or project ID"/></label>}
    {matches.length ? <nav aria-label={navigationLabel}><ul>{matches.slice(start, start + pageSize).map(project => <li key={project.id}>
      {renderLink(project)}
    </li>)}</ul></nav> : <p role="status">No matching projects.</p>}
    {matches.length > pageSize && <div className="pb-directory-pages">
      <button type="button" aria-label="Previous projects" disabled={!current} onClick={() => setPage(current - 1)}>←</button>
      <span role="status">{start + 1}–{Math.min(start + pageSize, matches.length)} of {matches.length}</span>
      <button type="button" aria-label="Next projects" disabled={current === last} onClick={() => setPage(current + 1)}>→</button>
    </div>}
  </details>
}
