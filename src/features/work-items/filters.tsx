import type { RefObject } from 'react'
import { BookmarkPlus } from 'lucide-react'
import { FormDialog, type FormDialogState } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { SearchInput } from '@/components/shared/search-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { keys } from '@/lib/platform'
import { defaultFilters, type StatusScope, type WorkFilters } from './triage'

const statusLabels: Record<StatusScope, string> = { open: 'Open', closed: 'Closed', all: 'All' }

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
  return Number(filters.status !== defaultFilters.status) + Number(!!filters.label) + Number(!!filters.assignee)
}

export function FilterBar({ searchRef, query, onSearch, busy, filters, onChange, labels, assignees, statusApplies, onSaveView }: {
  searchRef: RefObject<HTMLInputElement>
  query: string
  onSearch: (query: string) => void
  busy: boolean
  filters: WorkFilters
  onChange: (filters: WorkFilters) => void
  labels: string[]
  assignees: string[]
  statusApplies: boolean
  /** Saves what the list shows as a named view; without it there is nothing to save. */
  onSaveView?: () => void
}) {
  return <div role="group" aria-label="Filters" data-slot="work-filter-bar"
    className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 border-b bg-muted px-4 py-2">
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
      {(Object.keys(statusLabels) as StatusScope[]).map(value => <ToggleGroupItem key={value} value={value}>{statusLabels[value]}</ToggleGroupItem>)}
    </ToggleGroup> : <span className="text-xs text-muted-foreground">All statuses</span>}
    <FilterField label="Label" placeholder="All labels" value={filters.label} options={labels} onChange={label => onChange({ ...filters, label })} />
    <FilterField label="Assignee" placeholder="Anyone" value={filters.assignee} options={assignees} onChange={assignee => onChange({ ...filters, assignee })} />
    <div className="ml-auto flex items-center gap-1">
      {activeFilterCount(filters) > 0 && <Button variant="ghost" aria-label="Reset filter options" onClick={() => onChange(defaultFilters)}>Reset</Button>}
      <Button variant="ghost" disabled={!onSaveView} onClick={onSaveView}>
        <BookmarkPlus size={14} aria-hidden="true" /> Save as view…
      </Button>
    </div>
  </div>
}

/** Asks for the name of a saved view: a new one, or the one named `rename`. */
export function SavedViewDialog({ rename, ...form }: FormDialogState & { rename?: string }) {
  return <FormDialog title={rename ? 'Rename view' : 'Save as view'} submitLabel={rename ? 'Rename' : 'Save view'} {...form}>
    <FormField label="Name">
      <Input data-initial-focus="" name="name" defaultValue={rename} maxLength={60} autoComplete="off" />
    </FormField>
    {!rename && <p className="text-xs leading-relaxed text-muted-foreground">The view keeps the current Inbox view, text filter, filter options and repository, and appears under Saved in the sidebar.</p>}
  </FormDialog>
}
