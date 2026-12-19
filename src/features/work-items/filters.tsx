import type { ComponentProps } from 'react'
import { BookmarkPlus, SlidersHorizontal } from 'lucide-react'
import { FormDialog, type FormDialogState } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { Badge } from '@/components/ui/badge'
import { Button, IconButton } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { defaultFilters, type StatusScope, type WorkFilters } from './triage'

const statusLabels: Record<StatusScope, string> = { open: 'Open', closed: 'Closed', all: 'All' }

function FilterField({ label, placeholder, children, ...props }: ComponentProps<typeof NativeSelect> & { label: string; placeholder: string }) {
  return <FormField label={label}>
    <NativeSelect {...props}>
      <option value="">{placeholder}</option>
      {children}
    </NativeSelect>
  </FormField>
}

export function activeFilterCount(filters: WorkFilters) {
  return Number(filters.status !== defaultFilters.status) + Number(!!filters.label) + Number(!!filters.assignee)
}

/** Status, label and assignee filters behind the toolbar's filter button. */
export function FilterMenu({ filters, onChange, labels, assignees, statusApplies, onSaveView }: {
  filters: WorkFilters
  onChange: (filters: WorkFilters) => void
  labels: string[]
  assignees: string[]
  statusApplies: boolean
  /** Saves what the list shows as a named view; without it there is nothing to save. */
  onSaveView?: () => void
}) {
  const count = activeFilterCount(filters)
  return <Popover>
    <PopoverTrigger asChild>
      <IconButton label="Filter options" title={count ? `${count} filters on` : 'Filter options'} className={count ? 'relative text-primary hover:text-primary' : 'relative'}>
        <SlidersHorizontal size={15} />
        {count > 0 && <Badge variant="count" className="absolute -top-0.5 -right-0.5 h-3.5 min-w-3.5 px-1 text-[9px]">{count}</Badge>}
      </IconButton>
    </PopoverTrigger>
    <PopoverContent align="end" aria-label="Filter options" className="grid gap-3">
      <FormField label="Status">
        <ToggleGroup type="single" aria-label="Status" value={filters.status} disabled={!statusApplies}
          onValueChange={value => { if (value) onChange({ ...filters, status: value as StatusScope }) }}>
          {(Object.keys(statusLabels) as StatusScope[]).map(value => <ToggleGroupItem key={value} value={value}>{statusLabels[value]}</ToggleGroupItem>)}
        </ToggleGroup>
      </FormField>
      {!statusApplies && <p className="-mt-1.5 text-[11px] text-muted-foreground">Snoozed and Archived show every status.</p>}
      <FilterField label="Label" placeholder="All labels" value={filters.label} onChange={event => onChange({ ...filters, label: event.target.value })}>
        {labels.map(label => <option key={label} value={label}>{label}</option>)}
      </FilterField>
      <FilterField label="Assignee" placeholder="Anyone" value={filters.assignee} onChange={event => onChange({ ...filters, assignee: event.target.value })}>
        {assignees.map(name => <option key={name} value={name}>{name}</option>)}
      </FilterField>
      {count > 0 && <Button variant="link" size="inline" className="justify-self-start text-xs" onClick={() => onChange(defaultFilters)}>Reset filters</Button>}
      <div className="-mx-1.5 -mb-1.5 border-t border-border-subtle pt-1.5">
        <MenuItem disabled={!onSaveView} onClick={onSaveView}><BookmarkPlus />Save as view…</MenuItem>
      </div>
    </PopoverContent>
  </Popover>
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
