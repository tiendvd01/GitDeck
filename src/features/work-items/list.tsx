import { memo, useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, Pin } from 'lucide-react'
import { shortTime, untilTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { reasonFor, type ItemGroup, type ItemInfo } from './triage'
import { PullSignals, ReasonChip, UserAvatar, WorkKindIcon, WorkStatus } from './work-item-meta'

function Hint({ keys, label }: { keys: string[]; label: string }) {
  return <span className="inline-flex items-center gap-[3px] whitespace-nowrap">
    {keys.map(key => <kbd key={key} className="kbd">{key}</kbd>)}<span className="ml-0.5">{label}</span>
  </span>
}

// Secondary text is too faint on the selection fill, so the selected row draws it in the foreground color.
const meta = 'text-muted-foreground group-aria-[current=true]:text-foreground'

function WorkRow({ info, selected, onSelect }: {
  info: ItemInfo
  selected: boolean
  onSelect: () => void
}) {
  const { item, repo, unread, pinned } = info
  return <button type="button" data-item-id={item.id} aria-current={selected || undefined} onClick={onSelect}
    className="group flex w-full gap-[9px] border-b border-border-subtle py-2.5 pr-3.5 pl-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=true]:bg-selection">
    <span className="w-2 shrink-0 pt-[5px]">{unread && <span className="block size-[7px] rounded-full bg-primary" role="img" aria-label="Unread" />}</span>
    <span className="shrink-0 pt-px"><WorkKindIcon item={item} /></span>
    <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
      <span className={cn('truncate text-[13px] leading-[17px]', unread ? 'font-semibold' : 'font-normal')}>{item.title}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        {item.author && <UserAvatar name={item.author} size={16} />}
        <span className="flex max-w-[45%] shrink-0"><ReasonChip reason={reasonFor(info, untilTime)} /></span>
        <span className={cn('min-w-0 truncate font-mono text-[11px]', meta)}>{repo?.slug} #{item.number}</span>
        <time className={cn('shrink-0 text-[11px] whitespace-nowrap tabular-nums', meta)} dateTime={item.updatedAt} title={new Date(item.updatedAt).toLocaleString()}>{shortTime(item.updatedAt)}</time>
        {pinned && <Pin size={12} className={cn('shrink-0', meta)} role="img" aria-label="Pinned" />}
        <PullSignals item={item} />
        {item.state !== 'open' && <WorkStatus item={item} />}
      </span>
    </span>
  </button>
}

function GroupHeader({ group, collapsed, onToggle }: { group: ItemGroup; collapsed: boolean; onToggle: () => void }) {
  return <button type="button" aria-expanded={!collapsed} onClick={onToggle}
    className="sticky top-0 z-10 flex h-7 w-full items-center gap-1.5 border-b border-border-subtle bg-muted pr-3.5 pl-2.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
    <ChevronDown size={12} aria-hidden="true" className={cn('transition-transform', collapsed && '-rotate-90')} />
    <span className="section-label text-subtle-foreground">{group.title}</span>
    <span className="text-[11px] tabular-nums">{group.items.length}</span>
    {group.hint && <span className="ml-auto text-[11px]">{group.hint}</span>}
  </button>
}

function SkeletonRows() {
  return <div aria-hidden="true">
    {Array.from({ length: 9 }, (_, index) => <div key={index} className="flex h-[60px] gap-[9px] border-b border-border-subtle py-2.5 pr-3.5 pl-2">
      <span className="w-2 shrink-0" />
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
}

// Leave the current rows alone while the filters update and React prepares the next results.
const WorkGroups = memo(function WorkGroups({ groups, selected, onSelect, collapsed, onToggleGroup }: WorkGroupsProps) {
  return groups.map(group => <div key={group.id} role="group" aria-label={group.title}>
    <GroupHeader group={group} collapsed={collapsed.has(group.id)} onToggle={() => onToggleGroup(group.id)} />
    {!collapsed.has(group.id) && group.items.map(info => <WorkRow key={info.item.id} info={info}
      selected={selected === info.item.id} onSelect={() => onSelect(info.item.id)} />)}
  </div>)
})

/** The list column: grouped rows, then a footer with the keys that act on the selection. */
export function WorkList({ groups, selected, onSelect, collapsed, onToggleGroup, loading, filtering, empty, className }: WorkGroupsProps & {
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
    className={cn('@container/work-list relative flex min-h-0 flex-col bg-background', className)}>
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {loading ? <SkeletonRows /> : !hasItems ? <div className="flex h-full flex-col">{empty}</div>
        : <WorkGroups groups={groups} selected={selected} onSelect={onSelect} collapsed={collapsed} onToggleGroup={onToggleGroup} />}
    </div>
    <footer className="flex h-[30px] shrink-0 items-center gap-3 overflow-hidden border-t bg-muted px-3.5 text-[11px] text-muted-foreground">
      <Hint keys={['j', 'k']} label="Move" />
      <Hint keys={['e']} label="Archive" />
      <Hint keys={['s']} label="Snooze" />
      <Hint keys={['p']} label="Pin" />
      <Hint keys={['↩']} label="Open" />
    </footer>
  </section>
}
