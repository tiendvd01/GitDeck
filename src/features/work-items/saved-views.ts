import { useCallback, useState } from 'react'
import type { Repository } from '@/api'
import { defaultFilters, filtersForView, inboxViews, type InboxView, type WorkFilters } from './triage'

/*
 * Saved views: the filters of the list under a name, kept on this device. Repositories are stored
 * by slug, as their local ids change when they are removed and connected again.
 */

export type SavedView = { name: string; view: InboxView; query: string; filters: WorkFilters; repositories: string[] }
export type ViewState = { view: InboxView; query: string; filters: WorkFilters; repositoryIds: ReadonlySet<number> }

const storageKey = 'gitdeck.saved-views'

/** What is wrong with a name for a saved view, or null. `renaming` is the name of the view being renamed, which it may keep. */
export function savedViewNameProblem(name: string, views: SavedView[], renaming?: string) {
  const wanted = name.trim().toLowerCase()
  if (!wanted) return 'Enter a name for the view.'
  if (views.some(entry => entry.name !== renaming && entry.name.toLowerCase() === wanted)) return `A view named "${name.trim()}" already exists. Enter a different name.`
  return null
}

/** Stored filters over the defaults, so a view saved before a filter existed still loads; a value of the wrong type falls back. */
function readFilters(stored: unknown): WorkFilters {
  const filters: Record<string, unknown> = { ...defaultFilters, ...(stored && typeof stored === 'object' ? stored : null) }
  for (const [key, value] of Object.entries(defaultFilters)) {
    if (typeof filters[key] !== typeof value || Array.isArray(filters[key]) !== Array.isArray(value)) filters[key] = value
  }
  const labels = Array.isArray(filters.additionalLabels) ? filters.additionalLabels : []
  filters.additionalLabels = [...new Set(labels.filter((label): label is string => typeof label === 'string' && !!label))].sort()
  return filters as WorkFilters
}

/** Saved views as stored; entries without a usable name are dropped, and anything else that is broken falls back. */
export function loadSavedViews(): SavedView[] {
  let stored: unknown
  try {
    stored = JSON.parse(localStorage.getItem(storageKey) || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(stored)) return []
  const views: SavedView[] = []
  for (const entry of stored) {
    const name = typeof entry?.name === 'string' ? entry.name.trim() : ''
    if (savedViewNameProblem(name, views)) continue
    const slugs: unknown[] = Array.isArray(entry.repositories) ? entry.repositories : [entry.repository]
    views.push({
      name,
      view: typeof entry.view === 'string' && Object.hasOwn(inboxViews, entry.view) ? entry.view : 'all',
      query: typeof entry.query === 'string' ? entry.query : '',
      filters: readFilters(entry.filters),
      repositories: [...new Set(slugs.filter((slug): slug is string => typeof slug === 'string' && !!slug))].sort(),
    })
  }
  return views
}

export function toSavedView(name: string, state: ViewState, repositories: Repository[]): SavedView {
  return {
    name: name.trim(), view: state.view, query: state.query.trim(), filters: state.filters,
    repositories: repositories.filter(repo => state.repositoryIds.has(repo.id)).map(repo => repo.slug).sort(),
  }
}

export function resolveRepositoryIds(repositorySlugs: readonly string[], repositories: Repository[]): ReadonlySet<number> {
  const slugs = new Set(repositorySlugs)
  return new Set(repositories.filter(repo => slugs.has(repo.slug)).map(repo => repo.id))
}

/** What selecting a saved view sets. Only currently connected repositories can be selected. */
export function savedViewState(saved: SavedView, repositories: Repository[]): ViewState {
  return { view: saved.view, query: saved.query, filters: filtersForView(saved.filters, saved.view), repositoryIds: resolveRepositoryIds(saved.repositories, repositories) }
}

/** Whether the list shows exactly what the saved view sets. */
export function isSavedViewShown(saved: SavedView, state: ViewState, repositories: Repository[]) {
  const target = savedViewState(saved, repositories)
  const keys = Object.keys({ ...target.filters, ...state.filters }) as (keyof WorkFilters)[]
  return target.view === state.view && target.query.trim() === state.query.trim()
    && target.repositoryIds.size === state.repositoryIds.size && [...target.repositoryIds].every(id => state.repositoryIds.has(id))
    && keys.every(key => JSON.stringify(target.filters[key]) === JSON.stringify(state.filters[key]))
}

/** The saved views and a function that changes and stores them. */
export function useSavedViews() {
  const [views, setViews] = useState(loadSavedViews)
  const update = useCallback((change: (views: SavedView[]) => SavedView[]) => {
    setViews(current => {
      const next = change(current)
      localStorage.setItem(storageKey, JSON.stringify(next))
      return next
    })
  }, [])
  return [views, update] as const
}
