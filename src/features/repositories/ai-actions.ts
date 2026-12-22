import { useEffect, useState } from 'react'
import { api, type RepositoryAiAction } from '@/api'

export const aiActionTemplates: Omit<RepositoryAiAction, 'id'>[] = [
  {
    kind: 'pull_request',
    name: 'Summarize pull request',
    prompt: 'Summarize the purpose and main changes of this pull request. Include the tests run, open questions, and behavior reviewers should verify.',
  },
  {
    kind: 'pull_request',
    name: 'Review changes',
    prompt: 'Review the changes in this pull request for correctness and regressions. List findings with file and line references and suggest tests for any gaps.',
  },
  {
    kind: 'issue',
    name: 'Summarize issue',
    prompt: 'Summarize this issue and its discussion. Identify the reported and expected behavior, reproduction details, and open questions.',
  },
  {
    kind: 'issue',
    name: 'Plan a fix',
    prompt: 'Use this issue and the repository context to propose a fix. Describe the likely cause, affected files, implementation steps, and tests to verify the fix.',
  },
]

export function useRepositoryAiActions(repoId: number) {
  const [actions, setActions] = useState<RepositoryAiAction[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void api.repositoryAiActions(repoId).then(
      loaded => { if (current) setActions(loaded) },
      () => { if (current) setLoadFailed(true) },
    )
    return () => { current = false }
  }, [repoId, attempt])

  const retry = () => {
    setLoadFailed(false)
    setAttempt(previous => previous + 1)
  }

  return { actions, setActions, loadFailed, retry }
}
