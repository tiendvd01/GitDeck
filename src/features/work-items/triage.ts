import { CircleDot, Eye, GitPullRequest, Inbox, Moon, PenLine, UserCheck, Archive, type LucideIcon } from 'lucide-react'
import type { ItemTriage, NotifiedEvent, NotifiedThread, Repository, WorkItem } from '@/api'

/** Inbox views in the sidebar. Snoozed and Archived list what the others hide. */
export const inboxViews = {
  all: { title: 'All', icon: Inbox, description: 'Open issues and pull requests' },
  assigned: { title: 'Assigned to me', icon: UserCheck, description: 'Assigned to your GitHub account' },
  created: { title: 'Created by me', icon: PenLine, description: 'Opened by your GitHub account' },
  reviews: { title: 'Review requests', icon: Eye, description: 'Open pull requests that wait for your review' },
  pulls: { title: 'Pull requests', icon: GitPullRequest, description: 'Open pull requests' },
  issues: { title: 'Issues', icon: CircleDot, description: 'Open issues' },
  snoozed: { title: 'Snoozed', icon: Moon, description: 'Hidden until their snooze ends' },
  archived: { title: 'Archived', icon: Archive, description: 'Back in the inbox when they change' },
} satisfies Record<string, { title: string; icon: LucideIcon; description: string }>

export type InboxView = keyof typeof inboxViews

export type StatusScope = 'open' | 'closed' | 'all'
export type WorkFilters = { status: StatusScope; label: string; assignee: string }
export const defaultFilters: WorkFilters = { status: 'open', label: '', assignee: '' }

export type TriageMap = Map<number, ItemTriage>

/** Everything the inbox needs to place one item, worked out once per render. */
export type ItemInfo = {
  item: WorkItem
  repo?: Repository
  triage?: ItemTriage
  pinned: boolean
  unread: boolean
  archived: boolean
  snoozed: boolean
  snoozeEnded: boolean
  assigned: boolean
  mine: boolean
  /** The notification event that makes the item need you: set while it is unread and the event came after it was last read. */
  event?: NotifiedEvent
  /** An open pull request that asks for your review. */
  reviewRequested: boolean
}

export function describe(item: WorkItem, repo: Repository | undefined, triage: ItemTriage | undefined, login: string | null, now: string, notified?: NotifiedThread): ItemInfo {
  const me = login?.toLowerCase()
  return {
    item,
    repo,
    triage,
    pinned: !!triage?.pinnedAt,
    unread: !triage?.seenAt || item.updatedAt > triage.seenAt,
    archived: !!triage?.archivedAt && item.updatedAt <= triage.archivedAt,
    snoozed: !!triage?.snoozedUntil && triage.snoozedUntil > now,
    snoozeEnded: !!triage?.snoozedUntil && triage.snoozedUntil <= now,
    assigned: !!me && item.assignees.some(name => name.toLowerCase() === me),
    mine: !!me && item.author?.toLowerCase() === me,
    // Not for an event read earlier: a later change that raised none must not bring it back.
    event: notified && (!triage?.seenAt || (item.updatedAt > triage.seenAt && notified.updatedAt > triage.seenAt)) ? notified.event : undefined,
    reviewRequested: !!me && isOpen(item) && item.requestedReviewers.some(name => name.toLowerCase() === me),
  }
}

export const isOpen = (item: WorkItem) => item.state === 'open' || item.state === 'draft'

/** Whether an item belongs to a sidebar view, before the toolbar filters apply. */
export function inView(info: ItemInfo, view: InboxView) {
  if (view === 'snoozed') return info.snoozed
  if (view === 'archived') return info.archived && !info.snoozed
  if (info.snoozed || info.archived) return false
  if (view === 'assigned') return info.assigned
  if (view === 'created') return info.mine
  if (view === 'reviews') return info.reviewRequested
  if (view === 'pulls') return info.item.kind === 'pull_request'
  if (view === 'issues') return info.item.kind === 'issue'
  return true
}

/** Snoozed and Archived list every status; the other views use the status filter. */
export const usesStatus = (view: InboxView) => view !== 'snoozed' && view !== 'archived'

/** The sidebar repository, the toolbar's text filter and the filter menu. */
export function matchesFilters(info: ItemInfo, query: string, filters: WorkFilters, repositoryId: number | null, withStatus: boolean) {
  const { item } = info
  if (repositoryId !== null && item.repositoryId !== repositoryId) return false
  if (withStatus && filters.status !== 'all' && isOpen(item) !== (filters.status === 'open')) return false
  if (filters.label && !item.labels.includes(filters.label)) return false
  if (filters.assignee && !item.assignees.includes(filters.assignee)) return false
  const terms = query.trim().replace(/^#(?=\d)/, '').toLowerCase()
  if (!terms) return true
  return `${item.title} ${item.number} ${info.repo?.slug ?? ''} ${item.author ?? ''} ${item.labels.join(' ')}`.toLowerCase().includes(terms)
}

export type ItemGroup = { id: string; title: string; hint?: string; items: ItemInfo[] }

const byPinThenRecent = (a: ItemInfo, b: ItemInfo) =>
  Number(b.pinned) - Number(a.pinned) || b.item.updatedAt.localeCompare(a.item.updatedAt) || b.item.id - a.item.id

const pullSections = [
  ['needs-review', 'Needs your review'], ['returned', 'Returned to you'], ['approved', 'Approved'],
  ['waiting', 'Waiting for review'], ['drafts', 'Drafts'], ['other-pulls', 'Other pull requests'],
] as const

/** The index in `pullSections` of the first section a pull request fits. Closed and merged ones go last. */
function pullSection({ item, mine, reviewRequested }: ItemInfo) {
  if (reviewRequested) return 0
  if (!mine || !isOpen(item)) return 5
  if (item.reviewDecision === 'CHANGES_REQUESTED') return 1
  if (item.reviewDecision === 'APPROVED') return 2
  return item.state === 'draft' ? 4 : 3
}

/**
 * Groups for the list, top to bottom; an item joins the first group it fits.
 * Needs you: a snooze that ended, an unread notification event, or unread work assigned to you or opened by you.
 * New activity: other unread items. Yours: the rest of your work. Everything else last.
 * Within a group, pinned items come first, then the most recently updated.
 * The Pull requests view groups by what each pull request waits for instead.
 */
export function groupItems(items: ItemInfo[], view: InboxView): ItemGroup[] {
  if (view === 'snoozed') {
    return [{ id: 'snoozed', title: 'Snoozed', hint: 'ending soonest first', items: [...items].sort((a, b) =>
      (a.triage?.snoozedUntil ?? '').localeCompare(b.triage?.snoozedUntil ?? '') || byPinThenRecent(a, b)) }]
  }
  if (view === 'archived') return [{ id: 'archived', title: 'Archived', items: [...items].sort(byPinThenRecent) }]
  if (view === 'pulls') {
    const sections: ItemGroup[] = pullSections.map(([id, title]) => ({ id, title, items: [] }))
    for (const info of items) sections[pullSection(info)].items.push(info)
    for (const section of sections) section.items.sort(byPinThenRecent)
    return sections.filter(section => section.items.length)
  }
  const groups: ItemGroup[] = [
    { id: 'needs-you', title: 'Needs you', hint: 'pinned first', items: [] },
    { id: 'new', title: 'New activity', items: [] },
    { id: 'yours', title: 'Yours', items: [] },
    { id: 'other', title: 'Everything else', items: [] },
  ]
  for (const info of items) {
    const yours = info.assigned || info.mine
    const index = info.snoozeEnded || info.event || (info.unread && yours) ? 0 : info.unread ? 1 : yours ? 2 : 3
    groups[index].items.push(info)
  }
  for (const group of groups) group.items.sort(byPinThenRecent)
  return groups.filter(group => group.items.length)
}

export type Reason = { kind: 'snooze-ended' | 'snoozed' | 'mention' | 'review-requested' | 'comment' | 'assigned' | 'yours' | 'author'; label: string }

const eventReasons: Record<NotifiedEvent, Reason> = {
  mention: { kind: 'mention', label: 'Mentioned' },
  assign: { kind: 'assigned', label: 'Assigned' },
  review_requested: { kind: 'review-requested', label: 'Review requested' },
  comment: { kind: 'comment', label: 'New comment' },
}

/** Why the item is in the inbox; every row shows exactly one reason. */
export function reasonFor(info: ItemInfo, snoozeLabel: (until: string) => string): Reason {
  if (info.snoozed && info.triage?.snoozedUntil) return { kind: 'snoozed', label: `Snoozed · ${snoozeLabel(info.triage.snoozedUntil)}` }
  if (info.snoozeEnded) return { kind: 'snooze-ended', label: 'Snooze ended' }
  if (info.event) return eventReasons[info.event]
  if (info.assigned) return { kind: 'assigned', label: 'Assigned' }
  if (info.mine) return { kind: 'yours', label: info.item.kind === 'pull_request' ? 'Your PR' : 'Your issue' }
  return { kind: 'author', label: info.item.author ? `by ${info.item.author}` : 'No author' }
}

/** Snooze presets: in an hour, this evening, tomorrow morning, next Monday morning. */
export function snoozePresets(now = new Date()) {
  const at = (days: number, hour: number) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour)
    return date.toISOString()
  }
  const daysToMonday = ((8 - now.getDay()) % 7) || 7
  return [
    { id: 'hour', label: 'In 1 hour', until: new Date(now.getTime() + 3_600_000).toISOString() },
    ...now.getHours() < 17 ? [{ id: 'evening', label: 'This evening', until: at(0, 18) }] : [],
    { id: 'tomorrow', label: 'Tomorrow', until: at(1, 9) },
    { id: 'week', label: 'Next week', until: at(daysToMonday, 9) },
  ]
}
