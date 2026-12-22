import { useEffect, useState } from 'react'
import { api, type AiAction } from '@/api'

export const actionLinkTokens = { pull_request: '{{pr_link}}', issue: '{{issue_link}}' } as const

export const aiActionProviders = [
  { id: 't3', name: 'T3 Code', openDraft: api.openT3Item },
]

/** The actions available in a repository, or without one only those shared by every repository. */
export function useAiActions(repoId?: number) {
  const [data, setData] = useState<AiAction[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void api.aiActions(repoId).then(
      loaded => { if (current) setData(loaded) },
      () => { if (current) setLoadFailed(true) },
    )
    return () => { current = false }
  }, [repoId, attempt])

  const retry = () => {
    setLoadFailed(false)
    setAttempt(previous => previous + 1)
  }

  return { data, setData, loading: data === null && !loadFailed, loadFailed, retry }
}
