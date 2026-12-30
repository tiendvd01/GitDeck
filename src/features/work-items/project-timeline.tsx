import { useEffect, useRef } from 'react'
import { ChartGantt, CircleDashed } from 'lucide-react'
import type { ProjectBoard, ProjectCard, ProjectColor, ProjectOption } from '@/api'
import { EmptyState } from '@/components/shared/empty-state'
import { cn } from '@/lib/utils'
import { WorkKindIcon } from './work-item-meta'

/* The timeline draws a project's items on a day axis from its date and iteration fields. Read-only. */

export const optionColors: Record<ProjectColor, string> = {
  GRAY: 'var(--draft)', BLUE: 'var(--primary)', GREEN: 'var(--success)', YELLOW: 'var(--warning)',
  ORANGE: '#e8833a', RED: 'var(--destructive)', PINK: '#e0559f', PURPLE: 'var(--violet)',
}

/** The field names the timeline uses; null when there is none. */
export type TimelineFields = { start: string | null; end: string | null; iteration: string | null; group: string | null }
/** A saved choice per field: a missing key means pick automatically, null means none. */
export type SavedFields = Partial<TimelineFields>

const firstMatch = (names: string[], pattern: RegExp, skip: string | null = null) => names.find(name => name !== skip && pattern.test(name)) ?? null

/** Picks the timeline's fields by type and name, then applies a saved choice whose field the project still has. */
export function pickFields(fields: ProjectBoard['fields'], saved: SavedFields = {}): TimelineFields {
  const keep = (key: keyof TimelineFields, names: string[], auto: string | null) => {
    const value = saved[key]
    return value === null || (value !== undefined && names.includes(value)) ? value : auto
  }
  const iterations = fields.iterations.map(field => field.name)
  const selects = fields.selects.map(field => field.name)
  const start = keep('start', fields.dates, firstMatch(fields.dates, /start|begin/i))
  return {
    start,
    end: keep('end', fields.dates, firstMatch(fields.dates, /deadline|target|due|end|finish/i, start)),
    iteration: keep('iteration', iterations, iterations[0] ?? null),
    group: keep('group', selects, selects.find(name => name.toLowerCase() === 'project') ?? null),
  }
}

const DAY_MS = 86_400_000
/** A GitHub date (YYYY-MM-DD, no time zone) as a day number, so day arithmetic never shifts across time zones. */
export const dayOf = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS
const todayOf = (now: Date) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS

/** Where an item sits: a bar between two dates, a marker on one date, or its iteration's span; both ends included. */
export type Placement = { kind: 'bar' | 'marker' | 'iteration'; from: number; to: number }

export function placeCard(card: ProjectCard, fields: TimelineFields): Placement | null {
  const start = fields.start ? card.dates[fields.start] : undefined
  const end = fields.end ? card.dates[fields.end] : undefined
  if (start && end) {
    const [a, b] = [dayOf(start), dayOf(end)]
    return { kind: 'bar', from: Math.min(a, b), to: Math.max(a, b) }
  }
  const one = start ?? end
  if (one) return { kind: 'marker', from: dayOf(one), to: dayOf(one) }
  const iteration = fields.iteration ? card.iterations[fields.iteration] : undefined
  if (!iteration) return null
  const from = dayOf(iteration.startDate)
  return { kind: 'iteration', from, to: from + iteration.duration - 1 }
}

export type TimelineRow = { card: ProjectCard; place: Placement }
export type TimelineGroup = { id: string; name: string; color: ProjectColor; rows: TimelineRow[] }

/** Scheduled items in groups by the group field's options, in the project's order; the rest are unscheduled. */
export function timelineGroups(cards: ProjectCard[], fields: TimelineFields, selects: ProjectBoard['fields']['selects']) {
  const rows: TimelineRow[] = []
  const unscheduled: ProjectCard[] = []
  for (const card of cards) {
    const place = placeCard(card, fields)
    if (place) rows.push({ card, place })
    else unscheduled.push(card)
  }
  rows.sort((a, b) => a.place.from - b.place.from || (a.card.number ?? 0) - (b.card.number ?? 0))
  const field = selects.find(select => select.name === fields.group)
  const groups: TimelineGroup[] = !field ? [{ id: '', name: 'Scheduled', color: 'GRAY', rows }] : [
    ...field.options.map(option => ({ ...option, rows: rows.filter(row => row.card.options[field.name] === option.id) })),
    { id: '', name: `No ${field.name}`, color: 'GRAY', rows: rows.filter(row => !field.options.some(option => option.id === row.card.options[field.name])) },
  ]
  return { groups: groups.filter(group => group.rows.length), unscheduled }
}

const DAY = 24
const ROW = 42
/** Height of the axis: h-14 and its bottom border. */
const AXIS = 57
// Rows off screen skip style and layout, so resizing a pane costs the visible rows, not every item.
const rowStyle = { height: ROW, contentVisibility: 'auto' } as const
/** Width of the item column: the variable is set by its resizer in ProjectBoardView. */
const LABEL = 'var(--timeline-label-width, 260px)'

const dateText = (day: number, year = false) =>
  new Date(day * DAY_MS).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: year ? 'numeric' : undefined, timeZone: 'UTC' })
const spanText = (place: Placement) => place.from === place.to ? dateText(place.from, true) : `${dateText(place.from)} – ${dateText(place.to, true)}`

function RowLabel({ card, status, selected, onPreview }: {
  card: ProjectCard
  status: ProjectOption | undefined
  selected: boolean
  onPreview: (card: ProjectCard) => void
}) {
  const { kind, state } = card
  const draft = kind === 'draft_issue'
  const statusName = status?.name ?? 'No status'
  const statusColor = optionColors[status?.color ?? 'GRAY'] ?? optionColors.GRAY
  const assignees = card.assignees.map(login => `@${login}`).join(', ') || 'Unassigned'
  return <button type="button" disabled={draft || !card.url} aria-current={selected || undefined} onClick={() => onPreview(card)}
    title={`${card.title}\n${draft ? 'Draft issue: only in the project\n' : ''}Status: ${statusName}\nAssignees: ${assignees}`}
    style={{ width: LABEL }}
    className="group sticky left-0 z-10 flex h-full shrink-0 flex-col justify-center gap-px border-r bg-(--background) px-3 text-left outline-none hover:bg-(--secondary) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:hover:bg-(--background) aria-[current=true]:bg-(--selection)">
    <span className="flex min-w-0 items-center gap-1.5 leading-4">
      {draft ? <CircleDashed size={14} className="shrink-0 text-muted-foreground" role="img" aria-label="Draft issue" />
        : <WorkKindIcon item={{ kind, state }} size={14} />}
      <span className="shrink-0 font-mono text-[11px] text-muted-foreground group-aria-[current=true]:text-foreground">{draft ? 'Draft' : `#${card.number}`}</span>
      <span className="min-w-0 truncate text-[12.5px]">{card.title}</span>
    </span>
    <span className="flex min-w-0 items-center gap-1.5 text-[11px] leading-[14px] text-muted-foreground group-aria-[current=true]:text-foreground">
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: statusColor }} aria-hidden="true" />
      <span className="max-w-[55%] shrink-0 truncate">{statusName}</span>
      <span className="min-w-0 truncate border-l border-border-subtle pl-1.5">{assignees}</span>
    </span>
  </button>
}

function Mark({ row, color, origin, selected, onPreview }: { row: TimelineRow; color: string; origin: number; selected: boolean; onPreview: (card: ProjectCard) => void }) {
  const { card, place } = row
  const draft = card.kind === 'draft_issue'
  const marker = place.kind === 'marker'
  const left = (place.from - origin) * DAY
  const width = (place.to - place.from + 1) * DAY - 2
  const number = card.number === null ? null : `#${card.number}`
  const label = `${number ? `${number} ` : ''}${card.title}, ${place.kind === 'iteration' ? 'from its iteration, ' : ''}${spanText(place)}`
  const horizontalInset = 14 // Both borders and the horizontal padding.
  const showTitle = !marker && (number === null || width >= horizontalInset + (number.length + 4) * 7)
  const common = {
    type: 'button' as const, disabled: draft || !card.url, 'aria-label': label, title: label, tabIndex: -1,
    'aria-current': selected || undefined, onClick: () => onPreview(card),
  }
  if (marker && !number) return <button {...common} style={{ left: left + DAY / 2 - 7, backgroundColor: color }}
    className="absolute top-1/2 size-3.5 -translate-y-1/2 rotate-45 rounded-[3px] outline-none hover:brightness-110 disabled:cursor-default aria-[current=true]:ring-2 aria-[current=true]:ring-primary aria-[current=true]:ring-offset-1 aria-[current=true]:ring-offset-(--background)" />

  return <button {...common} style={{
    left: marker ? left + DAY / 2 : left + 1,
    width: marker ? undefined : width,
    minWidth: number ? `calc(${number.length}ch + ${horizontalInset}px)` : undefined,
    borderColor: color,
    backgroundColor: `color-mix(in srgb, ${color} ${place.kind === 'iteration' ? 8 : 20}%, transparent)`,
  }}
    className={cn('absolute top-1/2 flex h-[22px] -translate-y-1/2 items-center gap-1 overflow-hidden rounded-[5px] border px-1.5 text-left font-mono text-[11px] outline-none hover:brightness-110 disabled:cursor-default aria-[current=true]:ring-2 aria-[current=true]:ring-primary',
      marker && '-translate-x-1/2 rounded-full', !showTitle && 'justify-center',
      place.kind === 'iteration' && 'border-dashed text-muted-foreground')}>
    {number && <span className="shrink-0 whitespace-nowrap font-medium text-foreground">{number}</span>}
    {showTitle && <span className="min-w-0 truncate font-sans text-[11.5px]">{card.title}</span>}
  </button>
}

function GroupHeader({ name, color, count }: { name: string; color: string; count: number }) {
  return <div role="heading" aria-level={2} className="sticky left-0 z-10 flex h-7 w-max items-center gap-1.5 px-3" style={{ minWidth: LABEL }}>
    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
    <span className="text-xs font-semibold">{name}</span>
    <span className="text-[11px] text-muted-foreground tabular-nums">{count}</span>
  </div>
}

/** Months, Monday dates and iterations along the top. */
function Axis({ origin, days, iterations }: { origin: number; days: number; iterations: { title: string; from: number; to: number }[] }) {
  const months: number[] = []
  const mondays: number[] = []
  for (let day = origin; day < origin + days; day++) {
    if (new Date(day * DAY_MS).getUTCDate() === 1) months.push(day)
    if ((day + 3) % 7 === 0) mondays.push(day)
  }
  return <div className="sticky top-0 z-20 flex border-b bg-(--background)">
    <div style={{ width: LABEL }} className="sticky left-0 z-10 shrink-0 border-r bg-(--background)" />
    <div className="relative h-14 shrink-0" style={{ width: days * DAY }}>
      {months.map(day => <span key={`m${day}`} className="absolute top-1 text-[11px] font-semibold" style={{ left: (day - origin) * DAY + 3 }}>
        {new Date(day * DAY_MS).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })}</span>)}
      {mondays.map(day => <span key={`d${day}`} aria-hidden="true" className="absolute top-[19px] text-[10px] text-muted-foreground tabular-nums"
        style={{ left: (day - origin) * DAY + 3 }}>{new Date(day * DAY_MS).getUTCDate()}</span>)}
      {iterations.map(iteration => <span key={iteration.title + iteration.from} title={`${iteration.title}: ${dateText(iteration.from)} – ${dateText(iteration.to, true)}`}
        className="absolute bottom-1 truncate border-l px-1 text-[10.5px] font-medium text-subtle-foreground"
        style={{ left: (iteration.from - origin) * DAY, width: (iteration.to - iteration.from + 1) * DAY }}>{iteration.title}</span>)}
    </div>
  </div>
}

export function ProjectTimeline({ board, cards, fields, selectedUrl, onPreview, now = new Date() }: {
  board: ProjectBoard
  /** The cards to show: the board's, narrowed by the assignee slice. */
  cards: ProjectCard[]
  fields: TimelineFields
  selectedUrl: string | null
  onPreview: (card: ProjectCard) => void
  now?: Date
}) {
  const todayLine = useRef<HTMLDivElement>(null)
  // Show today when a project opens, or when the timeline replaces the board.
  useEffect(() => { todayLine.current?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, [board.url])

  if (!board.fields.dates.length && !board.fields.iterations.length) return <EmptyState icon={ChartGantt} title="Nothing to schedule by"
    description="This project has no date or iteration field. Add one on GitHub to place its items on the timeline." />

  const today = todayOf(now)
  const { groups, unscheduled } = timelineGroups(cards, fields, board.fields.selects)
  const statuses = new Map(board.columns.map(status => [status.id, status]))
  const placed = groups.flatMap(group => group.rows.map(row => row.place))
  let origin = Math.min(today, ...placed.map(place => place.from)) - 7
  origin -= (origin + 3) % 7 // start on a Monday
  const days = Math.max(today, ...placed.map(place => place.to)) + 14 - origin + 1
  const iterations = (board.fields.iterations.find(field => field.name === fields.iteration)?.iterations ?? [])
    .map(iteration => ({ title: iteration.title, from: dayOf(iteration.startDate), to: dayOf(iteration.startDate) + iteration.duration - 1 }))
    .filter(iteration => iteration.to >= origin && iteration.from < origin + days)
  const width = days * DAY
  const selected = (card: ProjectCard) => !!card.url && card.url === selectedUrl

  return <div className="relative w-max min-w-full pb-6" aria-label={`${board.title} timeline`} role="group">
    <Axis origin={origin} days={days} iterations={iterations} />
    <div className="relative">
      {/* Iteration bands and today's line sit behind the rows. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0" style={{ left: LABEL, width }}>
        {iterations.map((iteration, index) => <div key={iteration.title + iteration.from} className={cn('absolute inset-y-0 border-l border-border-subtle', index % 2 === 0 && 'bg-muted/60')}
          style={{ left: (iteration.from - origin) * DAY, width: (iteration.to - iteration.from + 1) * DAY }} />)}
        {/* The margins keep it clear of the sticky item column and axis when it scrolls into view. */}
        <div ref={todayLine} data-testid="today" className="absolute inset-y-0 w-0.5 bg-primary/70"
          style={{ left: (today - origin) * DAY + DAY / 2 - 1, scrollMarginLeft: LABEL, scrollMarginTop: AXIS }} />
      </div>
      {groups.map(group => {
        const color = optionColors[group.color] ?? optionColors.GRAY
        return <section key={group.id || group.name} aria-label={group.name}>
          <GroupHeader name={group.name} color={color} count={group.rows.length} />
          {group.rows.map(row => <div key={row.card.id} className="flex border-b border-border-subtle" style={rowStyle}>
            <RowLabel card={row.card} status={statuses.get(row.card.column ?? '')} selected={selected(row.card)} onPreview={onPreview} />
            <div className="relative shrink-0" style={{ width }}>
              <Mark row={row} color={color} origin={origin} selected={selected(row.card)} onPreview={onPreview} />
            </div>
          </div>)}
        </section>
      })}
      {unscheduled.length > 0 && <section aria-label="Not scheduled">
        <GroupHeader name="Not scheduled" color={optionColors.GRAY} count={unscheduled.length} />
        {unscheduled.map(card => <div key={card.id} className="flex border-b border-border-subtle" style={rowStyle}>
          <RowLabel card={card} status={statuses.get(card.column ?? '')} selected={selected(card)} onPreview={onPreview} />
        </div>)}
      </section>}
    </div>
  </div>
}
