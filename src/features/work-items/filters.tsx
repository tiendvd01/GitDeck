import { useId, useState, type RefObject } from 'react'
import { BookmarkPlus, ChevronDown, ListFilter } from 'lucide-react'
import type { Repository, WorkItem } from '@/api'
import { FormDialog, type FormDialogState } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { SearchInput } from '@/components/shared/search-input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { keys } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { AdvancedFilters, advancedFilterCount } from './advanced-filters'
import type { FilterApplyResult } from './filter-query-input'
import { filterQuery } from './github-search'
import { defaultFilters, isActiveFilter, type StatusScope, type WorkFilters } from './triage'

const statusLabels = { open: 'Open', closed: 'Closed', all: 'All' } as const

function FilterField({ label, placeholder, value, options, onChange }: {
  label: string
  placeholder: string
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  return <label className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
    <span>{label}</span>
    <NativeSelect className="w-24 max-w-full truncate font-normal" value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {value && !options.includes(value) && <option value={value}>{value}</option>}
      {options.map(option => <option key={option} value={option}>{option}</option>)}
    </NativeSelect>
  </label>
}

export function activeFilterCount(filters: WorkFilters) {
  return (Object.keys(defaultFilters) as (keyof WorkFilters)[]).filter(key => isActiveFilter(filters, key)).length
}

export function FilterBar({ searchRef, query, onSearch, busy, filters, onChange, labels, assignees, statusApplies, items, repositories, login,
  repoSlugs, onSaveView, onSearchGitHub, onApplyQuery }: {
  searchRef: RefObject<HTMLInputElement>
  query: string
  onSearch: (query: string) => void
  busy: boolean
  filters: WorkFilters
  onChange: (filters: WorkFilters) => void
  labels: string[]
  assignees: string[]
  statusApplies: boolean
  items: WorkItem[]
  repositories: Repository[]
  login: string | null
  repoSlugs: readonly string[]
  /** Saves what the list shows as a named view; without it there is nothing to save. */
  onSaveView?: () => void
  onSearchGitHub: (query: string) => void
  onApplyQuery: (query: string) => FilterApplyResult
}) {
  const [expanded, setExpanded] = useState(false)
  const advancedId = useId()
  const activeAdvanced = advancedFilterCount(filters)
  return <div role="group" aria-label="Filters" data-slot="work-filter-bar"
    className="shrink-0 border-b bg-muted">
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 px-4 py-2">
      <SearchInput ref={searchRef} aria-label="Filter issues and pull requests" placeholder="Search items"
        containerClassName="h-8 max-w-56 flex-[1_0_10rem] border border-input bg-background text-[13px] focus-within:border-ring"
        className="placeholder:text-subtle-foreground" busy={busy} shortcut={keys('⌘', 'F')}
        value={query} onChange={event => onSearch(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          if (query) onSearch('')
          else event.currentTarget.blur()
        }} />
      {statusApplies ? <ToggleGroup type="single" aria-label="Status" value={filters.status}
        onValueChange={value => { if (value) onChange({ ...filters, status: value as StatusScope }) }}>
        {Object.entries(statusLabels).map(([value, label]) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
      </ToggleGroup> : <span className="text-xs text-muted-foreground">All statuses</span>}
      <FilterField label="Label" placeholder="All labels" value={filters.label} options={labels} onChange={label => onChange({ ...filters, label })} />
      <FilterField label="Assignee" placeholder="Anyone" value={filters.assignee} options={assignees} onChange={assignee => onChange({ ...filters, assignee })} />
      <div className="ml-auto flex items-center gap-1">
        <Button type="button" aria-expanded={expanded} aria-controls={expanded ? advancedId : undefined}
          variant={expanded || activeAdvanced ? 'default' : 'outline'} onClick={() => setExpanded(open => !open)}>
          <ListFilter size={14} aria-hidden="true" /> More filters
          {activeAdvanced > 0 && <Badge variant="accent" aria-hidden="true">{activeAdvanced}</Badge>}
          <ChevronDown size={13} aria-hidden="true" className={cn(expanded && 'rotate-180')} />
        </Button>
        {activeFilterCount(filters) > 0 && <Button variant="ghost" aria-label="Reset filter options" onClick={() => onChange(defaultFilters)}>Reset</Button>}
        <Button variant="ghost" disabled={!onSaveView} onClick={onSaveView}>
          <BookmarkPlus size={14} aria-hidden="true" /> Save as view…
        </Button>
      </div>
    </div>
    {expanded && <AdvancedFilters id={advancedId} items={items} repositories={repositories} login={login} statusApplies={statusApplies}
      filters={filters} onSearchGitHub={onSearchGitHub} onApplyQuery={onApplyQuery}
      serializedQuery={filterQuery(query, filters, statusApplies, repoSlugs)} />}
  </div>
}

/** Asks for the name of a saved view: a new one, or the one named `rename`. */
export function SavedViewDialog({ rename, ...form }: FormDialogState & { rename?: string }) {
  return <FormDialog title={rename ? 'Rename view' : 'Save as view'} submitLabel={rename ? 'Rename' : 'Save view'} {...form}>
    <FormField label="Name">
      <Input data-initial-focus="" name="name" defaultValue={rename} maxLength={60} autoComplete="off" />
    </FormField>
    {!rename && <p className="text-xs leading-relaxed text-muted-foreground">The view keeps the current Inbox view, text filter, filter options and repository selection, and appears under Saved in the sidebar.</p>}
  </FormDialog>
}
