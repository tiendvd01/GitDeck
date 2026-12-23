import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { BookmarkPlus, Check, ChevronDown, ListFilter } from 'lucide-react'
import type { Repository, WorkItem } from '@/api'
import { FormDialog, type FormDialogState } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { SearchInput } from '@/components/shared/search-input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { keys } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { AdvancedFilters, advancedFilterCount } from './advanced-filters'
import type { FilterApplyResult } from './filter-query-input'
import { filterQuery } from './github-search'
import { defaultFilters, isActiveFilter, type StatusScope, type WorkFilters } from './triage'
import { UserAvatar } from './work-item-meta'

const statusLabels = { open: 'Open', closed: 'Closed', all: 'All' } as const

function FilterField({ label, placeholder, value, options, showAvatar, onChange }: {
  label: string
  placeholder: string
  value: string
  options: string[]
  showAvatar?: boolean
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const id = useId()
  const listId = `${id}-options`
  const activeOption = useRef<HTMLLIElement>(null)
  const term = search.trim().toLowerCase()
  const choices = value && !options.includes(value) ? ['', value, ...options] : ['', ...options]
  const matches = choices.filter(option => (option || placeholder).toLowerCase().includes(term))
  const activeIndex = highlighted === null ? -1 : matches.indexOf(highlighted)

  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, highlighted])

  const select = (option: string) => {
    onChange(option)
    setOpen(false)
  }
  const renderOption = (option: string) => <>
    {showAvatar && option && <span aria-hidden="true" className="inline-flex shrink-0"><UserAvatar name={option} size={16} /></span>}
    <span className="min-w-0 flex-1 truncate" title={option || placeholder}>{option || placeholder}</span>
  </>

  return <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
    <span id={`${id}-label`}>{label}</span>
    <Popover open={open} onOpenChange={next => {
      setOpen(next)
      if (next) { setSearch(''); setHighlighted(null) }
    }}>
      <PopoverTrigger asChild>
        <Button aria-label={`${label} ${value || placeholder}`} className={cn('h-7 min-w-0 shrink justify-start border-input px-2.5 text-left font-normal', showAvatar ? 'w-32' : 'w-24')}>
          {renderOption(value)}
          <ChevronDown size={13} aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={`${label} filter`}
        className="flex max-h-(--radix-popover-content-available-height) w-56 max-w-(--radix-popover-content-available-width) flex-col gap-1.5 p-1.5">
        <SearchInput role="combobox" aria-label={`Search ${label.toLowerCase()}s`} aria-autocomplete="list" aria-expanded="true"
          aria-controls={listId} aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          placeholder={`Search ${label.toLowerCase()}s…`} autoComplete="off" spellCheck={false}
          containerClassName="h-7 shrink-0" value={search} onChange={event => {
            setSearch(event.target.value)
            setHighlighted(null)
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
              event.preventDefault()
              const step = event.key === 'ArrowDown' ? 1 : -1
              const next = activeIndex < 0 ? (step > 0 ? 0 : matches.length - 1) : (activeIndex + step + matches.length) % matches.length
              setHighlighted(matches[next])
            } else if (event.key === 'Enter' && (activeIndex >= 0 || (term && matches.length === 1))) {
              event.preventDefault()
              select(matches[Math.max(0, activeIndex)])
            }
          }} />
        <ul id={listId} role="listbox" aria-labelledby={`${id}-label`} className="min-h-0 max-h-60 overflow-y-auto overscroll-contain">
          {matches.map((option, index) => <li key={option} id={`${listId}-${index}`} role="option" aria-selected={option === value}
            ref={index === activeIndex ? activeOption : undefined} onMouseDown={event => event.preventDefault()} onClick={() => select(option)}
            className={cn('flex min-h-7 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-accent', index === activeIndex && 'bg-accent')}>
            {renderOption(option)}
            {option === value && <Check size={13} aria-hidden="true" className="shrink-0 text-primary" />}
          </li>)}
        </ul>
        {!matches.length && <p role="status" className="px-2 pb-2 text-center text-xs text-muted-foreground">No matches</p>}
      </PopoverContent>
    </Popover>
  </div>
}

export function activeFilterCount(filters: WorkFilters) {
  return (Object.keys(defaultFilters) as (keyof WorkFilters)[]).filter(key => isActiveFilter(filters, key)).length
}

export function FilterBar({ searchRef, query, onSearch, busy, filters, onChange, labels, assignees, assigneeApplies, statusApplies, openOnly, items, repositories, login,
  repoSlugs, onReset, onSaveView, onSearchGitHub, onApplyQuery }: {
  searchRef: RefObject<HTMLInputElement>
  query: string
  onSearch: (query: string) => void
  busy: boolean
  filters: WorkFilters
  onChange: (filters: WorkFilters) => void
  labels: string[]
  assignees: string[]
  assigneeApplies: boolean
  statusApplies: boolean
  openOnly: boolean
  items: WorkItem[]
  repositories: Repository[]
  login: string | null
  repoSlugs: readonly string[]
  /** Clears the text and the filter options; the repositories stay. */
  onReset: () => void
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
        busy={busy} shortcut={keys('⌘', 'F')}
        value={query} onChange={event => onSearch(event.target.value)} onClear={() => onSearch('')}
        onKeyDown={event => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          if (query) onSearch('')
          else event.currentTarget.blur()
        }} />
      {openOnly ? null : statusApplies ? <ToggleGroup type="single" aria-label="Status" value={filters.status}
        onValueChange={value => { if (value) onChange({ ...filters, status: value as StatusScope }) }}>
        {Object.entries(statusLabels).map(([value, label]) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
      </ToggleGroup> : <span className="text-xs text-muted-foreground">All statuses</span>}
      <FilterField label="Label" placeholder="All labels" value={filters.label} options={labels} onChange={label => onChange({ ...filters, label })} />
      {assigneeApplies && <FilterField label="Assignee" placeholder="Anyone" value={filters.assignee} options={assignees} showAvatar onChange={assignee => onChange({ ...filters, assignee })} />}
      <div className="ml-auto flex items-center gap-1">
        <Button type="button" aria-expanded={expanded} aria-controls={expanded ? advancedId : undefined}
          variant={expanded || activeAdvanced ? 'default' : 'outline'} onClick={() => setExpanded(open => !open)}>
          <ListFilter size={14} aria-hidden="true" /> More filters
          {activeAdvanced > 0 && <Badge variant="accent" aria-hidden="true">{activeAdvanced}</Badge>}
          <ChevronDown size={13} aria-hidden="true" className={cn(expanded && 'rotate-180')} />
        </Button>
        {(query || activeFilterCount(filters) > 0) && <Button variant="ghost" aria-label="Reset filter options" onClick={onReset}>Reset</Button>}
        <Button variant="ghost" disabled={!onSaveView} onClick={onSaveView}>
          <BookmarkPlus size={14} aria-hidden="true" /> Save as view…
        </Button>
      </div>
    </div>
    {expanded && <AdvancedFilters id={advancedId} items={items} repositories={repositories} login={login} statusApplies={statusApplies} openOnly={openOnly} assigneeApplies={assigneeApplies}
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
