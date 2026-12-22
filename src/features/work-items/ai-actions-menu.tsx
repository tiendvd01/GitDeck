import { useState } from 'react'
import { ChevronDown, FileText, MessageSquare, Sparkles, Terminal } from 'lucide-react'
import type { WorkItem } from '@/api'
import { Button } from '@/components/ui/button'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { aiActionTemplates, useRepositoryAiActions } from '@/features/repositories/ai-actions'
import { keys } from '@/lib/platform'

function RepositoryActionOptions({ repoId, kind, onLaunch }: {
  repoId: number
  kind: WorkItem['kind']
  onLaunch: (prompt: string) => void
}) {
  const { actions, loadFailed } = useRepositoryAiActions(repoId)

  if (loadFailed) return <p role="alert" className="mt-1 border-t px-2 py-1.5 text-xs text-destructive">
    Could not load repository actions. Reopen the menu to try again.
  </p>
  if (!actions) return <p role="status" className="mt-1 border-t px-2 py-1.5 text-xs text-muted-foreground">Loading repository actions…</p>

  const matching = actions.filter(action => action.kind === kind)
  if (!matching.length) return null

  return <div role="group" aria-label="Repository actions" className="mt-1 border-t pt-1">
    <p className="px-2 py-1 text-xs text-muted-foreground" aria-hidden="true">Repository actions</p>
    {matching.map(action => <MenuItem key={action.id} title={action.name} onClick={() => onLaunch(action.prompt)}>
      <MessageSquare aria-hidden="true" /><span className="min-w-0 truncate">{action.name}</span>
    </MenuItem>)}
  </div>
}

export function AiActionsMenu({ repoId, kind, disabled, onLaunch }: {
  repoId?: number
  kind: WorkItem['kind']
  disabled: boolean
  onLaunch: (prompt?: string) => void
}) {
  const [open, setOpen] = useState(false)
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button disabled={disabled}>
        <Sparkles size={13} aria-hidden="true" />Action with AI<ChevronDown size={12} aria-hidden="true" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" aria-label="Action with AI"
      className="max-h-(--radix-popover-content-available-height) w-60 max-w-(--radix-popover-content-available-width) overflow-y-auto p-1">
      <div role="group" aria-label="Templates">
        {aiActionTemplates.filter(action => action.kind === kind).map(action => <MenuItem key={action.name} onClick={() => onLaunch(action.prompt)}>
          <FileText aria-hidden="true" />{action.name}
        </MenuItem>)}
      </div>
      {open && repoId !== undefined && <RepositoryActionOptions key={repoId} repoId={repoId} kind={kind} onLaunch={onLaunch} />}
      <div className="mt-1 border-t pt-1">
        <MenuItem onClick={() => onLaunch()}>
          <Terminal aria-hidden="true" />Open in T3<kbd className="kbd">{keys('⌘', 'T')}</kbd>
        </MenuItem>
      </div>
    </PopoverContent>
  </Popover>
}
