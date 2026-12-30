import { useState } from 'react'
import { Archive, Bookmark, BookmarkPlus, ChartGantt, CircleCheck, CircleDot, CircleX, ExternalLink, FileDiff, GitMerge, Inbox, KanbanSquare, Mail, Moon, PanelLeft, PanelRight, Pin, RefreshCw, Search, Trash, Undo2, type LucideIcon } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { pages } from '@/features/settings/settings'
import { inboxViews } from '@/features/work-items/triage'
import { cn } from '@/lib/utils'

/** `id` is also the id of the command's item in the macOS menu bar, when it has one. */
export type Command = { id: string; title: string; keys?: string; run: () => void }

/** What acts on the selected item. */
const itemIcons: Record<string, LucideIcon> = {
  archive: Archive, snooze: Moon, pin: Pin, seen: Mail, 'open-github': ExternalLink, 'toggle-panel': PanelRight, 'merge-pull': GitMerge,
  'approve-pull': CircleCheck, 'request-changes': FileDiff, 'close-item': CircleX, 'reopen-item': CircleDot,
}
const icons: Record<string, LucideIcon> = {
  ...itemIcons, 'go-inbox': Inbox, 'go-board': KanbanSquare, 'go-timeline': ChartGantt, 'save-view': BookmarkPlus, 'delete-saved-view': Trash,
  undo: Undo2, sync: RefreshCw, 'toggle-sidebar': PanelLeft, settings: pages.appearance.icon,
  ...Object.fromEntries(Object.entries(inboxViews).map(([name, { icon }]) => [`view-${name}`, icon])),
  ...Object.fromEntries(Object.entries(pages).map(([name, { icon }]) => [`settings-${name}`, icon])),
}

/** The sections, in the order they show. The titles of the commands in Go to and Settings start with the name of their section. */
const sections = ['Selected item', 'Go to', 'App', 'Settings']
const sectionOf = ({ id, title }: Command) => id in itemIcons ? 'Selected item' : sections.find(section => title.startsWith(section)) ?? 'App'

/** ⌘K: the commands that work right now, narrowed to those whose title has every word typed. */
export function CommandPalette({ commands, onRun, onClose }: {
  commands: Command[]
  onRun: (id: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = commands.filter(command => words.every(word => command.title.toLowerCase().includes(word)))
  const groups = sections.map(section => ({ section, entries: found.filter(command => sectionOf(command) === section) })).filter(group => group.entries.length)
  // In the order on screen, which the arrow keys follow.
  const matches = groups.flatMap(group => group.entries)
  const index = Math.min(active, matches.length - 1)
  const run = (command?: Command) => {
    if (!command) return
    onClose()
    onRun(command.id)
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent aria-describedby={undefined} className="top-24 max-w-[520px] translate-y-0">
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <div className="relative flex h-12 shrink-0 items-center border-b">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 text-muted-foreground" />
        <input role="combobox" aria-label="Search commands" aria-expanded="true" aria-controls="command-list"
          aria-activedescendant={matches[index] ? `command-${matches[index].id}` : undefined}
          placeholder="Type a command…" autoComplete="off" spellCheck={false} value={query}
          onChange={event => { setQuery(event.target.value); setActive(0) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
              event.preventDefault()
              setActive((index + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length)
            }
            if (event.key === 'Enter') { event.preventDefault(); run(matches[index]) }
          }}
          className="h-full w-full bg-transparent pr-12 pl-10 text-[13px] text-foreground outline-none" />
      </div>
      <div id="command-list" role="listbox" aria-label="Commands" className="relative max-h-[372px] overflow-y-auto overscroll-contain p-1.5">
        {groups.map(({ section, entries }) => <div key={section} role="group" aria-label={section}>
          <div aria-hidden="true" className="section-label px-2.5 pt-2 pb-1">{section}</div>
          {entries.map(command => {
            const selected = command === matches[index]
            const Icon = icons[command.id] ?? Bookmark // a saved view
            // The title of the section says the start already, but not to a screen reader reading one option.
            const name = command.title.replace(/^(Go to|Settings:) /, '')
            const start = command.title.slice(0, -name.length).trim()
            return <div key={command.id} id={`command-${command.id}`} role="option" aria-selected={selected}
              ref={selected ? node => node?.scrollIntoView({ block: 'nearest' }) : undefined}
              onMouseMove={() => setActive(matches.indexOf(command))} onClick={() => run(command)}
              // The margin brings the title of the section along with its first command.
              className={cn('flex h-8 scroll-mt-8 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 text-[13px]', selected && 'bg-selection')}>
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                <Icon size={15} strokeWidth={1.8} aria-hidden="true" className={cn('shrink-0', selected ? 'text-foreground' : 'text-subtle-foreground')} />
                <span className="truncate">{start && <><span className="sr-only">{start}</span> </>}{name}</span>
              </span>
              {command.keys && <span className="flex gap-1">{command.keys.split(' ').map(key => <kbd key={key} className="kbd">{key}</kbd>)}</span>}
            </div>
          })}
        </div>)}
        {!matches.length && <p className="px-2 py-6 text-center text-xs text-muted-foreground">No matching commands</p>}
      </div>
    </DialogContent>
  </Dialog>
}
