import { beforeEach, describe, expect, it } from 'vitest'
import type { Repository } from '@/api'
import { isSavedViewShown, loadSavedViews, savedViewNameProblem, savedViewState, toSavedView, type SavedView, type ViewState } from './saved-views'
import { defaultFilters } from './triage'

const key = 'gitdeck.saved-views'
const repository = (id: number, slug: string) => ({ id, slug }) as Repository
const repositories = [repository(1, 'acme/widgets'), repository(2, 'acme/gadgets')]
const bugs: SavedView = { name: 'Bugs', view: 'issues', query: 'flicker', filters: { ...defaultFilters, label: 'bug' }, repository: 'acme/gadgets' }
const store = (value: unknown) => localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))

beforeEach(() => localStorage.clear())

describe('loadSavedViews', () => {
  it('has no views when nothing or something broken is stored', () => {
    expect(loadSavedViews()).toEqual([])
    for (const broken of ['{ nope', 'null', '"text"', '{"name":"Bugs"}', '7']) {
      store(broken)
      expect(loadSavedViews()).toEqual([])
    }
  })

  it('reads back what was stored', () => {
    store([bugs])
    expect(loadSavedViews()).toEqual([bugs])
  })

  it('drops entries without a usable name and falls back for the rest of a broken entry', () => {
    store([null, 7, 'text', {}, { name: '  ' }, { name: 5 }, { name: ' Mine ', view: 'toString', query: 3, filters: 'x', repository: 9 }, { name: 'mine' }])
    expect(loadSavedViews()).toEqual([{ name: 'Mine', view: 'all', query: '', filters: defaultFilters, repository: null }])
  })

  it('merges stored filters over the defaults and replaces values of the wrong type', () => {
    store([{ name: 'Old', filters: { label: 'bug' } }, { name: 'Odd', filters: { status: 4, label: ['bug'], assignee: 'ann' } }])
    expect(loadSavedViews().map(saved => saved.filters)).toEqual([{ ...defaultFilters, label: 'bug' }, { ...defaultFilters, assignee: 'ann' }])
  })

  it('restores advanced filters and keeps additional labels canonical', () => {
    store([{ name: 'Release', filters: { ...defaultFilters, milestone: 'Release 1', additionalLabels: ['needs triage', 3, 'bug', 'bug'], review: 'APPROVED' } }])
    const [saved] = loadSavedViews()
    expect(saved.filters).toEqual({ ...defaultFilters, milestone: 'Release 1', additionalLabels: ['bug', 'needs triage'], review: 'APPROVED' })
    expect(isSavedViewShown(saved, savedViewState(saved, repositories), repositories)).toBe(true)
  })
})

describe('savedViewNameProblem', () => {
  it('rejects an empty name and says what to do', () => {
    expect(savedViewNameProblem('', [])).toBe('Enter a name for the view.')
    expect(savedViewNameProblem('   ', [bugs])).toBe('Enter a name for the view.')
  })

  it('rejects a name already used, whatever its case', () => {
    expect(savedViewNameProblem(' bugs ', [bugs])).toBe('A view named "bugs" already exists. Enter a different name.')
    expect(savedViewNameProblem('Bugs 2', [bugs])).toBeNull()
  })

  it('lets a view being renamed keep its own name', () => {
    expect(savedViewNameProblem('BUGS', [bugs], 'Bugs')).toBeNull()
    expect(savedViewNameProblem('Bugs', [bugs, { ...bugs, name: 'Other' }], 'Other')).not.toBeNull()
  })
})

describe('applying and matching a saved view', () => {
  const state: ViewState = { view: 'issues', query: ' flicker ', filters: { ...defaultFilters, label: 'bug' }, repositoryId: 2 }

  it('stores the repository by slug and the text filter trimmed', () => {
    expect(toSavedView(' Bugs ', state, repositories)).toEqual(bugs)
    expect(toSavedView('Any', { ...state, repositoryId: null }, repositories).repository).toBeNull()
  })

  it('sets the view, text filter, filters and repository', () => {
    expect(savedViewState(bugs, repositories)).toEqual({ view: 'issues', query: 'flicker', filters: bugs.filters, repositoryId: 2 })
  })

  it('is shown only while the list state equals it', () => {
    expect(isSavedViewShown(bugs, state, repositories)).toBe(true)
    expect(isSavedViewShown(bugs, savedViewState(bugs, repositories), repositories)).toBe(true)
    expect(isSavedViewShown(bugs, { ...state, view: 'all' }, repositories)).toBe(false)
    expect(isSavedViewShown(bugs, { ...state, query: 'flick' }, repositories)).toBe(false)
    expect(isSavedViewShown(bugs, { ...state, filters: { ...state.filters, status: 'all' } }, repositories)).toBe(false)
    expect(isSavedViewShown(bugs, { ...state, filters: defaultFilters }, repositories)).toBe(false)
    expect(isSavedViewShown(bugs, { ...state, repositoryId: 1 }, repositories)).toBe(false)
    expect(isSavedViewShown(bugs, { ...state, repositoryId: null }, repositories)).toBe(false)
  })

  it('still applies its other filters when its repository is gone', () => {
    const left = [repositories[0]]
    const applied = savedViewState(bugs, left)
    expect(applied).toEqual({ view: 'issues', query: 'flicker', filters: bugs.filters, repositoryId: null })
    expect(isSavedViewShown(bugs, applied, left)).toBe(true)
    expect(isSavedViewShown(bugs, { ...applied, repositoryId: 1 }, left)).toBe(false)
  })
})
