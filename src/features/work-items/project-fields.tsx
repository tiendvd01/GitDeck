import { useState, type ReactNode } from 'react'
import { CalendarDays, Check, ChevronDown, Flag, X } from 'lucide-react'
import type { ProjectBoard, ProjectCard, ProjectColor, ProjectFieldValue, ProjectIteration } from '@/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { dueOf, lastDay, type Due, type Plan, type PlanFields } from './project-plan'
import { dateText, dayOf, optionColors, todayOf } from './project-timeline'
import { onSelectedRow } from './work-item-meta'

const colorOf = (color: ProjectColor) => optionColors[color] ?? optionColors.GRAY

function Dot({ color }: { color: ProjectColor }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(color) }} aria-hidden="true" />
}

const dueTones: Record<Due['tone'], string> = { late: 'font-semibold text-destructive', soon: 'font-semibold text-warning', later: '' }
// The selected row draws all of its text in the foreground color.
const onRow = 'inline-flex shrink-0 items-center gap-1 text-[11px] whitespace-nowrap group-aria-[current=true]:text-foreground'

/** On a list row: the item's status and priority in the project, and at the end when it is due. */
export function PlanSignals({ plan: { status, priority, due } }: { plan: Plan }) {
  return <>
    {status && <Badge title={`Status: ${status.name}`} className={cn('min-w-0 shrink', onSelectedRow)}><Dot color={status.color} /><span className="truncate">{status.name}</span></Badge>}
    {priority && <span title={`Priority: ${priority.name}`} className={cn(onRow, 'text-subtle-foreground')}>
      <Flag size={11} style={{ color: colorOf(priority.color) }} aria-hidden="true" /><span className="sr-only">Priority: </span>{priority.name}
    </span>}
    {due && <span title={`Due: ${due.text}`} className={cn(onRow, 'ml-auto pl-1.5 tabular-nums', dueTones[due.tone] || 'text-muted-foreground')}>
      <CalendarDays size={11} aria-hidden="true" /><span className="sr-only">Due: </span>{due.text}
    </span>}
  </>
}

/** An issue or pull request as it stands in the project. */
export type ItemInProject = { board: ProjectBoard; card: ProjectCard; fields: PlanFields }

type Option = { id: string; name: string; color?: ProjectColor; hint?: string }

/** The value of a field, with a menu to change it. It is only shown where the account cannot change the project. */
function FieldMenu({ name, heading, value, shown, readOnly, disabled, className, open, onOpenChange, onClear, children }: {
  name: string
  heading?: string
  /** The value in words. */
  value: string | null
  shown?: ReactNode
  readOnly: boolean
  disabled: boolean
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onClear: () => void
  children: ReactNode
}) {
  const label = <>{shown}<span className="truncate">{value ?? `No ${name.toLowerCase()}`}</span></>
  if (readOnly) return value ? <Badge title={name}>{label}</Badge> : <span className="text-xs text-muted-foreground">None</span>
  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild><Button size="sm" className={cn('min-w-0 max-w-full', className)} aria-label={`${name}: ${value ?? 'none'}`} disabled={disabled}>
      {label}<ChevronDown size={12} aria-hidden="true" />
    </Button></PopoverTrigger>
    <PopoverContent align="start" aria-label={name} className="max-h-(--radix-popover-content-available-height) w-60 overflow-y-auto p-1">
      <div className="section-label truncate px-2 pt-1.5 pb-1">{heading ?? name}</div>
      {children}
      {value && <MenuItem className="mt-0.5 border-t border-border-subtle" onClick={onClear}><X />Clear</MenuItem>}
    </PopoverContent>
  </Popover>
}

/** `values` with the one of `name` replaced, or taken out when there is none. */
function put<T>(values: Record<string, T>, name: string, value: T | null) {
  const { [name]: _previous, ...rest } = values
  return value === null ? rest : { ...rest, [name]: value }
}

/** One of the project's fields in the detail panel. A field the project does not have draws nothing. */
export function ProjectField({ kind, item: { board, card, fields }, disabled, onChange }: {
  kind: keyof PlanFields
  item: ItemInProject
  disabled: boolean
  /** `label` is the new value in words, null when it is cleared. `next` is the item once GitHub has the new value. */
  onChange: (field: string, value: ProjectFieldValue | null, label: string | null, next: ProjectCard) => void
}) {
  const [open, setOpen] = useState(false)
  const name = fields[kind]
  if (!name) return null
  const today = todayOf(new Date())
  const menu = { name, readOnly: !board.canUpdate, disabled }

  if (kind === 'deadline') {
    const deadline = card.dates[name]
    const due = deadline ? dueOf(deadline, today) : null
    const change = (date: string | null) => {
      setOpen(false)
      if (date !== (deadline ?? null)) onChange(name, date ? { date } : null, date && dueOf(date, today).text, { ...card, dates: put(card.dates, name, date) })
    }
    return <FieldMenu {...menu} value={due?.text ?? null} className={due ? dueTones[due.tone] : undefined} open={open} onOpenChange={setOpen} onClear={() => change(null)}>
      <form className="flex items-center gap-1.5 px-1 pt-0.5 pb-1" onSubmit={event => {
        event.preventDefault()
        change(String(new FormData(event.currentTarget).get('date')))
      }}>
        <input type="date" name="date" required aria-label={name} defaultValue={deadline}
          className="h-[26px] min-w-0 flex-1 rounded-md border border-input bg-control px-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring" />
        <Button type="submit" size="sm">Set</Button>
      </form>
    </FieldMenu>
  }

  const pick = (options: Option[], value: Option | undefined, change: (id: string | null, label: string | null) => void) =>
    <FieldMenu {...menu} heading={kind === 'status' ? `${name} · ${board.title}` : undefined} value={value?.name ?? null}
      shown={value?.color && <Dot color={value.color} />} onClear={() => change(null, null)}>
      {options.map(option => <MenuItem key={option.id} aria-current={option.id === value?.id} onClick={() => { if (option.id !== value?.id) change(option.id, option.name) }}>
        {option.color && <Dot color={option.color} />}<span className="min-w-0 flex-1 truncate">{option.name}</span>
        {option.hint && <span className="text-[11px] text-muted-foreground">{option.hint}</span>}
        {option.id === value?.id && <Check aria-hidden="true" />}
      </MenuItem>)}
    </FieldMenu>

  if (kind === 'iteration') {
    const iterations = board.fields.iterations.find(field => field.name === name)?.iterations ?? []
    const value: ProjectIteration | undefined = card.iterations[name]
    return pick(iterations.filter(iteration => lastDay(iteration) >= today).map(iteration => ({
      id: iteration.id, name: iteration.title,
      hint: dayOf(iteration.startDate) <= today ? `Current · until ${dateText(lastDay(iteration))}` : `${dateText(dayOf(iteration.startDate))} – ${dateText(lastDay(iteration))}`,
    })), value && { id: value.id, name: value.title }, (id, label) => onChange(name, id ? { iterationId: id } : null, label,
      { ...card, iterations: put(card.iterations, name, iterations.find(iteration => iteration.id === id) ?? null) }))
  }

  const options = board.fields.selects.find(select => select.name === name)?.options ?? []
  return pick(options, options.find(option => option.id === card.options[name]), (id, label) => onChange(name, id ? { singleSelectOptionId: id } : null, label,
    { ...card, options: put(card.options, name, id), ...(kind === 'status' && { column: id }) }))
}
