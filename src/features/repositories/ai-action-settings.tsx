import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { api, type RepositoryAiAction } from '@/api'
import { AppDialog } from '@/components/shared/app-dialog'
import { FormField } from '@/components/shared/form-field'
import { Notice } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { controlStyles, Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { errorText } from '@/lib/format'
import { cn } from '@/lib/utils'
import { actionLinkTokens, aiActionProviders, savedTemplatePrompt, useAiActionTemplatePrompts, useRepositoryAiActions } from './ai-actions'

type TemplateDraft = { source: 'template'; providerId: string; templateId: string; customized: boolean }
type ActionDraft = Omit<RepositoryAiAction, 'id'> & (TemplateDraft | { source: 'custom'; id?: number })

const kinds = ['pull_request', 'issue'] as const
const kindLabels = { pull_request: 'Pull requests', issue: 'Issues' }
const templateChoices = aiActionProviders.flatMap(provider => provider.templates.map(template => ({
  providerId: provider.id, template, value: `${provider.id}/${template.id}`,
})))

export function AiActionSettings({ repoId }: { repoId?: number }) {
  const shared = repoId === undefined
  const repositoryActions = useRepositoryAiActions(repoId)
  const templates = useAiActionTemplatePrompts()
  const { data: actions, setData: setActions } = repositoryActions
  const { data: templatePrompts, setData: setTemplatePrompts } = templates
  const { loading, loadFailed, retry } = shared ? templates : repositoryActions
  const [draft, setDraft] = useState<ActionDraft | null>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const promptHint = useId()
  const actionId = draft?.source === 'custom' ? draft.id : undefined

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

  function updateTemplate({ providerId, templateId }: TemplateDraft, prompt: string | null) {
    return update(async () => {
      await api.setAiActionTemplatePrompt(providerId, templateId, prompt)
      setTemplatePrompts(current => {
        const others = (current ?? []).filter(entry => entry.providerId !== providerId || entry.templateId !== templateId)
        return prompt === null ? others : [...others, { providerId, templateId, prompt }]
      })
    })
  }

  function save() {
    if (!draft) return
    const prompt = draft.prompt.trim()
    if (!prompt) { setError('Enter a prompt.'); return }
    if (draft.source === 'template') {
      const token = actionLinkTokens[draft.kind]
      if (!prompt.includes(token)) {
        setError(`Include ${token} where the GitHub link should appear.`)
        return
      }
      void updateTemplate(draft, prompt)
      return
    }
    if (repoId === undefined) return
    const { id, kind } = draft
    const name = draft.name.trim()
    if (!name) { setError('Enter an action name.'); return }
    void update(async () => {
      const saved = await api.saveRepositoryAiAction(repoId, { kind, name, prompt }, id)
      setActions(current => {
        const previous = current ?? []
        return id === undefined
          ? [...previous, saved]
          : previous.map(action => action.id === id ? saved : action)
      })
    })
  }

  function remove(id: number) {
    if (repoId === undefined) return
    void update(async () => {
      await api.removeRepositoryAiAction(repoId, id)
      setActions(current => current?.filter(action => action.id !== id) ?? [])
    })
  }

  return <div className="grid gap-4">
    {loadFailed && <Notice notice={{ message: 'Could not load AI actions.', error: true, action: { label: 'Try again', run: retry } }} />}
    {loading && <p role="status" className="text-xs text-muted-foreground">Loading AI actions…</p>}
    {shared && aiActionProviders.map(provider => <div key={provider.id} role="group" aria-label={provider.name} className="rounded-lg border">
      <h4 className="rounded-t-lg border-b bg-muted px-3 py-2 text-[13px] font-medium">{provider.name}</h4>
      {kinds.map(kind => {
        const templates = provider.templates.filter(template => template.kind === kind)
        if (!templates.length) return null
        return <div key={kind} className="px-3 pt-2.5 pb-0.5 not-first-of-type:border-t">
          <h5 className="text-xs font-medium text-muted-foreground">{kindLabels[kind]}</h5>
          <ul className="divide-y divide-border-subtle">
            {templates.map(({ id, name, prompt: defaultPrompt }) => {
              const saved = savedTemplatePrompt(templatePrompts, provider.id, id)
              const prompt = saved ?? defaultPrompt
              return <li key={id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="wrap-anywhere text-[13px] font-medium">{name}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{prompt}</p>
                </div>
                <Button size="sm" aria-label={`Edit prompt for ${name}`} disabled={loading || loadFailed}
                  onClick={() => edit({ source: 'template', providerId: provider.id, templateId: id, customized: saved !== undefined, kind, name, prompt })}>
                  Edit prompt
                </Button>
              </li>
            })}
          </ul>
        </div>
      })}
    </div>)}
    {actions && <div>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <h4 className="text-[13px] font-medium">Custom actions</h4>
        <Button size="sm" onClick={() => edit({ source: 'custom', kind: 'issue', name: '', prompt: '' })}>
          <Plus size={13} aria-hidden="true" />New action
        </Button>
      </div>
      {actions.length ? <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        {actions.map(action => <li key={action.id} className="flex items-center gap-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="wrap-anywhere text-[13px] font-medium">{action.name}</p>
            <p className="text-xs text-muted-foreground">{kindLabels[action.kind]}</p>
          </div>
          <Button size="sm" aria-label={`Edit ${action.name}`} onClick={() => edit({ ...action, source: 'custom' })}>Edit</Button>
        </li>)}
      </ul> : <p className="text-xs text-muted-foreground">No custom actions yet.</p>}
    </div>}

    {draft && <AppDialog title={draft.source === 'template' ? `Edit prompt · ${draft.name}` : actionId === undefined ? 'New AI action' : 'Edit AI action'}
      busy={busy} onClose={() => edit(null)}>
      {removing && actionId !== undefined ? <div className="grid gap-3.5">
        <p className="text-[13px]">Remove this action from the repository?</p>
        {error && <Notice notice={{ message: error, error: true }} />}
        <DialogFooter>
          <Button disabled={busy} onClick={() => { setError(''); setRemoving(false) }}>Cancel</Button>
          <Button className="text-destructive" disabled={busy} onClick={() => remove(actionId)}>
            {busy ? 'Removing…' : 'Remove action'}
          </Button>
        </DialogFooter>
      </div> : <form className="grid gap-3.5" onSubmit={event => { event.preventDefault(); save() }}>
        <fieldset className="grid min-w-0 gap-3.5" disabled={busy}>
          {draft.source === 'custom' && <>
            {actionId === undefined && <FormField label="Template">
              <NativeSelect value="" disabled={templates.loading || templates.loadFailed} onChange={event => {
                const choice = templateChoices.find(entry => entry.value === event.currentTarget.value)
                if (!choice) return
                const { providerId, template } = choice
                const prompt = savedTemplatePrompt(templatePrompts, providerId, template.id) ?? template.prompt
                edit({ source: 'custom', kind: template.kind, name: template.name, prompt })
              }}>
                <option value="" disabled>Choose a template…</option>
                {templateChoices.map(({ value, template }) => <option key={value} value={value}>{template.name}</option>)}
              </NativeSelect>
            </FormField>}
            <FormField label="Name">
              <Input data-initial-focus required value={draft.name} onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />
            </FormField>
            <FormField label="Available on">
              <NativeSelect value={draft.kind} onChange={event => {
                const kind = event.currentTarget.value as RepositoryAiAction['kind']
                const prompt = draft.prompt.replaceAll(actionLinkTokens[draft.kind], actionLinkTokens[kind])
                setDraft({ ...draft, kind, prompt })
              }}>
                <option value="issue">{kindLabels.issue}</option>
                <option value="pull_request">{kindLabels.pull_request}</option>
              </NativeSelect>
            </FormField>
          </>}
          <div className="grid gap-1.5">
            <FormField label="Prompt">
              <textarea data-initial-focus={draft.source === 'template' ? '' : undefined} required aria-describedby={promptHint}
                className={cn(controlStyles, 'h-32 resize-y py-2 leading-relaxed')}
                value={draft.prompt} onChange={event => setDraft({ ...draft, prompt: event.currentTarget.value })} />
            </FormField>
            <p id={promptHint} className="text-xs text-muted-foreground">
              Place <code>{actionLinkTokens[draft.kind]}</code> where GitDeck should insert the GitHub link.
            </p>
          </div>
        </fieldset>
        {error && <Notice notice={{ message: error, error: true }} />}
        <DialogFooter>
          {actionId !== undefined && <Button className="mr-auto text-destructive" disabled={busy}
            onClick={() => { setError(''); setRemoving(true) }}>Remove…</Button>}
          {draft.source === 'template' && draft.customized && <Button className="mr-auto" disabled={busy}
            onClick={() => void updateTemplate(draft, null)}>Reset to default</Button>}
          <Button disabled={busy} onClick={() => edit(null)}>Cancel</Button>
          <Button type="submit" variant="default" disabled={busy}>
            {busy ? 'Saving…' : draft.source === 'template' ? 'Save prompt' : 'Save action'}
          </Button>
        </DialogFooter>
      </form>}
    </AppDialog>}
  </div>
}
