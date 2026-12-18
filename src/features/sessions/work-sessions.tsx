import { useEffect, useState } from 'react'
import { api, type ActionOption, type IntegrationRequest, type IntegrationRun, type WorkItem } from '@/api'
import { errorText } from '@/lib/format'

const sameAction = (action: ActionOption) => (entry: IntegrationRequest | IntegrationRun) =>
  entry.integrationId === action.integrationId && entry.actionId === action.actionId

/** Actions the integrations offer for an item, read again when its revision or checkout changes. */
export function useItemActions(item: WorkItem, checkoutPath?: string | null) {
  const [actions, setActions] = useState<ActionOption[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setActions([])
    setError('')
    void api.actions(item.id).then(
      next => { if (active) setActions(next) },
      problem => { if (active) setError(errorText(problem)) },
    )
    return () => { active = false }
  }, [item.id, item.headSha, item.baseSha, checkoutPath])
  return { actions, error }
}

/**
 * Actions that can start now: one per integration action, unless a session or a
 * request already exists for the current revision.
 */
export function launchableActions(item: WorkItem, actions: ActionOption[], runs: IntegrationRun[], requests: IntegrationRequest[]) {
  return actions.flatMap(action => {
    const current = (entry: IntegrationRequest | IntegrationRun) => sameAction(action)(entry) && entry.revision === action.revision
    if (runs.some(current) || requests.some(current)) return []
    const previous = runs.some(sameAction(action))
    return [{ action, title: previous && item.headSha ? 'Review new revision' : action.title }]
  })
}
