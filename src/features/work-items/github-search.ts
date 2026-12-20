import { defaultFilters, usesStatus, type InboxView, type WorkFilters } from './triage'

const quote = (value: string) => /[\s"\\:]|^(AND|OR|NOT)$/.test(value) ? `"${value.replace(/["\\]/g, '\\$&')}"` : value

export function filterQuery(query: string, filters: WorkFilters, statusApplies: boolean, repos: readonly string[] = [], view?: InboxView) {
  const qualifier = (name: string, value?: string) => value ? `${name}:${quote(value)}` : ''
  const kind = filters.kind || (view === 'pulls' ? 'pull_request' : view === 'issues' ? 'issue' : '')
  const status = statusApplies ? filters.status : 'all'
  const reviews = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes_requested', REVIEW_REQUIRED: 'required' }
  const date = filters.from && filters.to ? `${filters.from}..${filters.to}`
    : filters.from ? `>=${filters.from}` : filters.to ? `<=${filters.to}` : ''
  const terms = [
    quote(query.trim()),
    ...repos.map(repo => qualifier('repo', repo)),
    kind && `is:${kind === 'issue' ? 'issue' : 'pr'}`,
    status !== 'all' && `is:${status}`,
    status === 'unmerged' && 'is:closed',
    view === 'assigned' && 'assignee:@me',
    view === 'created' && 'author:@me',
    view === 'reviews' && 'review-requested:@me',
    qualifier('label', filters.label),
    ...filters.additionalLabels.map(label => qualifier('label', label)),
    qualifier('-label', filters.excludeLabel),
    qualifier('assignee', filters.assignee),
    qualifier('author', filters.author),
    qualifier('milestone', filters.milestone),
    qualifier('type', filters.issueType),
    filters.missingLabel && 'no:label',
    filters.missingAssignee && 'no:assignee',
    filters.missingMilestone && 'no:milestone',
    filters.locked && `is:${filters.locked}`,
    qualifier('reason', filters.reason.replace('_', ' ')),
    qualifier('review-requested', filters.reviewer),
    filters.review && `review:${reviews[filters.review]}`,
    qualifier('status', filters.checks),
    qualifier('base', filters.base),
    qualifier('head', filters.head),
    qualifier(filters.dateBy, date),
    `sort:${filters.sort}`,
  ]
  return terms.filter(Boolean).join(' ')
}

/** GitHub executes custom queries as entered. An empty custom query uses the current list filters. */
export function githubSearchUrl(custom: string, query: string, filters: WorkFilters, view: InboxView, repos: readonly string[] = []) {
  const url = new URL('https://github.com/search')
  url.searchParams.set('q', custom.trim() || filterQuery(query, filters, usesStatus(view), repos, view))
  url.searchParams.set('type', 'issues')
  return url.href
}

const names = {
  author: 'author', assignee: 'assignee', milestone: 'milestone',
  base: 'base', head: 'head', 'review-requested': 'reviewer', '-label': 'excludeLabel', type: 'issueType',
} as const
const missing = { label: 'missingLabel', assignee: 'missingAssignee', milestone: 'missingMilestone' } as const
const reviews = { approved: 'APPROVED', changes_requested: 'CHANGES_REQUESTED', required: 'REVIEW_REQUIRED' } as const
const sorts = ['updated-desc', 'updated-asc', 'created-desc', 'created-asc'] as const
const checks = ['success', 'failure', 'pending'] as const
const reasons = ['completed', 'not_planned', 'duplicate'] as const
const dates = ['created', 'updated', 'closed', 'merged'] as const
const states = ['open', 'closed', 'draft', 'merged', 'unmerged'] as const
export const localFilterValues = {
  states, sorts, checks, reasons, dates,
  reviews: Object.keys(reviews),
  missing: Object.keys(missing),
}
const contains = <T extends string>(values: readonly T[], value: string): value is T => values.some(option => option === value)
const owns = <T extends object>(map: T, key: PropertyKey): key is keyof T => Object.hasOwn(map, key)
const unquote = (value: string) => value.startsWith('"') ? value.slice(1, -1).replace(/\\(["\\])/g, '$1') : value
function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function dateRange(value: string) {
  const [from, to, ...extra] = value.split('..')
  if (to !== undefined) return !extra.length && isDay(from) && isDay(to) ? { from, to } : null
  if (value.startsWith('>=') && isDay(value.slice(2))) return { from: value.slice(2) }
  if (value.startsWith('<=') && isDay(value.slice(2))) return { to: value.slice(2) }
  return isDay(value) ? { from: value, to: value } : null
}

/** Read the qualifiers GitDeck can evaluate from the synced list. */
export function parseFilterQuery(source: string, login?: string | null): { query: string; filters: WorkFilters; repos: string[] } | { error: string } {
  const filters: WorkFilters = { ...defaultFilters, status: source.trim() ? 'all' : defaultFilters.status }
  const text: string[] = []
  const labels: string[] = []
  const selectedStates = new Set<WorkFilters['status']>()
  const repos = new Set<string>()
  let end = 0
  for (const match of source.matchAll(/(?:[^"\s]+|"(?:\\.|[^"\\])*")+/g)) {
    if (source.slice(end, match.index).trim()) return { error: 'Close the quoted value before applying the query.' }
    const token = match[0]
    end = match.index + token.length
    if (token === 'AND') continue
    const separator = token.startsWith('"') ? -1 : token.indexOf(':')
    if (separator < 0 && !/^(AND|OR|NOT|[()])$/.test(token)) {
      text.push(unquote(token))
      continue
    }
    const key = token.slice(0, separator).toLowerCase()
    const value = unquote(token.slice(separator + 1))
    const normalized = value.toLowerCase()
    if (!value) return { error: `Enter a value for ${key}:` }
    if ((key === 'is' || key === 'type') && (normalized === 'issue' || normalized === 'pr')) {
      const kind = normalized === 'issue' ? 'issue' : 'pull_request'
      if (filters.kind && filters.kind !== kind) return { error: 'Select one item type, or run the query on GitHub.' }
      filters.kind = kind
    } else if ((key === 'is' || key === 'state') && contains(states, normalized)) {
      selectedStates.add(normalized)
    } else if (key === 'is' && (normalized === 'locked' || normalized === 'unlocked')) {
      filters.locked = normalized
    } else if (key === 'repo') {
      repos.add(normalized)
    } else if (key === 'label' && (!value.includes(',') || token[separator + 1] === '"')) {
      labels.push(value)
    } else if (owns(names, key) && (!filters[names[key]] || filters[names[key]] === value)) {
      const person = key === 'author' || key === 'assignee' || key === 'review-requested'
      if (person && normalized === '@me') {
        if (!login) return { error: 'Sign in to GitHub to use @me in a filter.' }
        filters[names[key]] = login
      } else {
        filters[names[key]] = person ? value.replace(/^@/, '') : value
      }
    } else if (key === 'no' && owns(missing, normalized)) {
      filters[missing[normalized]] = true
    } else if (key === 'review' && owns(reviews, normalized)) {
      filters.review = reviews[normalized]
    } else if (key === 'status' && contains(checks, normalized)) {
      filters.checks = normalized
    } else if (key === 'sort' && contains(sorts, normalized)) {
      filters.sort = normalized
    } else if (key === 'reason' && contains(reasons, normalized.replaceAll(' ', '_'))) {
      filters.reason = normalized.replaceAll(' ', '_') as WorkFilters['reason']
    } else if (contains(dates, key)) {
      const range = dateRange(value)
      if (!range || ((filters.from || filters.to) && filters.dateBy !== key)) {
        return { error: 'Use one date field and YYYY-MM-DD dates, or run the query on GitHub.' }
      }
      Object.assign(filters, range, { dateBy: key })
    } else {
      return { error: `Use Search on GitHub for ${token}.` }
    }
  }
  if (source.slice(end).trim()) return { error: 'Close the quoted value before applying the query.' }
  if (selectedStates.has('unmerged') || selectedStates.has('merged')) selectedStates.delete('closed')
  if (selectedStates.size > 1) return { error: 'Select one item state, or run the query on GitHub.' }
  if (filters.from && filters.to && filters.from > filters.to) return { error: 'Choose an end date on or after the start date.' }
  const [label = '', ...additionalLabels] = [...new Set(labels)]
  return { query: text.join(' '), filters: { ...filters, status: [...selectedStates][0] ?? filters.status, label, additionalLabels: additionalLabels.sort() }, repos: [...repos] }
}
