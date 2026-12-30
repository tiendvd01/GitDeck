import { memo, useEffect, useRef, useState, type ChangeEvent, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { Archive, ArchiveRestore, Check, ChevronDown, Mail, MailOpen, Minus, Moon, Pin, PinOff, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/button'
import { shortTime, untilTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { SnoozeMenu, type TriageAction } from './inspector'
import { PlanSignals } from './project-fields'
import { notificationReason, reasonFor, shownItems, type ItemGroup, type ItemInfo } from './triage'
import { PullSignals, ReasonChip, UserAvatar, WorkKindIcon, WorkStatus } from './work-item-meta'

function Hint({ keys, label }: { keys: string[]; label: string }) {
  return <span className="inline-flex items-center gap-[3px] whitespace-nowrap">
    {keys.map(key => <kbd key={key} className="kbd">{key}</kbd>)}<span className="ml-0.5">{label}</span>
  </span>
}

// Secondary text is too faint on the selection fill, so the selected row draws it in the foreground color.
const meta = 'text-muted-foreground group-aria-[current=true]:text-foreground'

/** A square checkbox: a faint outline until checked, then filled. */
function Checkbox({ indeterminate, className, ...props }: Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { indeterminate?: boolean }) {
  return <span className={cn('relative inline-flex size-3.5 shrink-0', className)}>
    <input type="checkbox" ref={input => { if (input) input.indeterminate = !!indeterminate }} {...props}
      className="peer size-full cursor-pointer appearance-none rounded-[3px] border border-muted-foreground/35 outline-none transition-colors hover:border-muted-foreground/70 checked:border-primary-solid checked:bg-primary-solid indeterminate:border-primary-solid indeterminate:bg-primary-solid focus-visible:ring-2 focus-visible:ring-ring" />
    <Check strokeWidth={3.5} aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto hidden size-2.5 text-primary-foreground peer-checked:block" />
    <Minus strokeWidth={3.5} aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto hidden size-2.5 text-primary-foreground peer-indeterminate:block" />
  </span>
}

export type ListTriage = (infos: ItemInfo[], action: TriageAction) => void

/** Read, archive, snooze and pin for one item or a checked batch: each toggles to the state not all of them have yet. */
function TriageButtons({ infos, onTriage, labelled, snoozeOpen, onSnoozeOpenChange }: {
  infos: ItemInfo[]
  onTriage: ListTriage
  labelled?: boolean
  snoozeOpen: boolean
  onSnoozeOpenChange: (open: boolean) => void
}) {
  const unread = infos.some(info => info.unread)
  const archived = infos.every(info => info.archived)
  const pinned = infos.every(info => info.pinned)
  const actions = [
    { label: archived ? 'Unarchive' : 'Archive', icon: archived ? ArchiveRestore : Archive, action: { type: 'archive', value: !archived } },
    { label: unread ? 'Mark as read' : 'Mark as unread', icon: unread ? MailOpen : Mail, action: { type: 'seen', value: unread } },
  ] as const
  const pin = { label: pinned ? 'Unpin' : 'Pin', icon: pinned ? PinOff : Pin, action: { type: 'pin', value: !pinned } } as const
  const button = ({ label, icon: Icon, action }: { label: string; icon: typeof Pin; action?: TriageAction }) => labelled
    ? <Button key={label} variant="ghost" size="sm" onClick={action && (() => onTriage(infos, action))}><Icon size={13} />{label}</Button>
    : <IconButton key={label} label={label} className="hover:bg-foreground/10" onClick={action && (() => onTriage(infos, action))}><Icon size={15} /></IconButton>
  return <>
    {actions.map(button)}
    <SnoozeMenu canEnd={infos.some(info => info.snoozed || info.snoozeEnded)} open={snoozeOpen} onOpenChange={onSnoozeOpenChange}
      onSnooze={until => { onTriage(infos, { type: 'snooze', until }); onSnoozeOpenChange(false) }} trigger={button({ label: 'Snooze', icon: Moon })} />
    {button(pin)}
  </>
}

function WorkRow({ info, selected, checked, onSelect, onCheck, onTriage, showNotifications }: {
  info: ItemInfo
  selected: boolean
  checked: boolean
  onSelect: () => void
  onCheck: (event: ChangeEvent<HTMLInputElement>) => void
  onTriage: ListTriage
  showNotifications?: boolean
}) {
  const { item, repo, unread, pinned } = info
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  // A filled row is a rounded shape without its divider, which would curl up at the corners.
  return <div className={cn('group/row relative mx-1.5 flex border-b',
    selected ? 'rounded-xl border-transparent bg-selection' : checked ? 'rounded-xl border-transparent bg-accent' : 'border-border-subtle hover:rounded-xl hover:border-transparent hover:bg-accent')}>
    <label className="relative flex shrink-0 cursor-pointer items-start py-2.5 pr-1 pl-[15px]">
      {unread && <span aria-hidden="true" className="pointer-events-none absolute top-[15px] left-1 size-[7px] rounded-full bg-primary" />}
      <Checkbox className="mt-px" aria-label={`Select ${item.title}`} checked={checked} onChange={onCheck} />
    </label>
    <button type="button" data-item-id={item.id} aria-current={selected || undefined} onClick={onSelect}
      className={cn('group flex min-w-0 flex-1 gap-[9px] rounded-md py-2.5 pr-3 pl-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        // While the actions show, the text stops short of them instead of running underneath: what is left over is cut.
        'group-focus-within/row:pr-32 group-hover/row:pr-32', snoozeOpen && 'pr-32')}>
      <span className="shrink-0 pt-px"><WorkKindIcon item={item} /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
        <span className="flex min-w-0 items-baseline gap-3">
          <span title={item.title} className={cn('min-w-0 flex-1 truncate text-[13px] leading-[17px]', unread ? 'font-semibold' : 'font-normal')}>{unread && <span className="sr-only">Unread: </span>}{item.title}</span>
          {/* It gives its place to the actions, yet stays in the name a screen reader gives the focused row. */}
          <time dateTime={item.updatedAt} title={new Date(item.updatedAt).toLocaleString()}
            className={cn('shrink-0 text-[11px] whitespace-nowrap tabular-nums group-focus-within/row:sr-only group-hover/row:sr-only', meta, snoozeOpen && 'sr-only')}>{shortTime(item.updatedAt)}</time>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          {item.author && <UserAvatar name={item.author} size={16} />}
          {!showNotifications && <span className="flex max-w-[45%] shrink-0"><ReasonChip reason={reasonFor(info, untilTime)} /></span>}
          <span className={cn('min-w-0 truncate font-mono text-[11px]', meta)}>{repo?.slug}</span>
          <span className={cn('shrink-0 font-mono text-[11px]', meta)}>#{item.number}</span>
          {pinned && <Pin size={12} className={cn('shrink-0', meta)} role="img" aria-label="Pinned" />}
          {!showNotifications && <PullSignals item={item} room={info.plan ? 'shared-row' : 'row'} />}
          {item.state !== 'open' && <WorkStatus item={item} />}
          {!showNotifications && info.plan && <PlanSignals plan={info.plan} />}
        </span>
        {showNotifications && info.notifications.slice(0, 1).map(event => <span key={event.eventId} className="flex min-w-0 items-center gap-1.5 text-[11px]">
          <ReasonChip reason={notificationReason(event.event, item)} />
          <span className={cn('min-w-0 truncate', meta)} title={`@${event.actor}`}>@{event.actor}</span>
          <time className={cn('shrink-0 whitespace-nowrap tabular-nums', meta)} dateTime={event.updatedAt}
            title={new Date(event.updatedAt).toLocaleString()}>{shortTime(event.updatedAt)}</time>
        </span>)}
      </span>
    </button>
    <div role="group" aria-label={`Actions for ${item.title}`}
      className={cn('absolute top-1/2 right-2 hidden -translate-y-1/2 items-center gap-0.5 group-focus-within/row:flex group-hover/row:flex', snoozeOpen && 'flex')}>
      <TriageButtons infos={[info]} onTriage={onTriage} snoozeOpen={snoozeOpen} onSnoozeOpenChange={setSnoozeOpen} />
    </div>
  </div>
}

/** Whether a header with `-top-px` is stuck, with rows passing under it: only then does it need its blur. Stuck, it loses its first pixel. */
function useStuck() {
  const header = useRef<HTMLButtonElement>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      const { boundingClientRect, rootBounds } = entries.at(-1)!
      setStuck(boundingClientRect.top < rootBounds!.top)
    }, { root: header.current!.closest('[data-scroller]'), threshold: [0, 1] })
    observer.observe(header.current!)
    return () => observer.disconnect()
  }, [])
  return [header, stuck] as const
}

function GroupHeader({ group, collapsed, onToggle }: { group: ItemGroup; collapsed: boolean; onToggle: () => void }) {
  const [header, stuck] = useStuck()
  return <button ref={header} type="button" aria-expanded={!collapsed} onClick={onToggle}
    className={cn('sticky -top-px z-10 flex h-7 w-full items-center gap-1.5 pr-4 pl-[22px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
      stuck && !collapsed && 'veil')}>
    <ChevronDown size={13} aria-hidden="true" className={cn('transition-transform', collapsed && '-rotate-90')} />
    <span className={cn('section-label', group.late ? 'text-destructive' : 'text-subtle-foreground')}>{group.title}</span>
    <span className="text-[11px] tabular-nums">{group.items.length}</span>
    {group.hint && <span className="ml-auto text-[11px]">{group.hint}</span>}
  </button>
}

function SkeletonRows() {
  return <div aria-hidden="true">
    {Array.from({ length: 9 }, (_, index) => <div key={index} className="flex h-[60px] gap-[9px] border-b border-border-subtle py-2.5 pr-3.5 pl-5">
      <span className="w-3.5 shrink-0" />
      <span className="size-4 shrink-0 animate-pulse rounded-full bg-secondary" />
      <span className="flex flex-1 flex-col gap-2 pt-0.5">
        <span className="h-3 animate-pulse rounded-sm bg-secondary" style={{ width: `${55 + (index * 17) % 35}%` }} />
        <span className="h-3 w-2/5 animate-pulse rounded-sm bg-secondary" />
      </span>
    </div>)}
  </div>
}

type WorkGroupsProps = {
  groups: ItemGroup[]
  selected: number | null
  onSelect: (id: number) => void
  collapsed: Set<string>
  onToggleGroup: (id: string) => void
  /** Items checked for a batch action; App drops the ones that leave the list. */
  checked: Set<number>
  onCheckedChange: (checked: Set<number>) => void
  onTriage: ListTriage
  showNotifications?: boolean
}

// Leave the current rows alone while the filters update and React prepares the next results.
const WorkGroups = memo(function WorkGroups({ groups, selected, onSelect, collapsed, onToggleGroup, checked, onCheckedChange, onTriage, showNotifications }: WorkGroupsProps) {
  const anchor = useRef<number | null>(null)
  const check = (id: number, event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.checked
    const shown = shownItems(groups, collapsed).map(info => info.item.id)
    const from = anchor.current === null ? -1 : shown.indexOf(anchor.current)
    const to = shown.indexOf(id)
    // Shift-click sets every row from the last one clicked to this one, as in Mail.
    const ids = (event.nativeEvent as MouseEvent).shiftKey && from >= 0 ? shown.slice(Math.min(from, to), Math.max(from, to) + 1) : [id]
    const next = new Set(checked)
    for (const entry of ids) if (value) next.add(entry); else next.delete(entry)
    anchor.current = id
    onCheckedChange(next)
  }
  return groups.map(group => <div key={group.id} role="group" aria-label={group.title}>
    <GroupHeader group={group} collapsed={collapsed.has(group.id)} onToggle={() => onToggleGroup(group.id)} />
    {!collapsed.has(group.id) && group.items.map(info => <WorkRow key={info.item.id} info={info}
      selected={selected === info.item.id} onSelect={() => onSelect(info.item.id)}
      checked={checked.has(info.item.id)} onCheck={event => check(info.item.id, event)} onTriage={onTriage} showNotifications={showNotifications} />)}
  </div>)
})

/** Above the rows, as in Gmail: a checkbox that selects every row, or clears the selection once there is one, then the batch actions. */
function BatchBar({ groups, collapsed, checked, onCheckedChange, onTriage }: Pick<WorkGroupsProps, 'groups' | 'collapsed' | 'checked' | 'onCheckedChange' | 'onTriage'>) {
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  const all = shownItems(groups, collapsed)
  const infos = all.filter(info => checked.has(info.item.id))
  const some = infos.length > 0
  const every = some && infos.length === all.length
  return <div className="flex h-9 shrink-0 items-center overflow-x-auto text-xs text-muted-foreground">
    <label className="flex h-full shrink-0 cursor-pointer items-center gap-2.5 pr-3.5 pl-[21px] has-disabled:pointer-events-none has-disabled:opacity-50">
      <Checkbox aria-label="Select all items" disabled={!all.length} checked={every} indeterminate={some && !every}
        onChange={() => onCheckedChange(new Set(some ? [] : all.map(info => info.item.id)))} />
      {!some && 'Select all'}
    </label>
    {some && <div role="toolbar" aria-label="Selected items" className="flex flex-1 items-center gap-1 pr-2">
      <span className="mr-1 whitespace-nowrap tabular-nums" aria-live="polite">{infos.length} selected</span>
      <TriageButtons infos={infos} onTriage={onTriage} labelled snoozeOpen={snoozeOpen} onSnoozeOpenChange={setSnoozeOpen} />
      <IconButton label="Clear selection" title="Clear selection (Esc)" size="icon-sm" className="ml-auto" onClick={() => onCheckedChange(new Set())}><X size={14} /></IconButton>
    </div>}
  </div>
}

/** The list column: grouped rows, then a footer with the keys that act on the selection. */
export function WorkList({ groups, selected, onSelect, collapsed, onToggleGroup, checked, onCheckedChange, onTriage, loading, filtering, empty, className, showNotifications }: WorkGroupsProps & {
  loading: boolean
  filtering: boolean
  empty: ReactNode
  className?: string
}) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected === null) return
    const row = scroller.current?.querySelector<HTMLElement>(`[data-item-id="${selected}"]`)
    row?.scrollIntoView({ block: 'nearest' })
    // Focus follows the selection while it is in the list, so Enter and Tab act on the selected row.
    if (row && document.activeElement instanceof HTMLElement && document.activeElement.dataset.itemId) row.focus({ preventScroll: true })
  }, [selected])

  const hasItems = groups.some(group => group.items.length)
  return <section aria-label="Work items" aria-busy={loading || filtering}
    className={cn('@container/work-list plate rim flex min-h-0 flex-col overflow-hidden rounded-pane', className)}>
    {hasItems && <BatchBar groups={groups} collapsed={collapsed} checked={checked} onCheckedChange={onCheckedChange} onTriage={onTriage} />}
    {/* The group header sticks to the top; the selected row stops below it. */}
    <div ref={scroller} data-scroller="" className="min-h-0 flex-1 scroll-pt-7 overflow-y-auto overscroll-contain">
      {loading ? <SkeletonRows /> : !hasItems ? <div className="flex h-full flex-col">{empty}</div>
        : <WorkGroups groups={groups} selected={selected} onSelect={onSelect} collapsed={collapsed} onToggleGroup={onToggleGroup}
          checked={checked} onCheckedChange={onCheckedChange} onTriage={onTriage} showNotifications={showNotifications} />}
    </div>
    {hasItems && <footer className="flex h-[30px] shrink-0 items-center gap-3 overflow-hidden border-t px-4 text-[11px] text-muted-foreground">
      <Hint keys={['j', 'k']} label="Move" />
      <Hint keys={['x']} label="Select" />
      <Hint keys={['e']} label="Archive" />
      <Hint keys={['s']} label="Snooze" />
      <Hint keys={['p']} label="Pin" />
      <Hint keys={['↩']} label="Open" />
    </footer>}
  </section>
}
