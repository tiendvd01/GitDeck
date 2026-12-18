import { useCallback, useEffect, useRef, useState } from 'react'
import { api, desktop, type GitStatus, type Repository } from '@/api'
import { errorText } from '@/lib/format'

// Refresh timing follows Orca's source-control status scheduler.
const DEBOUNCE_MS = 125
/** Least time between two reads of one checkout. A slow read widens it, up to MAX_GAP_MS. */
const MIN_GAP_MS = 3_000
const MAX_GAP_MS = 5 * 60_000
/** Metadata stamps (HEAD, index, refs…) are cheap file stats. */
const STAMP_POLL_MS = 2_000
/** Full read even without a metadata change, to catch edits to working files. */
const SAFETY_POLL_MS = 60_000
/** Polls slow down while the window is in the background, and stop while it is hidden. */
const UNFOCUSED_FACTOR = 4

type Runner = { running: boolean; queued: boolean; lastStart: number; lastDuration: number; timer?: number }

export function changeCount(status?: GitStatus) {
  return status ? status.staged + status.unstaged + status.untracked + status.conflicted : 0
}

/**
 * Keeps the Git status of every linked checkout current. Each checkout reads
 * at most once at a time; a request during a read queues one more read.
 */
export function useGitStatus(repositories: Repository[]) {
  const [statuses, setStatuses] = useState<Record<number, GitStatus>>({})
  const [checking, setChecking] = useState<Record<number, boolean>>({})
  const runners = useRef(new Map<number, Runner>())
  const linkedIds = useRef<number[]>([])
  const linked = repositories.filter(repo => repo.checkoutPath)
  const linkedKey = linked.map(repo => `${repo.id}:${repo.checkoutPath}`).join('|')
  linkedIds.current = linked.map(repo => repo.id)

  const runner = (id: number) => {
    let entry = runners.current.get(id)
    if (!entry) runners.current.set(id, entry = { running: false, queued: false, lastStart: -Infinity, lastDuration: 0 })
    return entry
  }

  const schedule = useCallback((id: number, now = false) => {
    const entry = runner(id)
    if (entry.running) { entry.queued = true; return }
    if (entry.timer !== undefined) return
    const gap = Math.max(MIN_GAP_MS, Math.min(entry.lastDuration, MAX_GAP_MS))
    const wait = now ? DEBOUNCE_MS : Math.max(DEBOUNCE_MS, entry.lastStart + gap - performance.now())
    entry.timer = window.setTimeout(() => {
      entry.timer = undefined
      void read(id)
    }, wait)
  }, [])

  async function read(id: number) {
    const entry = runner(id)
    if (!linkedIds.current.includes(id)) return
    entry.running = true
    entry.lastStart = performance.now()
    setChecking(current => ({ ...current, [id]: true }))
    try {
      const next = await api.gitStatus(id)
      // A failed read keeps the last known state and shows the error with it.
      setStatuses(current => ({ ...current, [id]: next.error && current[id] ? { ...current[id], error: next.error, checkedAt: next.checkedAt } : next }))
    } catch (error) {
      setStatuses(current => current[id] ? { ...current, [id]: { ...current[id], error: errorText(error) } } : current)
    } finally {
      entry.lastDuration = performance.now() - entry.lastStart
      entry.running = false
      setChecking(current => ({ ...current, [id]: false }))
      if (entry.queued) {
        entry.queued = false
        schedule(id)
      }
    }
  }

  const scheduleAll = useCallback((now = false) => linkedIds.current.forEach(id => schedule(id, now)), [schedule])

  // Read every checkout when the set of linked checkouts changes.
  useEffect(() => {
    if (!desktop) return
    const ids = new Set(linkedIds.current)
    setStatuses(current => Object.fromEntries(Object.entries(current).filter(([id]) => ids.has(Number(id)))))
    for (const [id, entry] of runners.current) {
      if (!ids.has(id)) { window.clearTimeout(entry.timer); runners.current.delete(id) }
    }
    scheduleAll(true)
  }, [linkedKey, scheduleAll])

  // Metadata stamps, the safety poll, and catching up on focus.
  useEffect(() => {
    if (!desktop) return
    const stamps = new Map<number, string>()
    let stopped = false
    let stampTimer = 0
    let safetyTimer = 0
    const factor = () => document.hasFocus() ? 1 : UNFOCUSED_FACTOR

    const pollStamps = async () => {
      if (!document.hidden && linkedIds.current.length) {
        try {
          for (const { repositoryId, stamp } of await api.gitStatusStamps()) {
            const previous = stamps.get(repositoryId)
            stamps.set(repositoryId, stamp)
            if (previous !== undefined && previous !== stamp) schedule(repositoryId)
          }
        } catch { /* The next poll tries again. */ }
      }
      if (!stopped) stampTimer = window.setTimeout(pollStamps, STAMP_POLL_MS * factor())
    }
    const safetyPoll = () => {
      if (!document.hidden) scheduleAll()
      safetyTimer = window.setTimeout(safetyPoll, SAFETY_POLL_MS * factor())
    }
    const catchUp = () => { if (!document.hidden) scheduleAll() }

    void pollStamps()
    safetyTimer = window.setTimeout(safetyPoll, SAFETY_POLL_MS)
    window.addEventListener('focus', catchUp)
    document.addEventListener('visibilitychange', catchUp)
    return () => {
      stopped = true
      window.clearTimeout(stampTimer)
      window.clearTimeout(safetyTimer)
      window.removeEventListener('focus', catchUp)
      document.removeEventListener('visibilitychange', catchUp)
    }
  }, [schedule, scheduleAll])

  useEffect(() => () => runners.current.forEach(entry => {
    window.clearTimeout(entry.timer)
    entry.timer = undefined
  }), [])

  return { statuses, checking, refresh: (id: number) => schedule(id, true) }
}
