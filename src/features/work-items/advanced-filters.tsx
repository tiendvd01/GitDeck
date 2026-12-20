import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { defaultFilters, isActiveFilter, type WorkFilters } from './triage'

type FilterKey = keyof WorkFilters
const quickKeys: FilterKey[] = ['status', 'label', 'assignee']

export function advancedFilterCount(filters: WorkFilters) {
  return (Object.keys(defaultFilters) as FilterKey[]).filter(key =>
    !quickKeys.includes(key) && isActiveFilter(filters, key),
  ).length + Number(filters.status !== 'open' && filters.status !== 'closed' && filters.status !== 'all')
}

export function AdvancedFilters({ id, filters, onSearchGitHub, serializedQuery, onApplyQuery }: {
  id: string
  filters: WorkFilters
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
  const invalidRange = !!filters.from && !!filters.to && filters.from > filters.to
  const error = queryError ?? (invalidRange && draft === serializedQuery ? 'Choose an end date on or after the start date.' : null)
  return <div id={id} role="group" aria-label="Advanced filters"
    className="flex min-w-0 flex-col gap-1.5 border-t border-border-subtle px-4 py-2.5">
    <form onSubmit={event => {
      event.preventDefault()
      const error = onApplyQuery(draft)
      setQueryError(error)
    }} className="flex flex-wrap items-end gap-2">
      <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium text-subtle-foreground">
        Filter query
        <Input className="h-8 font-mono text-[13px]" value={draft} autoComplete="off" spellCheck={false}
          aria-invalid={!!error} aria-describedby={error ? `${id}-query-error` : undefined}
          onChange={event => { setDraft(event.target.value); setQueryError(null) }}
          placeholder="is:issue state:open sort:updated-desc" />
      </label>
      <Button type="submit" variant="default" className="h-8" disabled={draft === serializedQuery}>Apply</Button>
      <Button className="h-8" disabled={invalidRange && draft === serializedQuery}
        onClick={() => onSearchGitHub(draft === serializedQuery ? '' : draft)}>
        <ExternalLink aria-hidden="true" /> Search on GitHub
      </Button>
    </form>
    {error && <p id={`${id}-query-error`} role="alert" className="text-xs text-destructive">{error}</p>}
  </div>
}
