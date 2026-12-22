import { useEffect, useMemo, useState } from 'react'
import { api, type RepositoryAiAction, type AiActionTemplatePrompt } from '@/api'

type AiActionTemplate = Omit<RepositoryAiAction, 'id'> & { id: string }
export const actionLinkTokens = { pull_request: '{{pr_link}}', issue: '{{issue_link}}' } as const

export const aiActionTemplates: AiActionTemplate[] = [
  {
    id: 'summarize-pull-request',
    kind: 'pull_request',
    name: 'Summarize pull request',
    prompt: `Summarize the purpose and main changes of this pull request. Include the tests run, open questions, and behavior reviewers should verify.\n\nLink: ${actionLinkTokens.pull_request}`,
  },
  {
    id: 'review-changes',
    kind: 'pull_request',
    name: 'Review changes',
    prompt: `Review the changes in this pull request for correctness and regressions. List findings with file and line references and suggest tests for any gaps.\n\nLink: ${actionLinkTokens.pull_request}`,
  },
  {
    id: 'summarize-issue',
    kind: 'issue',
    name: 'Summarize issue',
    prompt: `Summarize this issue and its discussion. Identify the reported and expected behavior, reproduction details, and open questions.\n\nLink: ${actionLinkTokens.issue}`,
  },
  {
    id: 'plan-fix',
    kind: 'issue',
    name: 'Plan a fix',
    prompt: `Use this issue and the repository context to propose a fix. Describe the likely cause, affected files, implementation steps, and tests to verify the fix.\n\nLink: ${actionLinkTokens.issue}`,
  },
]

export const aiActionProviders = [
  { id: 't3', name: 'T3 Code', templates: aiActionTemplates, openDraft: api.openT3Item },
]

export function savedTemplatePrompt(prompts: AiActionTemplatePrompt[] | null, providerId: string, templateId: string) {
  return prompts?.find(entry => entry.providerId === providerId && entry.templateId === templateId)?.prompt
}

function useActionSettings<T>(read: (() => Promise<T>) | null) {
  const [data, setData] = useState<T | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!read) return
    let current = true
    void read().then(
      loaded => { if (current) setData(loaded) },
      () => { if (current) setLoadFailed(true) },
    )
    return () => { current = false }
  }, [read, attempt])

  const retry = () => {
    setLoadFailed(false)
    setAttempt(previous => previous + 1)
  }

  return { data, setData, loading: read !== null && data === null && !loadFailed, loadFailed, retry }
}

export function useRepositoryAiActions(repoId?: number) {
  const read = useMemo(() => repoId === undefined ? null : () => api.repositoryAiActions(repoId), [repoId])
  return useActionSettings(read)
}

export function useAiActionTemplatePrompts() {
  return useActionSettings(api.aiActionTemplatePrompts)
}
