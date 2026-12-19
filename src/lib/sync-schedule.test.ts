import { describe, expect, it } from 'vitest'
import { syncDue } from './sync-schedule'

const NOW = Date.UTC(2026, 2, 10, 9, 0)
const after = (minutes: number, state: { focused: boolean; hidden: boolean }) =>
  syncDue({ lastSyncAt: NOW - minutes * 60_000, now: NOW, ...state })

describe('syncDue', () => {
  it('syncs 5 minutes after the last sync while focused', () => {
    const focused = { focused: true, hidden: false }
    expect(after(5 - 1 / 60_000, focused)).toBe(false)
    expect(after(5, focused)).toBe(true)
    expect(after(6, focused)).toBe(true)
  })
  it('waits 20 minutes while visible without focus', () => {
    const blurred = { focused: false, hidden: false }
    expect(after(6, blurred)).toBe(false)
    expect(after(20 - 1 / 60_000, blurred)).toBe(false)
    expect(after(20, blurred)).toBe(true)
  })
  it('never syncs while hidden', () => {
    expect(after(60, { focused: false, hidden: true })).toBe(false)
    expect(after(60, { focused: true, hidden: true })).toBe(false)
  })
})
