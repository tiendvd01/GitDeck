import { describe, expect, it } from 'vitest'
import type { ProjectCard, WorkItem } from '@/api'
import { fakeBoard } from '@/test/fixtures'
import { dueOf, planFields, planItems } from './project-plan'
import { dayOf } from './project-timeline'
import { describe as describeItem, groupItems, type ItemInfo } from './triage'

// Made-up data. Sprint 1 runs 30 Nov – 11 Dec, Sprint 2 14 – 25 Dec.
const TODAY = '2026-12-08'
const today = dayOf(TODAY)
const [sprint1, sprint2] = fakeBoard.fields.iterations[0].iterations
const fields = planFields(fakeBoard)
const card = (number: number, patch: Partial<ProjectCard> = {}): ProjectCard => ({
  id: `PI_${number}`, column: null, kind: 'issue', number, title: `Issue ${number}`, state: 'open', repo: 'acme/widgets',
  url: `https://github.com/acme/widgets/issues/${number}`, assignees: ['ann'], dates: {}, iterations: {}, options: {}, ...patch,
})
const plan = (patch: Partial<ProjectCard>, on = today) => {
  const { plans } = planItems({ ...fakeBoard, cards: [card(1, patch)] }, fields, on)
  return plans.get(card(1).url!)!
}
/** Items assigned to ann, on the project as `cards` say; one without a card is not on it. */
const mine = (numbers: number[], cards: ProjectCard[], pinned?: number) => {
  const { plans, sections } = planItems({ ...fakeBoard, cards }, fields, today)
  const infos = numbers.map(number => {
    const { url, title } = card(number)
    const item: WorkItem = { id: number, repositoryId: 1, kind: 'issue', number, title, body: '', state: 'open', author: 'bob', labels: [], assignees: ['ann'],
      url: url!, updatedAt: `2026-12-0${number}T00:00:00Z`, baseRef: null, baseSha: null, headSha: null, requestedReviewers: [], reviewDecision: null, checks: null }
    const triage = { itemId: number, pinnedAt: number === pinned ? '2026-12-01T00:00:00Z' : null, archivedAt: null, snoozedUntil: null, seenAt: item.updatedAt }
    return describeItem(item, undefined, triage, 'ann', `${TODAY}T12:00:00Z`, [], plans.get(url!))
  })
  return { infos, sections }
}
const shown = (groups: { id: string; items: ItemInfo[] }[]) => groups.map(group => [group.id, ...group.items.map(info => info.item.number)])

describe('the fields of a project', () => {
  it('are found by type and name, and follow what the timeline was told', () => {
    expect(fields).toEqual({ status: 'Status', iteration: 'Sprint', deadline: 'Deadline', priority: 'Priority' })
    expect(planFields(fakeBoard, { end: 'Start date', iteration: null })).toMatchObject({ deadline: 'Start date', iteration: null })
  })
})

describe('dueOf', () => {
  it.each([
    ['2026-12-07', 'Dec 7', 'late'], ['2026-12-08', 'Today', 'soon'], ['2026-12-09', 'Tomorrow', 'soon'], ['2026-12-10', 'Dec 10', 'later'],
    ['2027-01-08', 'Jan 8', 'later'], ['2027-12-08', 'Dec 8, 2027', 'later'],
  ])('says %s as %s', (date, text, tone) => expect(dueOf(date, today)).toEqual({ text, tone }))
})

describe('where an item stands in the project', () => {
  it('goes by its deadline first, then by its sprint', () => {
    expect(plan({ dates: { Deadline: '2026-12-07' }, iterations: { Sprint: sprint2 } }).section).toBe('overdue')
    expect(plan({ dates: { Deadline: TODAY }, iterations: { Sprint: sprint1 } }).section).toBe('current')
    expect(plan({ iterations: { Sprint: sprint2 } }).section).toBe('next')
    expect(plan({ dates: { Deadline: TODAY } }).section).toBe('unscheduled')
    expect(plan({}).section).toBe('unscheduled')
  })

  it('counts the first and the last day of a sprint, also around the days between two sprints', () => {
    const at = (date: string) => [sprint1, sprint2].map(sprint => plan({ iterations: { Sprint: sprint } }, dayOf(date)).section)
    expect(at('2026-11-29')).toEqual(['next', 'unscheduled'])
    expect(at('2026-11-30')).toEqual(['current', 'next'])
    expect(at('2026-12-11')).toEqual(['current', 'next'])
    expect(at('2026-12-13')).toEqual(['overdue', 'next'])
    expect(at('2026-12-14')).toEqual(['overdue', 'current'])
  })

  it('is late in a sprint that ended, unless its deadline is still to come', () => {
    const after = dayOf('2026-12-15')
    expect(plan({ iterations: { Sprint: sprint1 } }, after)).toMatchObject({ section: 'overdue', due: { text: 'Sprint 1 ended', tone: 'late' } })
    expect(plan({ iterations: { Sprint: sprint1 }, dates: { Deadline: '2026-12-20' } }, after)).toMatchObject({ section: 'unscheduled', due: { text: 'Dec 20', tone: 'later' } })
  })

  it('reads the status and the priority, and leaves out options the project no longer has', () => {
    expect(plan({ options: { Status: 'doing', Priority: 'high' } })).toMatchObject({ status: { name: 'In Progress' }, priority: { name: 'High' }, rank: 0 })
    expect(plan({ options: { Status: 'gone', Priority: 'gone' } })).toMatchObject({ status: undefined, priority: undefined, rank: 2 })
  })
})

describe('Assigned to me', () => {
  const cards = [
    card(1, { iterations: { Sprint: sprint1 } }),
    card(2, { iterations: { Sprint: sprint1 }, options: { Priority: 'low' } }),
    card(3, { iterations: { Sprint: sprint1 }, options: { Priority: 'high' } }),
    card(4, { iterations: { Sprint: sprint1 }, dates: { Deadline: '2026-12-10' }, options: { Priority: 'low' } }),
    card(5, { iterations: { Sprint: sprint2 } }),
    card(6, { dates: { Deadline: '2026-12-01' } }),
  ]

  it('groups by when items are due, the soonest and then the most urgent first', () => {
    const { infos, sections } = mine([1, 2, 3, 4, 5, 6, 7], cards)
    const groups = groupItems(infos, 'assigned', undefined, null, sections)
    expect(shown(groups)).toEqual([['overdue', 6], ['current', 4, 3, 2, 1], ['next', 5], ['unscheduled', 7]])
    expect(groups.map(({ title, hint }) => [title, hint])).toEqual([
      ['Overdue', undefined], ['This sprint', 'Sprint 1 · until Dec 11'], ['Next sprint', 'Sprint 2 · from Dec 14'], ['Everything else', undefined]])
  })

  it('keeps a pinned item on top, and a sort of your own', () => {
    const { infos, sections } = mine([1, 2, 3, 4], cards, 1)
    expect(shown(groupItems(infos, 'assigned', undefined, null, sections))).toEqual([['current', 1, 4, 3, 2]])
    expect(shown(groupItems(infos, 'assigned', 'updated-asc', null, sections))).toEqual([['current', 1, 2, 3, 4]])
  })

  it('stays as it was in the other views, without a project, and when none of its items is on the project', () => {
    const { infos, sections } = mine([1, 6], cards)
    expect(shown(groupItems(infos, 'issues', undefined, null, sections))).toEqual([['yours', 6, 1]])
    expect(shown(groupItems(infos, 'assigned'))).toEqual([['yours', 6, 1]])
    expect(shown(groupItems(mine([7, 8], cards).infos, 'assigned', undefined, null, sections))).toEqual([['yours', 8, 7]])
  })

  it('has no groups of its own in a project without a deadline or a sprint', () => {
    expect(planItems(fakeBoard, { ...fields, deadline: null, iteration: null }, today).sections).toBeUndefined()
  })
})
