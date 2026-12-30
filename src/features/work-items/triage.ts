import { Bell, CircleDot, Eye, GitPullRequest, Inbox, Moon, PenLine, UserCheck, Archive, type LucideIcon } from 'lucide-react'
import type { ItemTriage, NotifiedEvent, NotifiedThread, Repository, WorkItem } from '@/api'
import type { Plan, PlanSection } from './project-plan'

/** Inbox views in the sidebar, each with its title while it lists nothing. Snoozed and Archived list what the others hide. */
export const inboxViews = {
  all: { title: 'All', icon: Inbox, description: 'Open issues and pull requests', empty: 'Inbox zero' },
  assigned: { title: 'Assigned to me', icon: UserCheck, description: 'Assigned to your GitHub account', empty: 'Nothing assigned to you' },
  created: { title: 'Created by me', icon: PenLine, description: 'Opened by your GitHub account', empty: 'Nothing opened by you' },
  reviews: { title: 'Review requests', icon: Eye, description: 'Open pull requests that wait for your review', empty: 'No review requests' },
  pulls: { title: 'Pull requests', icon: GitPullRequest, description: 'Open pull requests', empty: 'No open pull requests' },
  issues: { title: 'Issues', icon: CircleDot, description: 'Open issues', empty: 'No open issues' },
  notifications: { title: 'Notifications', icon: Bell, description: 'GitHub activity involving your account', empty: 'No notifications' },
  snoozed: { title: 'Snoozed', icon: Moon, description: 'Hidden until their snooze ends', empty: 'Nothing snoozed' },
  archived: { title: 'Archived', icon: Archive, description: 'Back in the inbox when they change', empty: 'Nothing archived' },
} satisfies Record<string, { title: string; icon: LucideIcon; description: string; empty: string }>

export type InboxView = keyof typeof inboxViews

export type StatusScope = 'open' | 'closed' | 'all' | 'draft' | 'merged' | 'unmerged'
export type WorkSort = 'updated-desc' | 'updated-asc' | 'created-desc' | 'created-asc'
export type WorkFilters = {
  status: StatusScope
  label: string
  additionalLabels: string[]
  excludeLabel: string
  assignee: string
  author: string
  kind: '' | WorkItem['kind']
  issueType: string
  milestone: string
  missingLabel: boolean
  missingAssignee: boolean
  missingMilestone: boolean
  locked: '' | 'locked' | 'unlocked'
  reason: '' | 'completed' | 'not_planned' | 'duplicate'
  reviewer: string
  review: '' | NonNullable<WorkItem['reviewDecision']>
  checks: '' | NonNullable<WorkItem['checks']>
  base: string
  head: string
  dateBy: 'created' | 'updated' | 'closed' | 'merged'
  from: string
  to: string
  sort: WorkSort
}
export const defaultFilters: WorkFilters = {
  status: 'open', kind: '', issueType: '', label: '', additionalLabels: [], excludeLabel: '', assignee: '', author: '', milestone: '',
  missingLabel: false, missingAssignee: false, missingMilestone: false, locked: '', reason: '',
  reviewer: '', review: '', checks: '', base: '', head: '', dateBy: 'updated', from: '', to: '', sort: 'updated-desc',
}

export function isActiveFilter(filters: WorkFilters, key: keyof WorkFilters) {
  if (key === 'dateBy') return false // The date field only matters when a bound is set.
  if (key === 'additionalLabels') return filters.additionalLabels.length > 0
  return filters[key] !== defaultFilters[key]
}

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
  /** Verified activities for this item, newest first. */
  notifications: readonly NotifiedThread[]
  /** An open pull request that asks for your review. */
  reviewRequested: boolean
  /** What the chosen project says about it, when it is one of the project's open items. */
  plan?: Plan
}

export function describe(item: WorkItem, repo: Repository | undefined, triage: ItemTriage | undefined, login: string | null, now: string, notifications: readonly NotifiedThread[] = [], plan?: Plan): ItemInfo {
  const me = login?.toLowerCase()
  const latest = notifications[0]
  const seenAt = triage?.seenAt
  const event = me ? notifications.find(({ actor, updatedAt }) =>
    actor && actor.toLowerCase() !== me && (!seenAt || updatedAt > seenAt))?.event : undefined
  return {
    item,
    repo,
    triage,
    pinned: !!triage?.pinnedAt,
    unread: !!event || !seenAt || item.updatedAt > seenAt,
    archived: !!triage?.archivedAt && item.updatedAt <= triage.archivedAt && (!latest || latest.updatedAt <= triage.archivedAt),
    snoozed: !!triage?.snoozedUntil && triage.snoozedUntil > now,
    snoozeEnded: !!triage?.snoozedUntil && triage.snoozedUntil <= now,
    assigned: !!me && item.assignees.some(name => name.toLowerCase() === me),
    mine: !!me && item.author?.toLowerCase() === me,
    event,
    notifications,
    reviewRequested: !!me && isOpen(item) && item.requestedReviewers.some(name => name.toLowerCase() === me),
    plan,
  }
}

export const isOpen = (item: WorkItem) => item.state === 'open' || item.state === 'draft'

/** Whether an item belongs to a sidebar view, before the toolbar filters apply. */
export function inView(info: ItemInfo, view: InboxView) {
  if (view === 'snoozed') return info.snoozed
  if (view === 'archived') return info.archived && !info.snoozed
  if (info.snoozed || info.archived) return false
  if (view === 'notifications') return info.notifications.length > 0
  if (view === 'assigned') return info.assigned
  if (view === 'created') return info.mine
  if (view === 'reviews') return info.reviewRequested
  if (view === 'pulls') return info.item.kind === 'pull_request'
  if (view === 'issues') return info.item.kind === 'issue'
  return true
}

/** Notifications, Snoozed and Archived include closed and merged items. */
export const usesStatus = (view: InboxView) => view !== 'snoozed' && view !== 'archived' && view !== 'notifications'

export const usesAssignee = (view: InboxView) => view !== 'assigned' && view !== 'created' && view !== 'reviews'

/** Review requests lists open pull requests only, so a status there can only narrow it to drafts. */
export const isOpenOnly = (view: InboxView) => view === 'reviews'

/** The filters as the view applies them: without the ones it does not offer. */
export function filtersForView(filters: WorkFilters, view: InboxView): WorkFilters {
  const status = !usesStatus(view) ? defaultFilters.status : isOpenOnly(view) && filters.status !== 'draft' ? 'open' : filters.status
  return { ...filters, status, ...(!usesAssignee(view) && { assignee: '', missingAssignee: false }) }
}

function matchesStatus(item: WorkItem, status: StatusScope) {
  switch (status) {
    case 'all': return true
    case 'open': return isOpen(item)
    case 'closed': return !isOpen(item)
    case 'unmerged': return item.kind === 'pull_request' && item.state === 'closed'
    default: return item.kind === 'pull_request' && item.state === status
  }
}

const includesName = (names: string[], name: string) => names.some(value => value.toLowerCase() === name.toLowerCase())

/** The sidebar repository, the toolbar's text filter and the filter menu. */
export function matchesFilters(info: ItemInfo, query: string, filters: WorkFilters, repositoryIds: ReadonlySet<number>, withStatus: boolean) {
  const { item } = info
  const metadata = item.filterMetadata
  if (repositoryIds.size && !repositoryIds.has(item.repositoryId)) return false
  if (withStatus && !matchesStatus(item, filters.status)) return false
  if (filters.kind && item.kind !== filters.kind) return false
  if (filters.issueType && (item.kind !== 'issue' || metadata?.issueType?.toLowerCase() !== filters.issueType.toLowerCase())) return false
  if (filters.label && !includesName(item.labels, filters.label)) return false
  if (!filters.additionalLabels.every(label => includesName(item.labels, label))) return false
  if (filters.excludeLabel && includesName(item.labels, filters.excludeLabel)) return false
  if (filters.missingLabel && item.labels.length) return false
  if (filters.assignee && !includesName(item.assignees, filters.assignee)) return false
  if (filters.missingAssignee && item.assignees.length) return false
  if (filters.author && item.author?.toLowerCase() !== filters.author.toLowerCase()) return false
  if (filters.milestone && metadata?.milestone !== filters.milestone) return false
  if (filters.missingMilestone && (!metadata || metadata.milestone !== null)) return false
  if (filters.locked && metadata?.locked !== (filters.locked === 'locked')) return false
  if (filters.reason && (item.kind !== 'issue' || item.state !== 'closed' || metadata?.stateReason !== filters.reason)) return false
  if (filters.reviewer && !includesName(item.requestedReviewers, filters.reviewer)) return false
  if (filters.review && item.reviewDecision !== filters.review) return false
  if (filters.checks && item.checks !== filters.checks) return false
  if (filters.base && item.baseRef !== filters.base) return false
  if (filters.head && metadata?.headRef !== filters.head) return false
  if (filters.from || filters.to) {
    const date = (filters.dateBy === 'updated' ? item.updatedAt : metadata?.[`${filters.dateBy}At`])?.slice(0, 10)
    if (!date || (filters.from && date < filters.from) || (filters.to && date > filters.to)) return false
  }
  const terms = query.trim().replace(/^#(?=\d)/, '').toLowerCase()
  if (!terms) return true
  return `${item.title} ${item.number} ${info.repo?.slug ?? ''} ${item.author ?? ''} ${item.labels.join(' ')}`.toLowerCase().includes(terms)
}

export type ItemGroup = PlanSection & { items: ItemInfo[] }
/** The opened item and the group its row was in. */
export type HeldRow = { id: number; group: string }

const byPinThenRecent = (a: ItemInfo, b: ItemInfo) =>
  Number(b.pinned) - Number(a.pinned) || b.item.updatedAt.localeCompare(a.item.updatedAt) || b.item.id - a.item.id

function workOrder(sort: WorkSort) {
  if (sort === defaultFilters.sort) return byPinThenRecent
  const date = (item: WorkItem) => sort.startsWith('created') ? item.filterMetadata?.createdAt : item.updatedAt
  const sign = sort.endsWith('asc') ? 1 : -1
  return (a: ItemInfo, b: ItemInfo) => {
    const left = date(a.item)
    const right = date(b.item)
    // Items waiting for metadata sort after the dated items in either direction.
    const order = left && right ? sign * left.localeCompare(right) : Number(!!right) - Number(!!left)
    return Number(b.pinned) - Number(a.pinned) || order || byPinThenRecent(a, b)
  }
}

/** The soonest deadline first, then the most urgent, then the most recently updated. */
const byPlan = (a: ItemInfo, b: ItemInfo) => Number(b.pinned) - Number(a.pinned)
  || (a.plan?.deadline ?? '9').localeCompare(b.plan?.deadline ?? '9') || (a.plan?.rank ?? 99) - (b.plan?.rank ?? 99) || byPinThenRecent(a, b)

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
 * Needs you: a snooze that ended, an unread notification event, a pull request that waits for your review, or unread work
 * assigned to you or opened by you.
 * New activity: other unread items. Yours: the rest of your work. Everything else last.
 * Within a group, pinned items come first, then the most recently updated.
 * The Pull requests view groups by what each pull request waits for instead, and Assigned to me by when each item is due, in
 * `sections`, once the chosen project has one of its items.
 * `held` stays in its group once it is read, so opening a row does not move it; what belongs in Needs you is always there.
 */
export function groupItems(items: ItemInfo[], view: InboxView, sort: WorkSort = defaultFilters.sort, held?: HeldRow | null, sections?: PlanSection[]): ItemGroup[] {
  const order = workOrder(sort)
  if (view === 'snoozed') {
    return [{ id: 'snoozed', title: 'Snoozed', hint: sort === defaultFilters.sort ? 'ending soonest first' : undefined, items: [...items].sort((a, b) =>
      (sort === defaultFilters.sort ? (a.triage?.snoozedUntil ?? '').localeCompare(b.triage?.snoozedUntil ?? '') : 0) || order(a, b)) }]
  }
  if (view === 'archived') return [{ id: 'archived', title: 'Archived', items: [...items].sort(order) }]
  if (view === 'notifications') {
    const recent = [...items].sort((a, b) =>
      sort === defaultFilters.sort
        ? b.notifications[0].updatedAt.localeCompare(a.notifications[0].updatedAt) || order(a, b)
        : order(a, b))
    return [{ id: 'notifications', title: 'GitHub activity', items: recent }]
  }
  if (view === 'pulls') {
    const sections: ItemGroup[] = pullSections.map(([id, title]) => ({ id, title, items: [] }))
    for (const info of items) sections[pullSection(info)].items.push(info)
    for (const section of sections) section.items.sort(order)
    return sections.filter(section => section.items.length)
  }
  if (view === 'assigned' && sections && items.some(info => info.plan)) {
    return sections.map(section => ({
      ...section, items: items.filter(info => (info.plan?.section ?? 'unscheduled') === section.id).sort(sort === defaultFilters.sort ? byPlan : order),
    })).filter(section => section.items.length)
  }
  const groups: ItemGroup[] = [
    { id: 'needs-you', title: 'Needs you', hint: 'pinned first', items: [] },
    { id: 'new', title: 'New activity', items: [] },
    { id: 'yours', title: 'Yours', items: [] },
    { id: 'other', title: 'Everything else', items: [] },
  ]
  for (const info of items) {
    const yours = info.assigned || info.mine
    const index = info.snoozeEnded || info.event || info.reviewRequested || (info.unread && yours) ? 0 : info.unread ? 1 : yours ? 2 : 3
    const kept = index && held?.id === info.item.id && !info.unread ? groups.find(group => group.id === held.group) : undefined
    const group = kept ?? groups[index]
    group.items.push(info)
  }
  for (const group of groups) group.items.sort(order)
  return groups.filter(group => group.items.length)
}

/** The rows on screen, in list order: a collapsed group has none. */
export const shownItems = (groups: ItemGroup[], collapsed: ReadonlySet<string>) =>
  groups.filter(group => !collapsed.has(group.id)).flatMap(group => group.items)

export type Reason = { kind: 'snooze-ended' | 'snoozed' | 'mention' | 'review-requested' | 'comment' | 'assigned' | 'yours' | 'author'
  | 'changes-requested' | 'approved' | 'merged' | 'closed' | 'reopened'; label: string }

const eventReasons: Record<NotifiedEvent, Reason> = {
  mention: { kind: 'mention', label: 'Mentioned' },
  comment_mention: { kind: 'mention', label: 'Mentioned' },
  assign: { kind: 'assigned', label: 'Assigned' },
  unassign: { kind: 'assigned', label: 'Unassigned you' },
  review_requested: { kind: 'review-requested', label: 'Review requested' },
  review_request_removed: { kind: 'review-requested', label: 'Review request removed' },
  comment: { kind: 'comment', label: 'New comment' },
  review_commented: { kind: 'comment', label: 'Review comment' },
  changes_requested: { kind: 'changes-requested', label: 'Changes requested' },
  approved: { kind: 'approved', label: 'PR approved' },
  merged: { kind: 'merged', label: 'PR merged' },
  closed: { kind: 'closed', label: 'Closed' },
  reopened: { kind: 'reopened', label: 'Reopened' },
  ready_for_review: { kind: 'review-requested', label: 'Ready for review' },
  converted_to_draft: { kind: 'review-requested', label: 'Converted to draft' },
}

export function notificationReason(event: NotifiedEvent, item: Pick<WorkItem, 'kind'>): Reason {
  const reason = eventReasons[event]
  if (event === 'closed' || event === 'reopened') {
    return { ...reason, label: `${item.kind === 'pull_request' ? 'PR' : 'Issue'} ${reason.label.toLowerCase()}` }
  }
  return reason
}

/** Why the item is in the inbox; every row shows exactly one reason. */
export function reasonFor(info: ItemInfo, snoozeLabel: (until: string) => string): Reason {
  if (info.snoozed && info.triage?.snoozedUntil) return { kind: 'snoozed', label: `Snoozed · ${snoozeLabel(info.triage.snoozedUntil)}` }
  if (info.snoozeEnded) return { kind: 'snooze-ended', label: 'Snooze ended' }
  if (info.event) return notificationReason(info.event, info.item)
  if (info.reviewRequested) return { kind: 'review-requested', label: 'Review requested' }
  if (info.assigned) return { kind: 'assigned', label: 'Assigned' }
  if (info.mine) return { kind: 'yours', label: info.item.kind === 'pull_request' ? 'Your PR' : 'Your issue' }
  return { kind: 'author', label: info.item.author ? `by ${info.item.author}` : 'No author' }
}

/** Snooze presets: in an hour, this evening, tomorrow morning, next Monday morning. On a Sunday the last two are one. */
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
    ...daysToMonday > 1 ? [{ id: 'week', label: 'Next week', until: at(daysToMonday, 9) }] : [],
  ]
}
