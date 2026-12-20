import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ExternalLink } from 'lucide-react'
import type { WorkItem } from '@/api'
import { SearchInput } from '@/components/shared/search-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { defaultFilters, isActiveFilter, type WorkFilters } from './triage'

type Choice = readonly [value: string, label: string]

const sortOptions: Choice[] = [
  ['updated-desc', 'Recently updated'], ['updated-asc', 'Least recently updated'],
  ['created-desc', 'Newest created'], ['created-asc', 'Oldest created'],
]

export const statusOptions: Choice[] = [
  ['open', 'Open'], ['closed', 'Closed'], ['all', 'All'], ['draft', 'Draft PRs'],
  ['merged', 'Merged PRs'], ['unmerged', 'Closed without merging'],
]

function choices(values: Iterable<string | null | undefined>): Choice[] {
  return [...new Set(values)].filter((value): value is string => !!value)
    .sort((a, b) => a.localeCompare(b)).map(value => [value, value])
}

type FilterKey = keyof WorkFilters
type SelectKey = Exclude<FilterKey, 'missingLabel' | 'missingAssignee' | 'missingMilestone' | 'additionalLabels'>
const quickKeys: FilterKey[] = ['status', 'label', 'assignee']

export function advancedFilterCount(filters: WorkFilters) {
  return (Object.keys(defaultFilters) as FilterKey[]).filter(key =>
    !quickKeys.includes(key) && isActiveFilter(filters, key),
  ).length + Number(filters.status !== 'open' && filters.status !== 'closed' && filters.status !== 'all')
}

function AdditionalLabels({ labels, selected, onChange }: { labels: Choice[]; selected: string[]; onChange: (labels: string[]) => void }) {
  const [query, setQuery] = useState('')
  const visible = [...new Set([...selected, ...labels.map(([label]) => label)])].filter(label => label.toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="flex min-w-0 flex-col gap-1 text-xs text-subtle-foreground">
    <span>Additional labels</span>
    <Popover onOpenChange={() => setQuery('')}>
      <PopoverTrigger asChild>
        <Button className="h-7 justify-between font-normal" aria-label="Additional labels">
          <span className="truncate">{selected.length ? `${selected.length} selected` : 'None'}</span><ChevronDown size={13} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Additional labels" className="flex w-60 flex-col gap-1.5 p-2">
        <SearchInput autoFocus aria-label="Search labels" placeholder="Search labels" value={query} onChange={event => setQuery(event.target.value)} />
        <div className="max-h-48 overflow-auto">
          {visible.map(label => <label key={label} className="flex min-h-7 items-center gap-2 rounded-sm px-1.5 text-xs hover:bg-accent">
            <input type="checkbox" className="accent-primary-solid" checked={selected.includes(label)} onChange={event =>
              onChange(event.target.checked ? [...selected, label].sort() : selected.filter(value => value !== label))} />
            <span className="min-w-0 truncate" title={label}>{label}</span>
          </label>)}
          {!visible.length && <p className="p-1.5 text-xs text-muted-foreground">No matching labels.</p>}
        </div>
      </PopoverContent>
    </Popover>
  </div>
}

function Fields({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-xs font-semibold text-foreground">{title}</legend>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-2.5">{children}</div>
  </fieldset>
}

export function AdvancedFilters({ id, items, filters, onChange, statusApplies, onSearchGitHub, serializedQuery, onApplyQuery }: {
  id: string
  items: WorkItem[]
  filters: WorkFilters
  onChange: (filters: WorkFilters) => void
  statusApplies: boolean
  onSearchGitHub: (query: string) => void
  serializedQuery: string
  onApplyQuery: (query: string) => string | null
}) {
  const [draft, setDraft] = useState(serializedQuery)
  const [queryError, setQueryError] = useState<string | null>(null)
  useEffect(() => {
    setDraft(serializedQuery)
    setQueryError(null)
  }, [serializedQuery])
  const options = useMemo(() => ({
    authors: choices(items.map(item => item.author)),
    labels: choices(items.flatMap(item => item.labels)),
    milestones: choices(items.map(item => item.filterMetadata?.milestone)),
    issueTypes: choices(items.map(item => item.filterMetadata?.issueType)),
    reviewers: choices(items.flatMap(item => item.requestedReviewers)),
    base: choices(items.map(item => item.baseRef)),
    head: choices(items.map(item => item.filterMetadata?.headRef)),
  }), [items])
  const set = <K extends FilterKey,>(key: K, value: WorkFilters[K]) => onChange({ ...filters, [key]: value })
  const select = <K extends SelectKey,>(
    key: K, label: string, values: Choice[], placeholder?: string,
  ) => {
    const value = filters[key]
    return <label className="flex min-w-0 flex-col gap-1 text-xs text-subtle-foreground">
      {label}
      <NativeSelect className="truncate" value={value} onChange={event => set(key, event.target.value as WorkFilters[K])}>
        {placeholder && <option value="">{placeholder}</option>}
        {value && !values.some(([choice]) => choice === value) && <option value={value}>{value}</option>}
        {values.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </NativeSelect>
    </label>
  }
  const invalidRange = !!filters.from && !!filters.to && filters.from > filters.to
  return <div id={id} role="group" aria-label="Advanced filters"
    className="flex max-h-[45vh] min-w-0 flex-col gap-3 overflow-auto overscroll-contain border-t border-border-subtle px-4 py-3">
    <form onSubmit={event => {
      event.preventDefault()
      const error = onApplyQuery(draft)
      setQueryError(error)
    }} className="flex flex-wrap items-end gap-2">
      <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium text-subtle-foreground">
        Filter query
        <Input className="h-8 font-mono text-[13px]" value={draft} autoComplete="off" spellCheck={false}
          aria-invalid={!!queryError} aria-describedby={queryError ? `${id}-query-error` : undefined}
          onChange={event => { setDraft(event.target.value); setQueryError(null) }}
          placeholder="is:issue state:open sort:updated-desc" />
      </label>
      <Button type="submit" variant="default" className="h-8" disabled={draft === serializedQuery}>Apply</Button>
      <Button className="h-8" disabled={invalidRange && draft === serializedQuery}
        onClick={() => onSearchGitHub(draft === serializedQuery ? '' : draft)}>
        <ExternalLink aria-hidden="true" /> Search on GitHub
      </Button>
    </form>
    {queryError && <p id={`${id}-query-error`} role="alert" className="text-xs text-destructive">{queryError}</p>}
    <Fields title="Issues and pull requests">
      {select('kind', 'Item type', [['issue', 'Issues'], ['pull_request', 'Pull requests']], 'All items')}
      {statusApplies && select('status', 'Item state', statusOptions)}
      {select('author', 'Author', options.authors, 'Anyone')}
      {select('issueType', 'Issue type', options.issueTypes, 'All issue types')}
      {select('milestone', 'Milestone', options.milestones, 'All milestones')}
      <AdditionalLabels labels={options.labels} selected={filters.additionalLabels} onChange={labels => set('additionalLabels', labels)} />
      {select('excludeLabel', 'Exclude label', options.labels, 'None')}
      {select('locked', 'Conversation', [['locked', 'Locked'], ['unlocked', 'Unlocked']], 'Any')}
      {select('reason', 'Issue close reason', [['completed', 'Completed'], ['not_planned', 'Not planned'], ['duplicate', 'Duplicate']], 'Any')}
      {select('sort', 'Sort by', sortOptions)}
    </Fields>
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-subtle-foreground">
      {([['missingLabel', 'No labels'], ['missingAssignee', 'Unassigned'], ['missingMilestone', 'No milestone']] as const).map(([key, label]) =>
        <label key={key} className="flex items-center gap-1.5">
          <input type="checkbox" className="accent-primary-solid" checked={filters[key]} onChange={event => set(key, event.target.checked)} />
          {label}
        </label>)}
    </div>
    <Fields title="Pull requests">
      {select('reviewer', 'Requested reviewer', options.reviewers, 'Anyone')}
      {select('review', 'Review status', [['REVIEW_REQUIRED', 'Review required'], ['APPROVED', 'Approved'], ['CHANGES_REQUESTED', 'Changes requested']], 'Any')}
      {select('checks', 'Checks', [['success', 'Passed'], ['failure', 'Failed'], ['pending', 'Pending']], 'Any')}
      {select('base', 'Base branch', options.base, 'Any branch')}
      {select('head', 'Head branch', options.head, 'Any branch')}
    </Fields>
    <Fields title="Date range">
      {select('dateBy', 'Date field', [['updated', 'Updated'], ['created', 'Created'], ['closed', 'Closed'], ['merged', 'Merged']])}
      {(['from', 'to'] as const).map(key => <label key={key} className="flex min-w-0 flex-col gap-1 text-xs text-subtle-foreground">
        {key === 'from' ? 'From' : 'Through'}
        <Input type="date" aria-invalid={invalidRange || undefined} value={filters[key]}
          onChange={event => set(key, event.target.value)} />
      </label>)}
    </Fields>
    {invalidRange && <p role="alert" className="text-xs text-destructive">Choose an end date on or after the start date.</p>}
  </div>
}
