import { useState } from 'react'
import { Search } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/** `id` is also the id of the command's item in the macOS menu bar, when it has one. */
export type Command = { id: string; title: string; keys?: string; run: () => void }

/** ⌘K: the commands that work right now, narrowed to those whose title has every word typed. */
export function CommandPalette({ commands, onRun, onClose }: {
  commands: Command[]
  onRun: (id: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = commands.filter(command => words.every(word => command.title.toLowerCase().includes(word)))
  const index = Math.min(active, matches.length - 1)
  const run = (command?: Command) => {
    if (!command) return
    onClose()
    onRun(command.id)
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent aria-describedby={undefined} className="top-24 max-w-[520px] translate-y-0">
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <div className="relative flex h-11 shrink-0 items-center border-b">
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
      <div id="command-list" role="listbox" aria-label="Commands" className="max-h-[320px] overflow-y-auto overscroll-contain p-1.5">
        {matches.map((command, position) => <div key={command.id} id={`command-${command.id}`} role="option" aria-selected={position === index}
          ref={position === index ? node => node?.scrollIntoView({ block: 'nearest' }) : undefined}
          onMouseMove={() => setActive(position)} onClick={() => run(command)}
          className={cn('flex h-8 cursor-pointer items-center gap-3 rounded-md px-2.5 text-[13px]', position === index && 'bg-selection')}>
          <span className="min-w-0 flex-1 truncate">{command.title}</span>
          {command.keys && <kbd className="kbd">{command.keys}</kbd>}
        </div>)}
        {!matches.length && <p className="px-2 py-6 text-center text-xs text-muted-foreground">No matching commands</p>}
      </div>
    </DialogContent>
  </Dialog>
}
