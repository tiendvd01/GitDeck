import { describe, expect, it } from 'vitest'
import type { ItemTriage, NotifiedEvent, NotifiedThread, Repository, WorkItem } from '@/api'
import { activeFilterCount } from './filters'
import {
  defaultFilters, describe as describeItem, groupItems, inboxViews, inView, matchesFilters, reasonFor, snoozePresets, usesStatus,
  type HeldRow, type InboxView, type ItemInfo, type WorkFilters,
} from './triage'

// Made-up data; timestamps compare as text, like the app's.
const NOW = '2026-03-10T12:00:00Z'
const repo: Repository = {
  id: 1, provider: 'github', host: 'github.com', slug: 'acme/widgets', webUrl: 'https://github.com/acme/widgets',
  defaultBranch: 'main', checkoutPath: null, hasToken: false, lastSyncedAt: null, syncError: null,
}
const item = (patch: Partial<WorkItem> = {}): WorkItem => ({
  id: 1, repositoryId: 1, kind: 'issue', number: 7, title: 'Widgets flicker', body: '', state: 'open', author: 'bob',
  labels: [], assignees: [], url: 'https://github.com/acme/widgets/issues/7', updatedAt: '2026-03-10T10:00:00Z',
  baseRef: null, baseSha: null, headSha: null, requestedReviewers: [], reviewDecision: null, checks: null, ...patch,
})
const triage = (patch: Partial<ItemTriage>): ItemTriage =>
  ({ itemId: 1, pinnedAt: null, archivedAt: null, snoozedUntil: null, seenAt: null, ...patch })
const info = (itemPatch: Partial<WorkItem> = {}, triagePatch?: Partial<ItemTriage>, login: string | null = 'Ann') =>
  describeItem(item(itemPatch), repo, triagePatch && triage(triagePatch), login, NOW)
/** Read: seen at its current updatedAt. */
const read = (itemPatch: Partial<WorkItem> = {}, triagePatch: Partial<ItemTriage> = {}) =>
  info(itemPatch, { seenAt: itemPatch.updatedAt ?? item().updatedAt, ...triagePatch })
const ids = (items: ItemInfo[]) => items.map(entry => entry.item.id)

describe('describe', () => {
  it('is unread until seen at its current version', () => {
    expect(info().unread).toBe(true)
    expect(info({}, { seenAt: '2026-03-10T10:00:00Z' }).unread).toBe(false)
    expect(info({}, { seenAt: '2026-03-10T09:00:00Z' }).unread).toBe(true)
  })
  it('stays archived only until the item changes', () => {
    expect(info({}, { archivedAt: '2026-03-10T10:00:00Z' }).archived).toBe(true)
    expect(info({}, { archivedAt: '2026-03-10T09:00:00Z' }).archived).toBe(false)
    expect(info().archived).toBe(false)
  })
  it('tells a running snooze from one that ended', () => {
    expect(info({}, { snoozedUntil: '2026-03-10T13:00:00Z' })).toMatchObject({ snoozed: true, snoozeEnded: false })
    expect(info({}, { snoozedUntil: '2026-03-10T11:00:00Z' })).toMatchObject({ snoozed: false, snoozeEnded: true })
    expect(info()).toMatchObject({ snoozed: false, snoozeEnded: false })
  })
  it('matches the login to assignees and author without case', () => {
    expect(info({ assignees: ['ann'] })).toMatchObject({ assigned: true, mine: false })
    expect(info({ author: 'ANN' })).toMatchObject({ assigned: false, mine: true })
    expect(info({ assignees: ['ann'], author: 'ann' }, undefined, null)).toMatchObject({ assigned: false, mine: false })
  })
  it('is pinned when it has a pin time', () => {
    expect(info({}, { pinnedAt: '2026-03-09T00:00:00Z' }).pinned).toBe(true)
    expect(info().pinned).toBe(false)
  })
})

describe('inView', () => {
  const views = (entry: ItemInfo) => (Object.keys(inboxViews) as InboxView[]).filter(view => inView(entry, view))
  const snoozed = { snoozedUntil: '2026-03-10T13:00:00Z' }
  const archived = { archivedAt: '2026-03-10T10:00:00Z' }

  it('puts items in All and the view of their kind', () => {
    expect(views(info())).toEqual(['all', 'issues'])
    expect(views(info({ kind: 'pull_request' }))).toEqual(['all', 'pulls'])
  })
  it('adds Assigned to me and Created by me for your items', () => {
    expect(views(info({ assignees: ['ann'] }))).toEqual(['all', 'assigned', 'issues'])
    expect(views(info({ author: 'ann' }))).toEqual(['all', 'created', 'issues'])
  })
  it('lists snoozed and archived items only in their own view', () => {
    expect(views(info({ assignees: ['ann'] }, snoozed))).toEqual(['snoozed'])
    expect(views(info({ author: 'ann' }, archived))).toEqual(['archived'])
    expect(views(info({}, { ...snoozed, ...archived }))).toEqual(['snoozed'])
  })
  it('lists open pull requests that ask for your review in Review requests', () => {
    const asked: Partial<WorkItem> = { kind: 'pull_request', requestedReviewers: ['ANN', 'dee'] }
    expect(views(info(asked))).toEqual(['all', 'reviews', 'pulls'])
    expect(views(info({ ...asked, state: 'draft' }))).toEqual(['all', 'reviews', 'pulls'])
    expect(views(info({ ...asked, state: 'merged' }))).toEqual(['all', 'pulls'])
    expect(views(info({ ...asked, requestedReviewers: ['dee'] }))).toEqual(['all', 'pulls'])
    expect(views(info(asked, undefined, null))).toEqual(['all', 'pulls'])
    expect(views(info(asked, snoozed))).toEqual(['snoozed'])
  })
  it('applies the status filter to views of work', () => {
    expect((Object.keys(inboxViews) as InboxView[]).filter(usesStatus)).toEqual(['all', 'assigned', 'created', 'reviews', 'pulls', 'issues'])
  })
})

describe('matchesFilters', () => {
  const match = (entry: ItemInfo, query = '', filters: Partial<WorkFilters> = {}, repositoryIds: number[] = [], withStatus = true) =>
    matchesFilters(entry, query, { ...defaultFilters, ...filters }, new Set(repositoryIds), withStatus)

  it('keeps work from any of the chosen repositories', () => {
    expect(match(info(), '', {}, [1, 2])).toBe(true)
    expect(match(info({ repositoryId: 2 }), '', {}, [1, 2])).toBe(true)
    expect(match(info({ repositoryId: 3 }), '', {}, [1, 2])).toBe(false)
  })
  it('filters by status, counting drafts as open, unless status does not apply', () => {
    expect(match(info())).toBe(true)
    expect(match(info({ state: 'draft' }))).toBe(true)
    expect(match(info({ state: 'merged' }))).toBe(false)
    expect(match(info({ state: 'closed' }), '', { status: 'closed' })).toBe(true)
    expect(match(info(), '', { status: 'closed' })).toBe(false)
    expect(match(info({ state: 'closed' }), '', { status: 'all' })).toBe(true)
    expect(match(info({ state: 'closed' }), '', {}, [], false)).toBe(true)
  })
  it('filters by label and assignee', () => {
    const entry = info({ labels: ['bug'], assignees: ['dee'] })
    expect(match(entry, '', { label: 'bug', assignee: 'dee' })).toBe(true)
    expect(match(entry, '', { label: 'ui' })).toBe(false)
    expect(match(entry, '', { assignee: 'ann' })).toBe(false)
  })
  it('combines pull request review, branch and date filters and distinguishes unknown metadata', () => {
    const filterMetadata = {
      createdAt: '2026-03-09T00:00:00Z', closedAt: null, mergedAt: null,
      milestone: null, issueType: null, headRef: 'feature/picker', locked: false, stateReason: null,
    }
    const pull = info({ kind: 'pull_request', state: 'draft', checks: 'pending', requestedReviewers: ['dee'], baseRef: 'main', filterMetadata })
    expect(match(pull, '', {
      status: 'draft', reviewer: 'DEE', checks: 'pending', head: 'feature/picker', base: 'main',
      missingMilestone: true, locked: 'unlocked', dateBy: 'created', from: '2026-03-09', to: '2026-03-09',
    })).toBe(true)
    expect(match(pull, '', { review: 'APPROVED' })).toBe(false)
    expect(match(pull, '', { dateBy: 'created', from: '2026-03-10' })).toBe(false)
    expect(match(info(), '', { missingMilestone: true })).toBe(false)
    expect(match(info(), '', { locked: 'unlocked' })).toBe(false)
  })
  it('finds the query in title, number, repository, author and labels, ignoring case', () => {
    const entry = info({ labels: ['regression'] })
    for (const query of ['FLICKER', '7', '#7', 'acme/widgets', 'Bob', 'regress', '  ']) expect(match(entry, query), query).toBe(true)
    expect(match(entry, 'picker')).toBe(false)
    expect(match(entry, '#8')).toBe(false)
  })
  it('counts the filters that differ from the defaults', () => {
    expect(activeFilterCount(defaultFilters)).toBe(0)
    expect(activeFilterCount({ ...defaultFilters, label: 'bug' })).toBe(1)
    expect(activeFilterCount({ ...defaultFilters, status: 'all', label: 'bug', assignee: 'dee' })).toBe(3)
  })
})

describe('groupItems', () => {
  it('puts each item in the first group it fits and drops empty groups', () => {
    const ended = read({ id: 1 }, { snoozedUntil: '2026-03-10T11:00:00Z' })
    const unreadAssigned = info({ id: 2, assignees: ['ann'] })
    const unread = info({ id: 3 })
    const readMine = read({ id: 4, author: 'ann' })
    const readOther = read({ id: 5 })
    const groups = groupItems([readOther, readMine, unread, unreadAssigned, ended], 'all')
    expect(groups.map(group => [group.id, ids(group.items)])).toEqual([
      ['needs-you', [2, 1]], ['new', [3]], ['yours', [4]], ['other', [5]],
    ])
    expect(groupItems([unread], 'all').map(group => group.id)).toEqual(['new'])
    expect(groupItems([], 'all')).toEqual([])
  })
  it('groups the Pull requests view by what each pull request waits for', () => {
    const pull = (id: number, patch: Partial<WorkItem> = {}, triagePatch?: Partial<ItemTriage>) =>
      info({ id, kind: 'pull_request', author: 'ann', ...patch }, triagePatch)
    const groups = groupItems([
      pull(1, { author: 'bob' }),
      pull(2, { state: 'draft' }),
      pull(3),
      pull(4, { reviewDecision: 'REVIEW_REQUIRED', updatedAt: '2026-03-10T11:00:00Z' }),
      pull(5, { reviewDecision: 'APPROVED' }),
      pull(6, { reviewDecision: 'CHANGES_REQUESTED', state: 'draft' }),
      pull(7, { author: 'bob', requestedReviewers: ['ann'] }),
      // First fit: asked to review your own approved pull request, and a closed one that was approved.
      pull(8, { reviewDecision: 'APPROVED', requestedReviewers: ['ann'] }, { pinnedAt: '2026-03-01T00:00:00Z' }),
      pull(9, { reviewDecision: 'APPROVED', state: 'merged', requestedReviewers: ['ann'] }),
    ], 'pulls')
    expect(groups.map(group => [group.title, ids(group.items)])).toEqual([
      ['Needs your review', [8, 7]], ['Returned to you', [6]], ['Approved', [5]],
      ['Waiting for review', [4, 3]], ['Drafts', [2]], ['Other pull requests', [9, 1]],
    ])
    // Other views keep their groups.
    expect(groupItems([pull(7, { author: 'bob', requestedReviewers: ['ann'] })], 'reviews').map(group => group.id)).toEqual(['needs-you'])
  })
  it('keeps a pull request that waits for your review in Needs you after you read it', () => {
    const asked: Partial<WorkItem> = { id: 7, kind: 'pull_request', requestedReviewers: ['ann'] }
    const placed = (entry: ItemInfo, view: InboxView = 'all') => groupItems([entry], view).map(group => group.id)
    expect(placed(read(asked))).toEqual(['needs-you'])
    // Reviewed: the next sync no longer lists you.
    expect(placed(read({ ...asked, requestedReviewers: [] }))).toEqual(['other'])
    expect(placed(read({ ...asked, requestedReviewers: [], author: 'ann' }))).toEqual(['yours'])
    expect(placed(read(asked), 'pulls')).toEqual(['needs-review'])
  })
  it('keeps the opened item in its group once it is read, and moves it when it is unread again', () => {
    const held = { id: 2, group: 'new' }
    const group = (entry: ItemInfo, row: HeldRow | null = held) => groupItems([entry], 'all', undefined, row)[0].id
    expect(group(read({ id: 2 }))).toBe('new')
    expect(group(read({ id: 2 }), null)).toBe('other')
    expect(group(read({ id: 3 }))).toBe('other')
    expect(group(info({ id: 2 }), { id: 2, group: 'other' })).toBe('new')
    // New activity that needs you: the rules place it, not the old row.
    expect(group(info({ id: 2, assignees: ['ann'] }))).toBe('needs-you')
    // So does a review you were asked for after you selected the row, read or not.
    expect(group(read({ id: 2, kind: 'pull_request', requestedReviewers: ['ann'] }))).toBe('needs-you')
  })
  it('sorts pinned first, then most recently updated, then newest id', () => {
    const older = info({ id: 1, updatedAt: '2026-03-01T00:00:00Z' })
    const pinned = info({ id: 2, updatedAt: '2026-02-01T00:00:00Z' }, { pinnedAt: '2026-03-02T00:00:00Z' })
    const newest = info({ id: 3, updatedAt: '2026-03-05T00:00:00Z' })
    const sameTime = info({ id: 4, updatedAt: '2026-03-05T00:00:00Z' })
    expect(ids(groupItems([older, newest, pinned, sameTime], 'all')[0].items)).toEqual([2, 4, 3, 1])
  })
  it('lists Snoozed by the snooze that ends first', () => {
    const later = info({ id: 1 }, { snoozedUntil: '2026-03-12T00:00:00Z' })
    const sooner = info({ id: 2 }, { snoozedUntil: '2026-03-11T00:00:00Z' })
    const [group, ...rest] = groupItems([later, sooner], 'snoozed')
    expect(rest).toEqual([])
    expect(group).toMatchObject({ id: 'snoozed', hint: 'ending soonest first' })
    expect(ids(group.items)).toEqual([2, 1])
  })
  it('lists Archived as one group, pinned first', () => {
    const plain = info({ id: 1, updatedAt: '2026-03-05T00:00:00Z' }, { archivedAt: '2026-03-05T00:00:00Z' })
    const pinned = info({ id: 2, updatedAt: '2026-03-01T00:00:00Z' }, { archivedAt: '2026-03-01T00:00:00Z', pinnedAt: '2026-03-01T00:00:00Z' })
    const groups = groupItems([plain, pinned], 'archived')
    expect(groups.map(group => [group.id, ids(group.items)])).toEqual([['archived', [2, 1]]])
  })
})

describe('reasonFor', () => {
  const reason = (entry: ItemInfo) => reasonFor(entry, until => `until ${until}`)

  it('gives one reason, in priority order', () => {
    expect(reason(info({ assignees: ['ann'] }, { snoozedUntil: '2026-03-10T13:00:00Z' })))
      .toEqual({ kind: 'snoozed', label: 'Snoozed · until 2026-03-10T13:00:00Z' })
    expect(reason(info({ assignees: ['ann'] }, { snoozedUntil: '2026-03-10T11:00:00Z' }))).toEqual({ kind: 'snooze-ended', label: 'Snooze ended' })
    expect(reason(info({ assignees: ['ann'], requestedReviewers: ['ann'], kind: 'pull_request' })))
      .toEqual({ kind: 'review-requested', label: 'Review requested' })
    expect(reason(info({ requestedReviewers: ['ann'], kind: 'pull_request' }, { snoozedUntil: '2026-03-10T11:00:00Z' })).kind).toBe('snooze-ended')
    expect(reason(info({ assignees: ['ann'], author: 'ann' }))).toEqual({ kind: 'assigned', label: 'Assigned' })
    expect(reason(info({ author: 'ann', kind: 'pull_request' }))).toEqual({ kind: 'yours', label: 'Your PR' })
    expect(reason(info({ author: 'ann' }))).toEqual({ kind: 'yours', label: 'Your issue' })
    expect(reason(info())).toEqual({ kind: 'author', label: 'by bob' })
    expect(reason(info({ author: null }))).toEqual({ kind: 'author', label: 'No author' })
  })
})

describe('snoozePresets', () => {
  // 2026-03-10 is a Tuesday; times are local, like the menu's.
  const local = (day: number, hour: number) => new Date(2026, 2, day, hour).toISOString()

  it('offers this evening before 17:00 and next Monday morning', () => {
    const now = new Date(2026, 2, 10, 9, 30)
    expect(snoozePresets(now).map(preset => [preset.id, preset.until])).toEqual([
      ['hour', new Date(now.getTime() + 3_600_000).toISOString()],
      ['evening', local(10, 18)],
      ['tomorrow', local(11, 9)],
      ['week', local(16, 9)],
    ])
  })
  it('drops this evening from 17:00', () => {
    expect(snoozePresets(new Date(2026, 2, 10, 17)).map(preset => preset.id)).toEqual(['hour', 'tomorrow', 'week'])
  })
  it('leaves next week out on a Sunday, when it is the same morning as tomorrow', () => {
    const sunday = snoozePresets(new Date(2026, 2, 15, 10))
    expect(sunday.map(preset => preset.id)).toEqual(['hour', 'evening', 'tomorrow'])
    expect(sunday.at(-1)?.until).toBe(local(16, 9))
    expect(snoozePresets(new Date(2026, 2, 14, 10)).map(preset => preset.id)).toEqual(['hour', 'evening', 'tomorrow', 'week'])
  })
  it('moves next week a full week ahead on a Monday', () => {
    expect(snoozePresets(new Date(2026, 2, 9, 10)).find(preset => preset.id === 'week')?.until).toBe(local(16, 9))
  })
})

describe('notification events', () => {
  const notified = (event: NotifiedEvent, updatedAt = '2026-03-10T10:00:00Z'): NotifiedThread =>
    ({ eventId: event, url: item().url, repo: 'acme/widgets', number: 7, title: 'Widgets flicker', event, actor: 'bob', updatedAt })
  const withEvent = (event: NotifiedEvent, triagePatch?: Partial<ItemTriage>, itemPatch: Partial<WorkItem> = {}) =>
    describeItem(item(itemPatch), repo, triagePatch && triage(triagePatch), 'Ann', NOW, [notified(event)])
  const reason = (entry: ItemInfo) => reasonFor(entry, until => `until ${until}`)

  it('names the event on an unread item and moves it to Needs you', () => {
    expect(withEvent('mention').event).toBe('mention')
    expect(withEvent('comment', { seenAt: '2026-03-10T09:00:00Z' }).event).toBe('comment')
    expect(reason(withEvent('mention'))).toEqual({ kind: 'mention', label: 'Mentioned' })
    expect(reason(withEvent('assign'))).toEqual({ kind: 'assigned', label: 'Assigned' })
    expect(reason(withEvent('review_requested'))).toEqual({ kind: 'review-requested', label: 'Review requested' })
    expect(reason(withEvent('comment'))).toEqual({ kind: 'comment', label: 'New comment' })
    expect(reason(withEvent('comment', undefined, { kind: 'pull_request', requestedReviewers: ['ann'] })).kind).toBe('comment')
    // Someone else's issue: unread alone is New activity, the event makes it need you.
    expect(groupItems([info()], 'all').map(group => group.id)).toEqual(['new'])
    expect(groupItems([withEvent('mention')], 'all').map(group => group.id)).toEqual(['needs-you'])
  })
  it('drops the event once the item is read, also when it changes later for another reason', () => {
    const read = withEvent('mention', { seenAt: '2026-03-10T10:00:00Z' })
    expect(read.event).toBeUndefined()
    expect(reason(read)).toEqual({ kind: 'author', label: 'by bob' })
    const changedLater = withEvent('mention', { seenAt: '2026-03-10T10:00:00Z' }, { updatedAt: '2026-03-10T11:00:00Z' })
    expect(changedLater).toMatchObject({ unread: true, event: undefined })
  })
  it('keeps the snooze reasons first', () => {
    expect(reason(withEvent('mention', { snoozedUntil: '2026-03-10T11:00:00Z' })).kind).toBe('snooze-ended')
    expect(reason(withEvent('mention', { snoozedUntil: '2026-03-10T13:00:00Z' })).kind).toBe('snoozed')
  })
  it('uses the activity timestamp even when the synced item is older', () => {
    const merged = withEvent('merged', { seenAt: '2026-03-10T09:00:00Z' }, {
      kind: 'pull_request', state: 'merged', updatedAt: '2026-03-10T09:00:00Z',
    })
    expect(merged).toMatchObject({ event: 'merged', unread: true })
    expect(reason(merged).label).toBe('PR merged')
    expect(inView(merged, 'notifications')).toBe(true)
  })
  it('counts a notification by someone else even after newer activity by you', () => {
    const events = [{ ...notified('reopened', '2026-03-10T11:00:00Z'), actor: 'ANN' }, notified('mention')]
    const reportedAt = (seenAt: string) => describeItem(item(), repo, triage({ seenAt }), 'Ann', NOW, events)
    expect(reportedAt('2026-03-10T09:00:00Z')).toMatchObject({ event: 'mention', unread: true })
    expect(reportedAt('2026-03-10T10:00:00Z')).toMatchObject({ event: undefined, unread: false })
  })
  it('uses the same row state in Notifications after a regular work item update', () => {
    const updated = withEvent('mention', { seenAt: '2026-03-10T10:00:00Z' }, { updatedAt: '2026-03-10T11:00:00Z' })
    expect(updated.event).toBeUndefined()
    expect(groupItems([updated], 'notifications')[0].items[0]).toBe(updated)
    expect(updated.unread).toBe(true)
  })
})
