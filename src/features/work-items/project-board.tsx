import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Check, ChevronDown, CircleDashed, ExternalLink, KanbanSquare, SlidersHorizontal, TriangleAlert, UserX, Users } from 'lucide-react'
import { api, desktop, type ProjectBoard, type ProjectCard, type ProjectRef } from '@/api'
import { EmptyState } from '@/components/shared/empty-state'
import { SearchInput } from '@/components/shared/search-input'
import { Button, IconButton } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { ASSIGNEES, PaneResizer, TIMELINE_LABEL, usePaneWidth } from '@/features/workspace/pane-resizer'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { errorText } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ProjectFilter } from './project-filter'
import { planFields } from './project-plan'
import { optionColors, pickFields, ProjectTimeline, type SavedFields, type TimelineFields } from './project-timeline'
import { UserAvatar, WorkKindIcon, WorkStatus } from './work-item-meta'

/* The board shows one GitHub project (v2), read live: columns are its Status options, items those GitHub's filter keeps.
   The same items can be shown on a timeline instead. */

export type ProjectSelection = { owner: string; number: number; title: string; filter: string | null; layout: 'board' | 'timeline' }

const selectionKey = 'gitdeck.project'
const fieldsKey = 'gitdeck.timeline-fields'
const hideAssigneesKey = 'gitdeck.hide-assignees'
const openItemsKey = 'gitdeck.project-open-items'

/** Timeline fields the user chose, by `owner/number`. */
function loadSavedFields(): Record<string, SavedFields> {
  try {
    const saved = JSON.parse(localStorage.getItem(fieldsKey) || '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

function loadSelection(): ProjectSelection | null {
  try {
    const saved = JSON.parse(localStorage.getItem(selectionKey) || 'null')
    if (typeof saved?.owner !== 'string' || !Number.isInteger(saved.number)) return null
    // An empty legacy filter was the old default. New overrides also remember an explicit clear.
    const filter = typeof saved.filterOverride === 'string' ? saved.filterOverride
      : typeof saved.filter === 'string' && saved.filter.trim() ? saved.filter : null
    return { owner: saved.owner, number: saved.number, title: typeof saved.title === 'string' ? saved.title : `#${saved.number}`, filter, layout: saved.layout === 'timeline' ? 'timeline' : 'board' }
  } catch {
    return null
  }
}

type Result = { board: ProjectBoard; login: string | null } | null

/** The open items read last, which keep the Inbox from regrouping a few seconds after every start. */
function loadOpenItems(): Result {
  try {
    const saved = JSON.parse(localStorage.getItem(openItemsKey) || 'null')
    return Array.isArray(saved?.board?.cards) && saved.board.fields?.ids ? saved : null
  } catch {
    return null
  }
}

/**
 * The chosen project: its board, fetched while the board is on screen, and its open items whatever the board's filter is, for the
 * Inbox and the detail panel.
 */
export function useProjectBoard(active: boolean, login: string | null) {
  const [selection, setSelection] = useState(loadSelection)
  const [result, setResult] = useState<Result>(null)
  const [openResult, setOpenResult] = useState(loadOpenItems)
  const [openReads, setOpenReads] = useState(0)
  /** Items changed here. For a minute they win over what GitHub answers: a read may be older than the change. */
  const changes = useRef(new Map<string, { card: ProjectCard; at: number }>())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloads, setReloads] = useState(0)

  const choose = useCallback((next: ProjectSelection) => {
    setSelection(current => {
      if (current?.owner !== next.owner || current.number !== next.number) { setResult(null); setOpenResult(null) }
      const { filter, ...project } = next
      localStorage.setItem(selectionKey, JSON.stringify({ ...project, filterOverride: filter }))
      return next
    })
  }, [])
  const reload = useCallback(() => setReloads(count => count + 1), [])
  const reloadOpen = useCallback(() => setOpenReads(count => count + 1), [])
  const withChanges = useCallback((board: ProjectBoard) => ({ ...board, cards: board.cards.map(card => {
    const change = changes.current.get(card.id)
    return change && Date.now() - change.at < 60_000 ? change.card : card
  }) }), [])
  /** Shows an item as it is after GitHub took a new value of one of its fields. */
  const update = useCallback((card: ProjectCard) => {
    changes.current.set(card.id, { card, at: Date.now() })
    const apply = (current: Result) => current && { ...current, board: withChanges(current.board) }
    setResult(apply)
    setOpenResult(apply)
  }, [withChanges])

  const { owner, number, filter } = selection ?? {}
  useEffect(() => {
    if (!active || !desktop || owner === undefined || number === undefined) return
    let stale = false
    setLoading(true)
    setError(null)
    api.projectBoard(owner, number, filter ?? null)
      .then(board => { if (!stale) setResult({ board: withChanges(board), login }) }, failure => { if (!stale) setError(errorText(failure)) })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [active, owner, number, filter, reloads, login, withChanges])
  useEffect(() => {
    if (!desktop || !login || owner === undefined || number === undefined) return
    let stale = false
    // A failure leaves the last answer: the board says what is wrong with the project.
    api.projectBoard(owner, number, 'is:open').then(board => { if (!stale) setOpenResult({ board: withChanges(board), login }) }, () => {})
    return () => { stale = true }
  }, [owner, number, login, openReads, withChanges])
  useEffect(() => {
    try {
      if (openResult) localStorage.setItem(openItemsKey, JSON.stringify(openResult))
      else localStorage.removeItem(openItemsKey)
    } catch { /* Too many for the storage: the next start waits for GitHub. */ }
  }, [openResult])

  const board = result?.login === login ? result.board : null
  const open = openResult?.login === login ? openResult.board : null
  // Read again on leaving the board, whose timeline may have chosen other fields.
  const known = open ?? board
  const fields = useMemo(() => known && planFields(known, loadSavedFields()[`${owner}/${number}`]), [known, owner, number, active])
  return { selection, board, open, fields, loading, error, choose, reload, reloadOpen, update }
}

export type ProjectBoardState = ReturnType<typeof useProjectBoard>

/** Searchable list of open projects of your account and of your repositories' owners. */
function ProjectPicker({ selection, onChoose, children }: { selection: ProjectSelection | null; onChoose: (project: ProjectRef) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [projects, setProjects] = useState<ProjectRef[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !desktop) return
    let stale = false
    const timer = window.setTimeout(() => {
      api.projects(search).then(found => { if (!stale) { setProjects(found); setError(null) } }, failure => { if (!stale) setError(errorText(failure)) })
    }, search ? 250 : 0)
    return () => { stale = true; window.clearTimeout(timer) }
  }, [open, search])

  return <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setSearch('') }}>
    <PopoverTrigger asChild>{children}</PopoverTrigger>
    <PopoverContent align="end" aria-label="GitHub projects" className="flex w-[320px] flex-col gap-1.5 p-1.5">
      <SearchInput autoFocus containerClassName="h-7" aria-label="Search projects" placeholder="Search projects" value={search} onChange={event => setSearch(event.target.value)} />
      <div role="listbox" aria-label="GitHub projects" className="max-h-80 overflow-y-auto">
        {error ? <p className="flex gap-1.5 px-2 py-2 text-xs text-destructive"><TriangleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />{error}</p>
          : !projects ? <p className="px-2 py-3 text-center text-xs text-muted-foreground">Loading projects…</p>
            : !projects.length ? <p className="px-2 py-3 text-center text-xs text-muted-foreground">No open projects found</p>
              : projects.map(project => {
                const selected = selection?.owner === project.owner && selection.number === project.number
                return <button key={`${project.owner}/${project.number}`} type="button" role="option" aria-selected={selected}
                  onClick={() => { onChoose(project); setOpen(false) }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{project.title}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{project.owner} · #{project.number}</span>
                  </span>
                  {selected && <Check size={13} aria-hidden="true" className="shrink-0 text-primary" />}
                </button>
              })}
      </div>
    </PopoverContent>
  </Popover>
}

/** Toolbar button that names the project and lists the others. */
export function ProjectBoardControls({ state }: { state: ProjectBoardState }) {
  const { selection, choose } = state
  if (!selection) return null
  return <ProjectPicker selection={selection} onChoose={project => choose({ ...project, filter: null, layout: selection.layout })}>
    <Button className="h-8 max-w-52"><KanbanSquare size={13} /><span className="truncate">{selection.title}</span><ChevronDown size={13} /></Button>
  </ProjectPicker>
}

/** Toolbar button that opens the project on GitHub. */
export function OpenProject({ url }: { url: string }) {
  return <IconButton label="Open the project on GitHub" onClick={() => void api.openLink(url)}><ExternalLink size={15} /></IconButton>
}

function Card({ card, selected, onPreview }: {
  card: ProjectCard
  selected: boolean
  onPreview: (card: ProjectCard) => void
}) {
  const draft = card.kind === 'draft_issue'
  return <button type="button" disabled={draft || !card.url} aria-current={selected || undefined} onClick={() => onPreview(card)}
    title={draft ? 'Draft issue: only in the project' : undefined}
    className="bead flex w-full flex-col gap-1.5 rounded-[12px] px-2.5 py-2 text-left outline-none transition-[filter,box-shadow] enabled:hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:shadow-[0_0_0_2px_var(--primary)]">
    <span className="flex items-center gap-1.5">
      {draft ? <CircleDashed size={14} className="shrink-0 text-muted-foreground" role="img" aria-label="Draft issue" />
        : <WorkKindIcon item={{ kind: card.kind as 'issue' | 'pull_request', state: card.state }} size={14} />}
      <span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
        {draft ? 'Draft' : <>
          {card.repo && <span className="min-w-0 truncate" title={card.repo}>{card.repo.split('/').at(-1)}</span>}
          {card.number !== null && <span className="shrink-0 whitespace-nowrap">#{card.number}</span>}
        </>}
      </span>
      {card.assignees.length > 0 && <span className="flex shrink-0 -space-x-1">
        {card.assignees.slice(0, 3).map(login => <UserAvatar key={login} name={login} size={18} className="bg-(--popover) ring-1 ring-(--popover)" />)}
      </span>}
    </span>
    <span title={card.title} className="line-clamp-2 text-[12.5px] leading-[17px] font-medium wrap-anywhere">{card.title}</span>
    {!draft && card.state !== 'open' && <span className="flex"><WorkStatus item={{ kind: card.kind as 'issue' | 'pull_request', state: card.state }} /></span>}
  </button>
}

function SliceItem({ label, count, selected, onClick, avatar }: { label: string; count: number; selected: boolean; onClick: () => void; avatar: ReactNode }) {
  return <button type="button" aria-pressed={selected} onClick={onClick}
    className={cn('flex h-8 w-full shrink-0 items-center gap-2 rounded-[10px] px-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
      selected && 'bg-selection font-medium hover:bg-selection')}>
    {avatar}
    <span className="min-w-0 flex-1 truncate">{label}</span>
    <span className={cn('rounded-full bg-secondary px-1.5 text-[11px] leading-[18px] tabular-nums', selected ? 'text-foreground' : 'text-subtle-foreground')}>{count}</span>
  </button>
}

/** Assignee slice: undefined shows every card, null the cards without an assignee. */
type Slice = string | null | undefined

/** "Slice by Assignees", as on GitHub: everyone with cards on the board and their count; selecting one narrows the board. */
function AssigneeSlice({ cards, value, onChange }: { cards: ProjectCard[]; value: Slice; onChange: (value: Slice) => void }) {
  const counts = new Map<string, number>()
  for (const card of cards) for (const login of card.assignees) counts.set(login, (counts.get(login) ?? 0) + 1)
  const logins = [...counts.keys()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  const unassigned = cards.filter(card => !card.assignees.length).length
  const toggle = (next: Slice) => onChange(value === next ? undefined : next)
  return <aside aria-label="Filter by assignee" className="plate rim flex w-(--assignees-width) shrink-0 flex-col overflow-hidden rounded-pane">
    {/* A box of its own scrolls, so the light on the plate's edge stays. */}
    <div className="flex min-h-0 flex-col gap-px overflow-y-auto p-2">
      <div className="section-label px-2 pt-1 pb-1.5">Assignees</div>
      <SliceItem label="All items" count={cards.length} selected={value === undefined} onClick={() => onChange(undefined)}
        avatar={<Users size={20} aria-hidden="true" className="shrink-0 p-[2.5px] text-subtle-foreground" />} />
      {logins.map(login => <SliceItem key={login} label={login} count={counts.get(login)!} selected={value === login} onClick={() => toggle(login)}
        avatar={<UserAvatar name={login} size={20} />} />)}
      {unassigned > 0 && <SliceItem label="No assignees" count={unassigned} selected={value === null} onClick={() => toggle(null)}
        avatar={<UserX size={20} aria-hidden="true" className="shrink-0 p-[2.5px] text-subtle-foreground" />} />}
    </div>
  </aside>
}

const fieldRows: [keyof TimelineFields, string, (fields: ProjectBoard['fields']) => string[]][] = [
  ['start', 'Start', fields => fields.dates],
  ['end', 'End', fields => fields.dates],
  ['iteration', 'Iteration', fields => fields.iterations.map(field => field.name)],
  ['group', 'Group by', fields => fields.selects.map(field => field.name)],
]

/** The fields the timeline reads, each limited to fields of the right type. */
function TimelineFieldsMenu({ board, fields, onChange }: { board: ProjectBoard; fields: TimelineFields; onChange: (key: keyof TimelineFields, value: string | null) => void }) {
  return <Popover>
    <PopoverTrigger asChild><Button className="h-8"><SlidersHorizontal size={13} aria-hidden="true" />Fields</Button></PopoverTrigger>
    <PopoverContent align="end" aria-label="Timeline fields" className="grid w-[260px] grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 p-3">
      {fieldRows.map(([key, label, names]) => <Fragment key={key}>
        <span className="text-xs text-muted-foreground">{label}</span>
        <NativeSelect aria-label={label} value={fields[key] ?? ''} onChange={event => onChange(key, event.target.value || null)}>
          <option value="">None</option>
          {names(board.fields).map(name => <option key={name} value={name}>{name}</option>)}
        </NativeSelect>
      </Fragment>)}
    </PopoverContent>
  </Popover>
}

export function ProjectBoardView({ state, filterRef, selectedUrl, panelOpen = false, onPreview }: {
  state: ProjectBoardState
  /** ⌘F focuses the filter. */
  filterRef: RefObject<HTMLInputElement>
  /** The URL the preview shows. */
  selectedUrl: string | null
  /** The detail panel lies over the end of the board. */
  panelOpen?: boolean
  /** Every issue and pull request card opens the preview; draft issues have no page. */
  onPreview: (card: ProjectCard) => void
}) {
  const { selection, board, loading, error, choose, reload } = state
  const scroller = useRef<HTMLDivElement>(null)
  const [assignee, setAssignee] = useState<Slice>(undefined)
  const [savedFields, setSavedFields] = useState(loadSavedFields)
  const [hideAssignees, setHideAssignees] = useState(() => localStorage.getItem(hideAssigneesKey) === 'true')
  const [assigneesWidth, setAssigneesWidth] = usePaneWidth(ASSIGNEES)
  const [labelWidth, setLabelWidth] = usePaneWidth(TIMELINE_LABEL)
  const projectKey = `${selection?.owner}/${selection?.number}`
  useEffect(() => setAssignee(undefined), [selection?.owner, selection?.number])
  const shownLayout = useRef<ProjectSelection['layout']>()
  useEffect(() => {
    // The board opens at the selected card and the timeline at today. After that only an item opened in the panel moves them.
    const opening = shownLayout.current !== selection?.layout
    if (selectedUrl && (opening ? selection?.layout === 'board' : panelOpen)) {
      // The card on the board. On the timeline the row's label, which stays at the left, and then the item's bar if it has one.
      const [item, bar] = scroller.current?.querySelectorAll('[aria-current="true"]') ?? []
      item?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      bar?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      // A bar wider than the room beside the panel shows its start, where its number is.
      if (bar && bar.getBoundingClientRect().left < item.getBoundingClientRect().right) bar.scrollIntoView({ block: 'nearest', inline: 'start' })
    }
    shownLayout.current = board ? selection?.layout : undefined
  }, [selectedUrl, panelOpen, selection?.layout, !board])

  const pane = 'plate rim flex min-w-0 flex-1 rounded-pane'
  if (!desktop) return <div className={pane}><EmptyState icon={KanbanSquare} title="Desktop app only" description="Open the GitDeck desktop app to show a GitHub project." /></div>
  if (!selection) return <div className={pane}><EmptyState icon={KanbanSquare} title="Choose a GitHub project" description="The board shows a project's items in columns by Status, filtered as on GitHub.">
    <ProjectPicker selection={null} onChoose={project => choose({ ...project, filter: null, layout: 'board' })}><Button variant="default">Choose project</Button></ProjectPicker>
  </EmptyState></div>
  if (error && !board) return <div className={pane}><EmptyState icon={TriangleAlert} title="Could not load the project" description={error}>
    <Button onClick={reload} disabled={loading}>Try again</Button>
  </EmptyState></div>
  if (!board) return <div className={pane}><EmptyState icon={KanbanSquare} title="Loading project…" description={selection.title} /></div>

  const cards = board.cards
  const sliced = assignee === undefined ? cards
    : cards.filter(card => assignee === null ? !card.assignees.length : card.assignees.includes(assignee))
  const columns = board.columns.map(column => ({ ...column, cards: sliced.filter(card => card.column === column.id) }))
  const loose = sliced.filter(card => !card.column)
  if (loose.length) columns.unshift({ id: '', name: `No ${board.field}`, color: 'GRAY', cards: loose })
  const timeline = selection.layout === 'timeline'
  // Dimmed while the cards are those of another filter; the same board read again stays as it is.
  const outdated = loading && selection.filter !== null && selection.filter.trim() !== board.filter
  const toggleAssignees = () => {
    localStorage.setItem(hideAssigneesKey, String(!hideAssignees))
    setHideAssignees(!hideAssignees)
  }
  /** Who narrows the items while the panel that says so is hidden: its button names them. */
  const slicedBy = hideAssignees && assignee !== undefined ? assignee ?? 'No assignees' : null
  const fields = pickFields(board.fields, savedFields[projectKey])
  const setField = (key: keyof TimelineFields, value: string | null) => setSavedFields(current => {
    const next = { ...current, [projectKey]: { ...current[projectKey], [key]: value } }
    localStorage.setItem(fieldsKey, JSON.stringify(next))
    return next
  })

  return <div data-tauri-drag-region className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
    <ProjectFilter key={projectKey} board={board} value={selection.filter ?? board.filter} inputRef={filterRef} onApply={filter => choose({ ...selection, filter })}>
      {timeline && <TimelineFieldsMenu board={board} fields={fields} onChange={setField} />}
      <Button aria-expanded={!hideAssignees} aria-label={slicedBy ? `Assignees: ${slicedBy}` : 'Assignees'}
        title={hideAssignees ? 'Show the Assignees panel' : 'Hide the Assignees panel'} onClick={toggleAssignees}
        className={cn('h-8 max-w-40', !hideAssignees && '[&>svg]:text-primary', slicedBy && 'bg-selection hover:bg-selection')}>
        {slicedBy && assignee ? <UserAvatar name={assignee} size={16} /> : <Users size={13} aria-hidden="true" />}
        {/* A small window at a large zoom keeps that room for the filter. */}
        <span className="truncate max-[720px]:hidden">{slicedBy ?? 'Assignees'}</span>
      </Button>
    </ProjectFilter>
    <div className="flex min-h-0 min-w-0 flex-1 gap-2">
      {!hideAssignees && <div className="relative flex max-h-full shrink-0 self-start">
        <AssigneeSlice cards={cards} value={assignee} onChange={setAssignee} />
        <PaneResizer size={ASSIGNEES} label="Resize assignees" width={assigneesWidth} onResize={setAssigneesWidth} />
      </div>}
      <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', timeline && 'plate rim overflow-hidden rounded-pane')}>
        {(error || board.truncated) && <p className={cn('flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs text-warning', timeline ? 'border-b' : 'plate mb-2 rounded-pane')}>
          <TriangleAlert size={13} aria-hidden="true" />{error ?? 'Showing the first 2,000 items. Narrow the filter to see the rest.'}
        </p>}
        <div className="relative flex min-h-0 min-w-0 flex-1">
          {/* The last columns can scroll out from under the panel, and the card it shows does. */}
          <div ref={scroller} className={cn('min-h-0 min-w-0 flex-1', panelOpen && 'scroll-pr-[calc(var(--panel-width)+26px)]', timeline ? 'overflow-auto'
            // Over the gaps around the board, so shadows are not cut. Columns fade out in the gap at the left as they scroll away.
            : ['-my-2 -ml-2 overflow-x-auto overflow-y-hidden mask-[linear-gradient(to_right,transparent,#000_8px)]', !panelOpen && '-mr-2'])}>
            {timeline ? <div className={cn('w-max min-w-full transition-opacity', outdated && 'opacity-60', panelOpen && 'pr-(--panel-width)')}><ProjectTimeline board={board} cards={sliced} fields={fields} selectedUrl={selectedUrl} onPreview={onPreview} /></div>
              : <section aria-label={board.title} className={cn('flex h-full w-max items-start gap-2 p-2', panelOpen && 'pr-[calc(var(--panel-width)+28px)]')}>
                {columns.map(column => <section key={column.id} aria-label={column.name}
                  className="plate rim flex max-h-full w-[236px] shrink-0 flex-col overflow-hidden rounded-pane pt-2">
                  <header className="mx-2 flex h-6 shrink-0 items-center gap-1.5 px-1">
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: optionColors[column.color] ?? optionColors.GRAY }} aria-hidden="true" />
                    <h2 className="min-w-0 truncate text-xs font-semibold" title={column.name}>{column.name}</h2>
                    <span className="text-[11px] text-muted-foreground tabular-nums">{column.cards.length}</span>
                  </header>
                  <div role="group" aria-label={`${column.name} items`} tabIndex={column.cards.length ? 0 : undefined}
                    className={cn('grid min-h-0 auto-rows-max grid-cols-1 content-start gap-1.5 overflow-x-hidden overflow-y-auto overscroll-y-contain px-2 pt-1.5 pb-2 transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', outdated && 'opacity-60')}>
                    {column.cards.map(card => <Card key={card.id} card={card} selected={!!card.url && card.url === selectedUrl} onPreview={onPreview} />)}
                    {!column.cards.length && <div className="rounded-lg border border-dashed px-2 py-4 text-center text-[11px] text-muted-foreground">No items</div>}
                  </div>
                </section>)}
              </section>}
          </div>
          {/* Outside the scroller, so the handle stays on the column's edge while the timeline scrolls sideways. */}
          {timeline && (board.fields.dates.length > 0 || board.fields.iterations.length > 0) && <PaneResizer size={TIMELINE_LABEL} label="Resize item column"
            width={labelWidth} onResize={setLabelWidth} className="right-auto left-[calc(var(--timeline-label-width)_-_6px)]" />}
        </div>
      </div>
    </div>
  </div>
}
