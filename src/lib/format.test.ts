import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clockTime, errorText, plural, relativeTime, repoName, shortTime, untilTime } from './format'

// A local Tuesday morning; day boundaries in untilTime are local too.
const NOW = new Date(2026, 2, 10, 9, 0)
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString()
const at = (day: number, hour: number) => new Date(2026, 2, day, hour)
const clock = (date: Date) => date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const monthDay = (date: Date) => date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => { vi.useRealTimers() })

describe('relativeTime', () => {
  it('says just now under a minute and for future times', () => {
    expect(relativeTime(ago(0.5))).toBe('Just now')
    expect(relativeTime(ago(-5))).toBe('Just now')
  })
  it('counts minutes, then hours, then days', () => {
    expect(relativeTime(ago(1))).toBe('1m ago')
    expect(relativeTime(ago(59))).toBe('59m ago')
    expect(relativeTime(ago(60))).toBe('1h ago')
    expect(relativeTime(ago(1439))).toBe('23h ago')
    expect(relativeTime(ago(1440))).toBe('1d ago')
    expect(relativeTime(ago(30 * 1440))).toBe('30d ago')
  })
  it.each([[59, '59d ago'], [60, '2mo ago'], [95, '3mo ago'], [364, '11mo ago'], [365, '1y ago'], [412, '1y ago'], [730, '2y ago']])('turns %i days into %s', (days, text) => {
    expect(relativeTime(ago(days * 1440))).toBe(text)
  })
})

describe('shortTime', () => {
  it('shortens ages under two weeks', () => {
    expect(shortTime(ago(0.5))).toBe('now')
    expect(shortTime(ago(-5))).toBe('now')
    expect(shortTime(ago(4))).toBe('4m')
    expect(shortTime(ago(60))).toBe('1h')
    expect(shortTime(ago(2 * 1440))).toBe('2d')
    expect(shortTime(ago(14 * 1440 - 1))).toBe('13d')
  })
  it('shows the date from two weeks on', () => {
    expect(shortTime(ago(14 * 1440))).toBe(monthDay(new Date(ago(14 * 1440))))
  })
  it('adds the year to a date of another year', () => {
    const day = new Date(2025, 2, 12)
    expect(shortTime(day.toISOString())).toBe(day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))
    expect(shortTime(day.toISOString())).toContain('2025')
    expect(shortTime(new Date(2026, 0, 2).toISOString())).not.toContain('2026')
  })
})

describe('clockTime', () => {
  it('shows only the time, whatever the day', () => {
    expect(clockTime(at(11, 9).toISOString())).toBe(clock(at(11, 9)))
  })
})

describe('untilTime', () => {
  it('shows only the time for today, or a time already past', () => {
    expect(untilTime(at(10, 17).toISOString())).toBe(clock(at(10, 17)))
    expect(untilTime(at(9, 17).toISOString())).toBe(clock(at(9, 17)))
  })
  it('names tomorrow and the days of this week', () => {
    expect(untilTime(at(11, 9).toISOString())).toBe(`Tomorrow ${clock(at(11, 9))}`)
    const friday = at(13, 9)
    expect(untilTime(friday.toISOString())).toBe(`${friday.toLocaleDateString(undefined, { weekday: 'short' })} ${clock(friday)}`)
  })
  it('shows only the date a week or more ahead', () => {
    expect(untilTime(at(17, 9).toISOString())).toBe(monthDay(at(17, 9)))
  })
  it('adds the year to a date of another year', () => {
    const day = new Date(2027, 2, 12, 9)
    expect(untilTime(day.toISOString())).toBe(day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))
    expect(untilTime(day.toISOString())).toContain('2027')
  })
})

describe('plural', () => {
  it('uses the singular for one only', () => {
    expect([0, 1, 2].map(count => plural(count, 'uncommitted change'))).toEqual(['0 uncommitted changes', '1 uncommitted change', '2 uncommitted changes'])
  })
})

describe('repoName', () => {
  it('names the owner only when another repository has the same name', () => {
    const slugs = ['acme/api', 'acme/my-api', 'acme/docs', 'globex/docs']
    expect(slugs.map(slug => repoName(slug, slugs))).toEqual(['api', 'my-api', 'acme/docs', 'globex/docs'])
  })
})

describe('errorText', () => {
  it('uses the message of an Error and the text of anything else', () => {
    expect(errorText(new Error('boom'))).toBe('boom')
    expect(errorText('rate limited')).toBe('rate limited')
    expect(errorText(42)).toBe('42')
  })
})
