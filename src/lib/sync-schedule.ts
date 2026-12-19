/*
 * When the background sync runs: every 5 minutes while the window has focus, every 20 minutes while it is
 * visible without focus, and never while it is hidden. `lastSyncAt` is when the last sync of any kind ended.
 */

const FOCUSED = 5 * 60_000
const UNFOCUSED = 20 * 60_000

export function syncDue({ lastSyncAt, now, focused, hidden }: { lastSyncAt: number; now: number; focused: boolean; hidden: boolean }) {
  return !hidden && now - lastSyncAt >= (focused ? FOCUSED : UNFOCUSED)
}
