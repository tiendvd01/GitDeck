import { useRef, useState } from 'react'
import { ChevronDown, FileText, Sparkles } from 'lucide-react'
import type { WorkItem } from '@/api'
import { Button } from '@/components/ui/button'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { aiActionProviders, useAiActions } from '@/features/repositories/ai-actions'
import { errorText } from '@/lib/format'

type AiActionProvider = (typeof aiActionProviders)[number]

function ActionOptions({ repoId, kind, onLaunch }: {
  repoId?: number
  kind: WorkItem['kind']
  onLaunch: (provider: AiActionProvider, prompt: string) => void
}) {
  const { data, loading, loadFailed } = useAiActions(repoId)
  const matching = data?.filter(action => action.kind === kind) ?? []

  return <>
    {aiActionProviders.map(provider => <div key={provider.id} role="group" aria-label={provider.name} className="not-first:mt-1 not-first:border-t not-first:pt-1">
      <p className="px-2 py-1 text-xs font-medium text-muted-foreground" aria-hidden="true">{provider.name}</p>
      {matching.map(action => <MenuItem key={action.id} title={action.name} onClick={() => onLaunch(provider, action.prompt)}>
        <FileText aria-hidden="true" /><span className="min-w-0 truncate">{action.name}</span>
      </MenuItem>)}
    </div>)}
    {data && !matching.length && <p className="px-2 py-1.5 text-xs text-muted-foreground">No actions yet. Add one in Settings › AI actions.</p>}
    {loadFailed && <p role="alert" className="px-2 py-1.5 text-xs text-destructive">Could not load AI actions. Reopen the menu to try again.</p>}
    {loading && <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">Loading AI actions…</p>}
  </>
}

export function AiActionsMenu({ repoId, kind, url, disabled, onError }: {
  repoId?: number
  kind: WorkItem['kind']
  url: string
  disabled: boolean
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const launching = useRef(false)

  async function launch(provider: AiActionProvider, prompt: string) {
    if (launching.current) return
    launching.current = true
    setBusy(true)
    try {
      await provider.openDraft(url, prompt)
    } catch (error) {
      onError(errorText(error))
    } finally {
      launching.current = false
      setBusy(false)
    }
  }

  return <Popover>
    <PopoverTrigger asChild>
      <Button disabled={disabled || busy}>
        <Sparkles size={13} aria-hidden="true" />Action with AI<ChevronDown size={12} aria-hidden="true" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" aria-label="Action with AI"
      className="max-h-(--radix-popover-content-available-height) w-60 max-w-(--radix-popover-content-available-width) overflow-y-auto p-1">
      <ActionOptions key={repoId} repoId={repoId} kind={kind} onLaunch={(provider, prompt) => void launch(provider, prompt)} />
    </PopoverContent>
  </Popover>
}
