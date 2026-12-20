import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Search, X, type LucideIcon } from 'lucide-react'
import { IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type FilterField = { key: string; label: string; icon: LucideIcon; values: readonly string[] }
export type FilterApplyResult = { value: string } | { error: string } | void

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
  const negated = query[tokenStart] === '-'
  const start = tokenStart + Number(negated)
  const colon = colons.find(index => index >= start && index < tokenEnd)
  if (colon === undefined || caret <= colon) {
    return { start, end: tokenEnd, field: null, prefix: readTerm(query.slice(start, caret)), negated }
  }

  const afterComma = (commas.filter(index => index > colon && index < caret).at(-1) ?? colon) + 1
  const operator = query.slice(afterComma, caret).match(/^[<>]=?/)?.[0] ?? ''
  const valueStart = afterComma + operator.length
  const valueEnd = commas.find(index => index >= caret && index < tokenEnd) ?? tokenEnd
  return { start: valueStart, end: valueEnd, field: readTerm(query.slice(start, colon)), prefix: readTerm(query.slice(valueStart, caret)), negated }
}

export function FilterQueryInput({ fields, value, inputRef, onApply, label, formLabel, clearLabel, idle, actions, className, valueError,
  negatedFields }: {
  fields: readonly FilterField[]
  value: string
  inputRef: RefObject<HTMLInputElement>
  onApply: (query: string) => FilterApplyResult
  label: string
  formLabel?: string
  clearLabel: string
  idle?: ReactNode
  actions?: (draft: string) => ReactNode
  className?: string
  valueError?: string | null
  negatedFields?: readonly string[]
}) {
  const [draft, setDraft] = useState(value)
  const [caret, setCaret] = useState(value.length)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [applyError, setApplyError] = useState<string | null>(null)
  const restoreCaret = useRef<number | null>(null)
  const activeOption = useRef<HTMLLIElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const textMeasure = useRef<CanvasRenderingContext2D | null>(null)
  const [listLeft, setListLeft] = useState(0)
  const listId = useId()

  useEffect(() => {
    setDraft(value)
    setCaret(value.length)
    setActiveIndex(-1)
    setApplyError(null)
  }, [value])
  const completion = completionAt(draft, caret)
  const availableFields = completion.negated && negatedFields ? fields.filter(entry => negatedFields.includes(entry.key)) : fields
  const field = availableFields.find(entry => entry.key === completion.field)
  const suggestions = completion.field === null
    ? availableFields.filter(entry => entry.key.startsWith(completion.prefix) || entry.label.toLowerCase().startsWith(completion.prefix))
      .map(entry => ({ label: entry.label, text: quoteTerm(entry.key) + ':', icon: entry.icon, qualifier: true }))
    : [...new Set(field?.values ?? [])].filter(term => term.toLowerCase().includes(completion.prefix))
      .map(term => ({ label: term, text: quoteTerm(term), icon: field?.icon, qualifier: false }))
  const expanded = open && suggestions.length > 0
  const active = expanded ? suggestions[activeIndex] : undefined
  const changed = draft.trim() !== value
  const error = applyError ?? (!changed ? valueError : null)
  const errorId = `${listId}-error`

  useLayoutEffect(() => {
    if (restoreCaret.current === null) return
    inputRef.current?.setSelectionRange(restoreCaret.current, restoreCaret.current)
    restoreCaret.current = null
  })
  // Anchor the suggestions under the token being completed, kept inside the field.
  useLayoutEffect(() => {
    const input = inputRef.current
    if (!expanded || !input || !list.current) return
    const context = textMeasure.current ??= document.createElement('canvas').getContext('2d')
    if (!context) return
    context.font = getComputedStyle(input).font
    const left = input.offsetLeft + context.measureText(draft.slice(0, completion.start)).width - input.scrollLeft
    setListLeft(Math.max(0, Math.min(left, (input.offsetParent?.clientWidth ?? 0) - list.current.offsetWidth)))
  }, [expanded, draft, completion.start, inputRef])
  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const close = () => { setOpen(false); setActiveIndex(-1) }
  const apply = (next: string) => {
    close()
    const result = next !== value ? onApply(next) : undefined
    if (result && 'error' in result) {
      setApplyError(result.error)
      return
    }
    const applied = result?.value ?? next
    setDraft(applied)
    setCaret(applied.length)
    setApplyError(null)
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
    setApplyError(null)
  }

  return <><form data-slot="work-filter-bar" aria-label={formLabel} onSubmit={event => { event.preventDefault(); apply(draft.trim()) }}
    className={cn('flex min-w-0 items-center gap-2', className)}>
    <div className="relative flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border bg-background px-2 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
      <Search size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      <input ref={inputRef} role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined} aria-activedescendant={active ? listId + '-' + activeIndex : undefined}
        aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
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
          setApplyError(null)
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            event.stopPropagation()
            if (expanded) close()
            else if (changed) { setDraft(value); setCaret(value.length); setApplyError(null) }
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
      {changed ? <button type="submit" className="shrink-0 rounded-sm text-[11px] text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        title="Press Enter to apply"><span aria-hidden="true">↵ </span>Apply</button> : idle}
      {(draft || value) && <IconButton label={clearLabel} size="icon-sm" className="-mr-1" onClick={() => {
        inputRef.current?.focus()
        apply('')
      }}><X size={14} /></IconButton>}
      {expanded && <ul ref={list} id={listId} role="listbox" aria-label={field ? field.label + ' values' : 'Filter fields'}
        style={{ left: listLeft }} className="absolute top-full z-30 mt-1 max-h-[min(16rem,40vh)] w-64 max-w-full overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg">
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
    {actions?.(draft)}
  </form>
    {error && <p id={errorId} role="alert" className="text-xs text-destructive">{error}</p>}
  </>
}
