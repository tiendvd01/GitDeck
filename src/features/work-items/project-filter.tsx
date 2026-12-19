import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CalendarDays, CircleDot, GitBranch, ListFilter, Search, Tag, User, X, type LucideIcon } from 'lucide-react'
import type { ProjectBoard, ProjectCard } from '@/api'
import { IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type FilterField = { key: string; label: string; icon: LucideIcon; values: string[] }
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

const quoteTerm = (text: string) => /^[\w@./-]+$/u.test(text) ? text : JSON.stringify(text)
const readTerm = (text: string) => text.replace(/^["']|["']$/g, '').replace(/\\(["'\\])/g, '$1').toLowerCase()

/** Find the active field or comma-separated value without treating delimiters inside quotes as syntax. */
function completionAt(query: string, caret: number) {
  const spaces: number[] = []
  const colons: number[] = []
  const commas: number[] = []
  let quote = ''
  for (let index = 0; index < query.length; index++) {
    const character = query[index]
    if (character === '\\') { index++; continue }
    if (quote) {
      if (character === quote) quote = ''
      continue
    }
    if ((character === '"' || character === "'") && (index === 0 || /[\s:,<>=-]/.test(query[index - 1]))) {
      quote = character
    } else if (/\s/.test(character)) spaces.push(index)
    else if (character === ':') colons.push(index)
    else if (character === ',') commas.push(index)
  }

  const tokenStart = (spaces.filter(index => index < caret).at(-1) ?? -1) + 1
  const tokenEnd = spaces.find(index => index >= caret) ?? query.length
  const start = tokenStart + Number(query[tokenStart] === '-')
  const colon = colons.find(index => index >= start && index < tokenEnd)
  if (colon === undefined || caret <= colon) {
    return { start, end: tokenEnd, field: null, prefix: readTerm(query.slice(start, caret)) }
  }

  const afterComma = (commas.filter(index => index > colon && index < caret).at(-1) ?? colon) + 1
  const operator = query.slice(afterComma, caret).match(/^[<>]=?/)?.[0] ?? ''
  const valueStart = afterComma + operator.length
  const valueEnd = commas.find(index => index >= caret && index < tokenEnd) ?? tokenEnd
  return { start: valueStart, end: valueEnd, field: readTerm(query.slice(start, colon)), prefix: readTerm(query.slice(valueStart, caret)) }
}

export function ProjectFilter({ board, value, inputRef, onApply, children }: {
  board: ProjectBoard
  value: string
  inputRef: RefObject<HTMLInputElement>
  onApply: (filter: string) => void
  children?: ReactNode
}) {
  const [draft, setDraft] = useState(value)
  const [caret, setCaret] = useState(value.length)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [knownItems, setKnownItems] = useState(() => rememberValues(board.cards))
  const restoreCaret = useRef<number | null>(null)
  const activeOption = useRef<HTMLLIElement>(null)
  const listId = useId()

  useEffect(() => {
    setDraft(value)
    setCaret(value.length)
    setActiveIndex(-1)
  }, [value])
  // Keep values discovered earlier in this project available after a filter narrows its cards.
  useEffect(() => setKnownItems(previous => rememberValues(board.cards, previous)), [board.cards])
  const fields = useMemo(() => filterFields(board, knownItems), [board, knownItems])
  const completion = completionAt(draft, caret)
  const field = fields.find(entry => entry.key === completion.field)
  const suggestions = completion.field === null
    ? fields.filter(entry => entry.key.startsWith(completion.prefix) || entry.label.toLowerCase().startsWith(completion.prefix))
      .map(entry => ({ label: entry.label, text: quoteTerm(entry.key) + ':', icon: entry.icon, qualifier: true }))
    : [...new Set(field?.values ?? [])].filter(term => term.toLowerCase().includes(completion.prefix))
      .map(term => ({ label: term, text: quoteTerm(term), icon: field?.icon, qualifier: false }))
  const expanded = open && suggestions.length > 0
  const active = expanded ? suggestions[activeIndex] : undefined
  const changed = draft.trim() !== value

  useLayoutEffect(() => {
    if (restoreCaret.current === null) return
    inputRef.current?.setSelectionRange(restoreCaret.current, restoreCaret.current)
    restoreCaret.current = null
  })
  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const close = () => { setOpen(false); setActiveIndex(-1) }
  const apply = (next: string) => {
    close()
    setDraft(next)
    setCaret(next.length)
    if (next !== value) onApply(next)
  }
  const select = (option: typeof suggestions[number]) => {
    const suffix = draft.slice(completion.end)
    const insertion = option.text + (!option.qualifier && !suffix ? ' ' : '')
    const nextCaret = completion.start + insertion.length
    restoreCaret.current = nextCaret
    setDraft(draft.slice(0, completion.start) + insertion + suffix)
    setCaret(nextCaret)
    setActiveIndex(-1)
    setOpen(option.qualifier)
  }

  return <form data-slot="work-filter-bar" aria-label="Project filters" onSubmit={event => { event.preventDefault(); apply(draft.trim()) }}
    className="flex shrink-0 items-center gap-2 border-b bg-muted px-3.5 py-2">
    <div className="relative flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border bg-background px-2 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
      <Search size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      <input ref={inputRef} role="combobox" aria-label="Filter project items" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined} aria-activedescendant={active ? listId + '-' + activeIndex : undefined}
        className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none"
        placeholder="Filter by keyword or field…" autoComplete="off" spellCheck={false} value={draft}
        onFocus={event => { setCaret(event.currentTarget.selectionStart ?? 0); setOpen(true) }}
        onClick={() => setOpen(true)} onBlur={close}
        onSelect={event => {
          const position = event.currentTarget.selectionStart ?? 0
          if (position !== caret) { setCaret(position); setActiveIndex(-1) }
        }}
        onChange={event => {
          setDraft(event.target.value)
          setCaret(event.target.selectionStart ?? event.target.value.length)
          setActiveIndex(-1)
          setOpen(true)
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            event.stopPropagation()
            if (expanded) close()
            else if (changed) { setDraft(value); setCaret(value.length) }
            else event.currentTarget.blur()
          }
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
            event.preventDefault()
            setOpen(true)
            const step = event.key === 'ArrowDown' ? 1 : -1
            setActiveIndex(index => index < 0 ? (step > 0 ? 0 : suggestions.length - 1)
              : (index + step + suggestions.length) % suggestions.length)
          }
          if (event.key === 'Enter' && active) {
            event.preventDefault()
            select(active)
          }
        }}
      />
      {changed ? <span className="shrink-0 text-[11px] text-muted-foreground" title="Press Enter to apply">↵ Apply</span>
        : <output aria-label="Matching project items" title={board.cards.length + ' items'}
            className="rounded-full bg-secondary px-1.5 text-[11px] text-muted-foreground tabular-nums">{board.cards.length}</output>}
      {(draft || value) && <IconButton label="Clear project filter" size="icon-sm" className="-mr-1" onClick={() => {
        inputRef.current?.focus()
        apply('')
      }}><X size={14} /></IconButton>}
      {expanded && <ul id={listId} role="listbox" aria-label={field ? field.label + ' values' : 'Filter fields'}
        className="absolute top-full left-0 z-30 mt-1 max-h-[min(16rem,40vh)] w-64 max-w-full overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg">
        {suggestions.map(({ label, icon: Icon, ...option }, index) => <li key={option.text}
          id={listId + '-' + index} ref={index === activeIndex ? activeOption : undefined}
          role="option" aria-selected={index === activeIndex}
          onMouseDown={event => event.preventDefault()} onClick={() => select({ label, icon: Icon, ...option })}
          className={cn('flex min-h-7 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-accent',
            index === activeIndex && 'bg-accent')}>
          {Icon && <Icon size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
          {option.qualifier && <span aria-hidden="true" className="max-w-28 truncate font-mono text-[11px] text-muted-foreground">{option.text}</span>}
        </li>)}
      </ul>}
    </div>
    {children}
  </form>
}
