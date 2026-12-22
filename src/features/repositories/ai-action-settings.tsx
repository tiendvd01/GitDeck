import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { api, type AiAction } from '@/api'
import { AppDialog } from '@/components/shared/app-dialog'
import { FormField } from '@/components/shared/form-field'
import { Notice } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { controlStyles, Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { errorText } from '@/lib/format'
import { cn } from '@/lib/utils'
import { actionLinkTokens, useAiActions } from './ai-actions'

type ActionDraft = Pick<AiAction, 'kind' | 'name' | 'prompt'> & Partial<AiAction>

const kindLabels = { pull_request: 'Pull requests', issue: 'Issues' }

export function AiActionSettings({ repoId }: { repoId?: number }) {
  const { data: actions, setData: setActions, loading, loadFailed, retry } = useAiActions(repoId)
  const [draft, setDraft] = useState<ActionDraft | null>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const promptHint = useId()
  const actionId = draft?.id
  const defaultPrompt = draft?.defaultPrompt
  const affectsEveryRepository = repoId !== undefined && draft?.repositoryId === null

  function edit(action: ActionDraft | null) {
    setDraft(action)
    setRemoving(false)
    setError('')
  }

  async function update(write: () => Promise<void>) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await write()
      edit(null)
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (!draft) return
    const { id, kind } = draft
    const name = draft.name.trim()
    const prompt = draft.prompt.trim()
    if (!name) { setError('Enter an action name.'); return }
    if (!prompt) { setError('Enter a prompt.'); return }
    void update(async () => {
      const saved = await api.saveAiAction(repoId, { kind, name, prompt }, id)
      setActions(current => {
        const previous = current ?? []
        return id === undefined
          ? [...previous, saved]
          : previous.map(action => action.id === id ? saved : action)
      })
    })
  }

  function remove(id: number) {
    void update(async () => {
      await api.removeAiAction(repoId, id)
      setActions(current => current?.filter(action => action.id !== id) ?? [])
    })
  }

  return <div className="grid gap-3">
    {loadFailed && <Notice notice={{ message: 'Could not load AI actions.', error: true, action: { label: 'Try again', run: retry } }} />}
    {loading && <p role="status" className="text-xs text-muted-foreground">Loading AI actions…</p>}
    {actions && <>
      {actions.length ? <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        {actions.map(action => <li key={action.id} className="flex items-center gap-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="wrap-anywhere text-[13px] font-medium">{action.name}</p>
            <p className="text-xs text-muted-foreground">
              {kindLabels[action.kind]}
              {repoId !== undefined && (action.repositoryId === null ? ' · All repositories' : ' · This repository')}
            </p>
          </div>
          <Button size="sm" aria-label={`Edit ${action.name}`} onClick={() => edit(action)}>Edit</Button>
        </li>)}
      </ul> : <p className="text-xs text-muted-foreground">No AI actions yet.</p>}
      <Button size="sm" className="justify-self-start" onClick={() => edit({ kind: 'issue', name: '', prompt: '' })}>
        <Plus size={13} aria-hidden="true" />New action
      </Button>
    </>}

    {draft && <AppDialog title={actionId === undefined ? 'New AI action' : 'Edit AI action'} busy={busy} onClose={() => edit(null)}>
      {removing && actionId !== undefined ? <div className="grid gap-3.5">
        <p className="text-[13px]">Remove this action from {draft.repositoryId === null ? 'every repository' : 'the repository'}?</p>
        {error && <Notice notice={{ message: error, error: true }} />}
        <DialogFooter>
          <Button disabled={busy} onClick={() => { setError(''); setRemoving(false) }}>Cancel</Button>
          <Button className="text-destructive" disabled={busy} onClick={() => remove(actionId)}>
            {busy ? 'Removing…' : 'Remove action'}
          </Button>
        </DialogFooter>
      </div> : <form className="grid gap-3.5" onSubmit={event => { event.preventDefault(); save() }}>
        {affectsEveryRepository && <p className="text-xs text-muted-foreground">Changes apply to every repository.</p>}
        <fieldset className="grid min-w-0 gap-3.5" disabled={busy}>
          {actionId === undefined && !!actions?.length && <FormField label="Copy from">
            <NativeSelect value="" onChange={event => {
              const source = actions.find(action => action.id === Number(event.currentTarget.value))
              if (source) edit({ kind: source.kind, name: source.name, prompt: source.prompt })
            }}>
              <option value="" disabled>Choose an action…</option>
              {actions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </NativeSelect>
          </FormField>}
          <FormField label="Name">
            <Input data-initial-focus required value={draft.name} onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />
          </FormField>
          <FormField label="Available on">
            <NativeSelect value={draft.kind} onChange={event => {
              const kind = event.currentTarget.value as AiAction['kind']
              const prompt = draft.prompt.replaceAll(actionLinkTokens[draft.kind], actionLinkTokens[kind])
              setDraft({ ...draft, kind, prompt })
            }}>
              <option value="issue">{kindLabels.issue}</option>
              <option value="pull_request">{kindLabels.pull_request}</option>
            </NativeSelect>
          </FormField>
          <div className="grid gap-1.5">
            <FormField label="Prompt">
              <textarea required aria-describedby={promptHint}
                className={cn(controlStyles, 'h-32 resize-y py-2 leading-relaxed')}
                value={draft.prompt} onChange={event => setDraft({ ...draft, prompt: event.currentTarget.value })} />
            </FormField>
            <p id={promptHint} className="text-xs text-muted-foreground">
              Place <code>{actionLinkTokens[draft.kind]}</code> where GitDeck should insert the GitHub link. Without it, the link goes at the end.
            </p>
          </div>
        </fieldset>
        {error && <Notice notice={{ message: error, error: true }} />}
        <DialogFooter>
          {actionId !== undefined && <Button className="mr-auto text-destructive" disabled={busy}
            onClick={() => { setError(''); setRemoving(true) }}>Remove…</Button>}
          {defaultPrompt && draft.prompt !== defaultPrompt && <Button disabled={busy}
            onClick={() => setDraft({ ...draft, prompt: defaultPrompt })}>Reset prompt</Button>}
          <Button disabled={busy} onClick={() => edit(null)}>Cancel</Button>
          <Button type="submit" variant="default" disabled={busy}>{busy ? 'Saving…' : 'Save action'}</Button>
        </DialogFooter>
      </form>}
    </AppDialog>}
  </div>
}
