import { useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react'
import { CalendarDays, CircleDot, GitBranch, ListFilter, Tag, User } from 'lucide-react'
import type { ProjectBoard, ProjectCard } from '@/api'
import { plural } from '@/lib/format'
import { FilterQueryInput, type FilterField } from './filter-query-input'

type ItemValues = { assignees: string[]; labels: string[]; repositories: string[] }

const ordered = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b))

function rememberValues(cards: ProjectCard[], previous?: ItemValues): ItemValues {
  return {
    assignees: ordered([...(previous?.assignees ?? []), ...cards.flatMap(card => card.assignees)]),
    labels: ordered([...(previous?.labels ?? []), ...cards.flatMap(card => card.labels ?? [])]),
    repositories: ordered([...(previous?.repositories ?? []), ...cards.flatMap(card => card.repo ? [card.repo] : [])]),
  }
}

function filterFields({ fields, columns, field }: ProjectBoard, items: ItemValues): FilterField[] {
  const projectFields: FilterField[] = [
    { key: field.toLowerCase(), label: field, icon: CircleDot, values: columns.map(option => option.name) },
    ...fields.selects.filter(select => select.name !== field).map(select => ({
      key: select.name.toLowerCase(), label: select.name, icon: ListFilter, values: select.options.map(option => option.name),
    })),
    ...fields.iterations.map(iteration => ({
      key: iteration.name.toLowerCase(), label: iteration.name, icon: CalendarDays,
      values: ['@current', '@previous', '@next', ...iteration.iterations.map(entry => entry.title)],
    })),
    ...fields.dates.map(date => ({ key: date.toLowerCase(), label: date, icon: CalendarDays, values: ['@today'] })),
  ]
  const missingFields = ['assignee', 'label', ...projectFields.map(entry => entry.key)]
  return [
    { key: 'is', label: 'Is', icon: CircleDot, values: ['issue', 'pr', 'draft', 'open', 'closed', 'merged'] },
    { key: 'assignee', label: 'Assignee', icon: User, values: ['@me', ...items.assignees] },
    { key: 'label', label: 'Label', icon: Tag, values: items.labels },
    { key: 'repo', label: 'Repository', icon: GitBranch, values: items.repositories },
    ...projectFields,
    { key: 'no', label: 'Missing field', icon: ListFilter, values: missingFields },
    { key: 'has', label: 'Has field', icon: ListFilter, values: missingFields },
  ]
}

export function ProjectFilter({ board, value, inputRef, onApply, children }: {
  board: ProjectBoard
  value: string
  inputRef: RefObject<HTMLInputElement>
  onApply: (filter: string) => void
  children?: ReactNode
}) {
  const [knownItems, setKnownItems] = useState(() => rememberValues(board.cards))
  // Keep values discovered earlier in this project available after a filter narrows its cards.
  useEffect(() => setKnownItems(previous => rememberValues(board.cards, previous)), [board.cards])
  const fields = useMemo(() => filterFields(board, knownItems), [board, knownItems])
  return <FilterQueryInput fields={fields} value={value} inputRef={inputRef} onApply={onApply}
    formLabel="Project filters" label="Filter project items" clearLabel="Clear project filter"
    className="glass relative z-10 shrink-0 rounded-pane bg-glass-chrome px-2.5 py-2"
    idle={<output aria-label="Matching project items" title={plural(board.cards.length, 'item')}
      className="rounded-full bg-secondary px-1.5 text-[11px] text-subtle-foreground tabular-nums">{board.cards.length}</output>}
    actions={() => children} />
}
