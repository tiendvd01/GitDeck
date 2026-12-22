import { useRef, useState } from 'react'
import { ChevronDown, FileText, MessageSquare, Sparkles } from 'lucide-react'
import type { WorkItem } from '@/api'
import { Button } from '@/components/ui/button'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { aiActionProviders, savedTemplatePrompt, useAiActionTemplatePrompts, useRepositoryAiActions } from '@/features/repositories/ai-actions'
import { errorText } from '@/lib/format'

type AiActionProvider = (typeof aiActionProviders)[number]

function ActionOptions({ repoId, kind, onLaunch }: {
  repoId?: number
  kind: WorkItem['kind']
  onLaunch: (provider: AiActionProvider, prompt: string) => void
}) {
  const repository = useRepositoryAiActions(repoId)
  const templates = useAiActionTemplatePrompts()
  const matching = repository.data?.filter(action => action.kind === kind) ?? []

  return <>
    {aiActionProviders.map(provider => <div key={provider.id} role="group" aria-label={provider.name} className="not-first:mt-1 not-first:border-t not-first:pt-1">
      <p className="px-2 py-1 text-xs font-medium text-muted-foreground" aria-hidden="true">{provider.name}</p>
      {provider.templates.filter(template => template.kind === kind).map(template => {
        const prompt = savedTemplatePrompt(templates.data, provider.id, template.id) ?? template.prompt
        return <MenuItem key={template.id} disabled={templates.loading || templates.loadFailed}
          onClick={() => onLaunch(provider, prompt)}>
          <FileText aria-hidden="true" />{template.name}
        </MenuItem>
      })}
      {matching.length > 0 && <div role="group" aria-label="Repository actions" className="mt-1 border-t pt-1">
        <p className="px-2 py-1 text-xs text-muted-foreground" aria-hidden="true">Repository actions</p>
        {matching.map(action => <MenuItem key={action.id} title={action.name} onClick={() => onLaunch(provider, action.prompt)}>
          <MessageSquare aria-hidden="true" /><span className="min-w-0 truncate">{action.name}</span>
        </MenuItem>)}
      </div>}
    </div>)}
    {(templates.loadFailed || repository.loadFailed) && <p role="alert" className="mt-1 border-t px-2 py-1.5 text-xs text-destructive">
      {templates.loadFailed ? 'Could not load prompt templates.' : 'Could not load repository actions.'} Reopen the menu to try again.
    </p>}
    {(templates.loading || repository.loading) && <p role="status" className="mt-1 border-t px-2 py-1.5 text-xs text-muted-foreground">
      Loading AI actions…
    </p>}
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
