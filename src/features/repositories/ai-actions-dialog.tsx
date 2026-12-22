import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { api, type Repository, type RepositoryAiAction } from '@/api'
import { AppDialog } from '@/components/shared/app-dialog'
import { FormField } from '@/components/shared/form-field'
import { Notice } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { controlStyles, Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { errorText } from '@/lib/format'
import { cn } from '@/lib/utils'
import { aiActionTemplates, useRepositoryAiActions } from './ai-actions'

type ActionDraft = Omit<RepositoryAiAction, 'id'> & { id?: number }

const kindLabels: Record<RepositoryAiAction['kind'], string> = {
  issue: 'Issues',
  pull_request: 'Pull requests',
}

export function RepositoryAiActionsDialog({ repo, onClose }: { repo: Repository; onClose: () => void }) {
  const { actions, setActions, loadFailed, retry } = useRepositoryAiActions(repo.id)
  const [draft, setDraft] = useState<ActionDraft | null>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const promptHint = useId()
  const actionId = draft?.id

  function edit(action: ActionDraft | null) {
    setDraft(action)
    setRemoving(false)
    setError('')
  }

  async function save() {
    if (!draft || busy) return
    const { id, kind } = draft
    const name = draft.name.trim()
    const prompt = draft.prompt.trim()
    if (!name || !prompt) {
      setError(!name ? 'Enter an action name.' : 'Enter a prompt.')
      return
    }

    setError('')
    setBusy(true)
    try {
      const saved = await api.saveRepositoryAiAction(repo.id, { kind, name, prompt }, id)
      setActions(current => {
        const previous = current ?? []
        return id === undefined
          ? [...previous, saved]
          : previous.map(action => action.id === id ? saved : action)
      })
      edit(null)
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await api.removeRepositoryAiAction(repo.id, id)
      setActions(current => current?.filter(action => action.id !== id) ?? [])
      edit(null)
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  return <AppDialog title={`AI actions · ${repo.slug}`} busy={busy} onClose={onClose}>
    {loadFailed && <Notice notice={{ message: 'Could not load AI actions.', error: true, action: { label: 'Try again', run: retry } }} />}
    {!actions && !loadFailed && <p role="status" className="text-xs text-muted-foreground">Loading AI actions…</p>}
    {actions && !draft && <div className="grid gap-3">
      {actions.length ? <ul className="divide-y divide-border-subtle">
        {actions.map(action => <li key={action.id} className="flex items-center gap-3 py-2 first:pt-0">
          <div className="min-w-0 flex-1">
            <p className="wrap-anywhere text-[13px] font-medium">{action.name}</p>
            <p className="text-xs text-muted-foreground">{kindLabels[action.kind]}</p>
          </div>
          <Button size="sm" aria-label={`Edit ${action.name}`} onClick={() => edit(action)}>Edit</Button>
        </li>)}
      </ul> : <p className="text-xs text-muted-foreground">No custom actions yet.</p>}
      <Button className="justify-self-start" onClick={() => edit({ kind: 'issue', name: '', prompt: '' })}>
        <Plus size={13} aria-hidden="true" />New action
      </Button>
    </div>}
    {draft && !removing && <form className="grid gap-3.5" onSubmit={event => { event.preventDefault(); void save() }}>
      <fieldset className="grid min-w-0 gap-3.5" disabled={busy}>
        {draft.id === undefined && <FormField label="Template">
          <NativeSelect value="" onChange={event => {
            const template = aiActionTemplates.find(action => action.name === event.currentTarget.value)
            if (template) setDraft(template)
          }}>
            <option value="" disabled>Choose a template…</option>
            {aiActionTemplates.map(template => <option key={template.name} value={template.name}>{template.name}</option>)}
          </NativeSelect>
        </FormField>}
        <FormField label="Name">
          <Input autoFocus required value={draft.name} onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />
        </FormField>
        <FormField label="Available on">
          <NativeSelect value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.currentTarget.value as RepositoryAiAction['kind'] })}>
            <option value="issue">{kindLabels.issue}</option>
            <option value="pull_request">{kindLabels.pull_request}</option>
          </NativeSelect>
        </FormField>
        <div className="grid gap-1.5">
          <FormField label="Prompt">
            <textarea required aria-describedby={promptHint} className={cn(controlStyles, 'h-32 resize-y py-2 leading-relaxed')}
              value={draft.prompt} onChange={event => setDraft({ ...draft, prompt: event.currentTarget.value })} />
          </FormField>
          <p id={promptHint} className="text-xs text-muted-foreground">GitDeck adds the item's GitHub URL to the T3 draft.</p>
        </div>
      </fieldset>
      {error && <Notice notice={{ message: error, error: true }} />}
      <DialogFooter>
        {draft.id !== undefined && <Button className="mr-auto text-destructive" disabled={busy} onClick={() => { setError(''); setRemoving(true) }}>Remove…</Button>}
        <Button disabled={busy} onClick={() => edit(null)}>Cancel</Button>
        <Button type="submit" variant="default" disabled={busy}>{busy ? 'Saving…' : 'Save action'}</Button>
      </DialogFooter>
    </form>}
    {removing && actionId !== undefined && <div className="grid gap-3.5">
      <p className="text-[13px]">Remove this action from the repository?</p>
      {error && <Notice notice={{ message: error, error: true }} />}
      <DialogFooter>
        <Button disabled={busy} onClick={() => { setError(''); setRemoving(false) }}>Cancel</Button>
        <Button className="text-destructive" disabled={busy} onClick={() => void remove(actionId)}>
          {busy ? 'Removing…' : 'Remove action'}
        </Button>
      </DialogFooter>
    </div>}
  </AppDialog>
}
