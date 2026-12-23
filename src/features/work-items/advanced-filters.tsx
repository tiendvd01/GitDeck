import { useMemo, useRef } from 'react'
import { CalendarDays, CircleDot, ExternalLink, GitBranch, ListFilter, Tag, User } from 'lucide-react'
import type { Repository, WorkItem } from '@/api'
import { Button } from '@/components/ui/button'
import { FilterQueryInput, type FilterApplyResult, type FilterField } from './filter-query-input'
import { localFilterValues } from './github-search'
import { defaultFilters, isActiveFilter, type WorkFilters } from './triage'

type FilterKey = keyof WorkFilters
const quickKeys: FilterKey[] = ['status', 'label', 'assignee']

export function advancedFilterCount(filters: WorkFilters) {
  return (Object.keys(defaultFilters) as FilterKey[]).filter(key =>
    !quickKeys.includes(key) && isActiveFilter(filters, key),
  ).length + Number(filters.status !== 'open' && filters.status !== 'closed' && filters.status !== 'all')
}

function filterFields(items: WorkItem[], repositories: Repository[], login: string | null, statusApplies: boolean, openOnly: boolean, assigneeApplies: boolean): FilterField[] {
  const values = (entries: (string | null | undefined)[]) => [...new Set(entries.filter((entry): entry is string => !!entry))]
    .sort((a, b) => a.localeCompare(b))
  const people = (entries: (string | null | undefined)[]) => [...(login ? ['@me'] : []), ...values(entries)]
  const states = !statusApplies ? [] : openOnly ? ['open', 'draft'] : localFilterValues.states
  const today = new Date().toISOString().slice(0, 10)
  return [
    { key: 'repo', label: 'Repository', icon: GitBranch, values: values(repositories.map(repo => repo.slug)) },
    { key: 'is', label: 'Is', icon: CircleDot, values: ['issue', 'pr', ...states, 'locked', 'unlocked'] },
    ...(statusApplies ? [{ key: 'state', label: 'State', icon: CircleDot, values: states }] : []),
    ...(assigneeApplies ? [{ key: 'assignee', label: 'Assignee', icon: User, values: people(items.flatMap(item => item.assignees)) }] : []),
    { key: 'author', label: 'Author', icon: User, values: people(items.map(item => item.author)) },
    { key: 'label', label: 'Label', icon: Tag, values: values(items.flatMap(item => item.labels)) },
    { key: 'type', label: 'Issue type', icon: ListFilter, values: values(items.map(item => item.filterMetadata?.issueType)) },
    { key: 'milestone', label: 'Milestone', icon: Tag, values: values(items.map(item => item.filterMetadata?.milestone)) },
    { key: 'review-requested', label: 'Requested reviewer', icon: User, values: people(items.flatMap(item => item.requestedReviewers)) },
    { key: 'review', label: 'Review status', icon: CircleDot, values: localFilterValues.reviews },
    { key: 'status', label: 'Checks', icon: CircleDot, values: localFilterValues.checks },
    { key: 'base', label: 'Base branch', icon: GitBranch, values: values(items.map(item => item.baseRef)) },
    { key: 'head', label: 'Head branch', icon: GitBranch, values: values(items.map(item => item.filterMetadata?.headRef)) },
    { key: 'no', label: 'Missing field', icon: ListFilter, values: localFilterValues.missing.filter(field => assigneeApplies || field !== 'assignee') },
    { key: 'reason', label: 'Issue close reason', icon: ListFilter, values: localFilterValues.reasons },
    { key: 'sort', label: 'Sort', icon: ListFilter, values: localFilterValues.sorts },
    ...localFilterValues.dates.map(key => ({ key, label: key[0].toUpperCase() + key.slice(1), icon: CalendarDays, values: [today] })),
  ]
}

export function AdvancedFilters({ id, items, repositories, login, statusApplies, openOnly, assigneeApplies, filters, onSearchGitHub, serializedQuery, onApplyQuery }: {
  id: string
  items: WorkItem[]
  repositories: Repository[]
  login: string | null
  statusApplies: boolean
  openOnly: boolean
  assigneeApplies: boolean
  filters: WorkFilters
  onSearchGitHub: (query: string) => void
  serializedQuery: string
  onApplyQuery: (query: string) => FilterApplyResult
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const fields = useMemo(() => filterFields(items, repositories, login, statusApplies, openOnly, assigneeApplies), [items, repositories, login, statusApplies, openOnly, assigneeApplies])
  const invalidRange = !!filters.from && !!filters.to && filters.from > filters.to
  return <div id={id} role="group" aria-label="Advanced filters"
    className="flex min-w-0 flex-col gap-1.5 border-t border-border-subtle px-4 py-2.5">
    <FilterQueryInput fields={fields} value={serializedQuery} inputRef={inputRef} onApply={onApplyQuery}
      label="Filter query" clearLabel="Clear filter query" negatedFields={['label']}
      valueError={invalidRange ? 'Choose an end date on or after the start date.' : null}
      actions={draft => {
        const changed = draft.trim() !== serializedQuery
        return <Button className="h-8" disabled={invalidRange && !changed} onClick={() => onSearchGitHub(changed ? draft : '')}>
          <ExternalLink size={13} aria-hidden="true" />Search on GitHub
        </Button>
      }} />
  </div>
}
