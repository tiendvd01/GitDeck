import type { CSSProperties } from 'react'
import { AtSign, MessageSquare, CircleCheck, CircleDot, CircleX, Clock, Eye, FileDiff, ThumbsUp, type LucideIcon, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, Moon, PenLine, UserCheck, AlarmClock } from 'lucide-react'
import type { WorkItem } from '@/api'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { Reason } from './triage'

type WorkState = WorkItem['state']

export const stateLabels: Record<WorkState, string> = { open: 'Open', draft: 'Draft', closed: 'Closed', merged: 'Merged' }

/** Green open, grey draft, purple merged or completed, red closed pull request. */
function stateTone(item: Pick<WorkItem, 'kind' | 'state'>): { text: string; badge: BadgeVariant } {
  if (item.state === 'open') return { text: 'text-success', badge: 'success' }
  if (item.state === 'draft') return { text: 'text-draft', badge: 'draft' }
  if (item.state === 'merged' || item.kind === 'issue') return { text: 'text-violet', badge: 'violet' }
  return { text: 'text-destructive', badge: 'danger' }
}

function kindIcon(item: Pick<WorkItem, 'kind' | 'state'>) {
  if (item.kind === 'issue') return item.state === 'closed' ? CircleCheck : CircleDot
  return { open: GitPullRequest, draft: GitPullRequestDraft, merged: GitMerge, closed: GitPullRequestClosed }[item.state]
}

export function WorkKindIcon({ item, size = 16, className }: { item: Pick<WorkItem, 'kind' | 'state'>; size?: number; className?: string }) {
  const Icon = kindIcon(item)
  const label = `${item.kind === 'issue' ? 'Issue' : 'Pull request'}, ${stateLabels[item.state].toLowerCase()}`
  return <Icon size={size} strokeWidth={1.8} className={cn('shrink-0', stateTone(item).text, className)} role="img" aria-label={label} />
}

/**
 * A chip on the selected row gives up its color, which would fight the color of the row. Its fill goes toward the background, away
 * from the text, so the text reads at least as well as on the row itself, in every theme.
 */
export const onSelectedRow = 'group-aria-[current=true]:bg-background/45 group-aria-[current=true]:text-foreground'

export function WorkStatus({ item }: { item: Pick<WorkItem, 'kind' | 'state'> }) {
  const Icon = kindIcon(item)
  return <Badge variant={stateTone(item).badge} className={onSelectedRow}><Icon strokeWidth={2} aria-hidden="true" />{stateLabels[item.state]}</Badge>
}

type Signal = { icon: LucideIcon; variant: BadgeVariant; label: string }
const checkSignals: Record<NonNullable<WorkItem['checks']>, Signal> = {
  success: { icon: CircleCheck, variant: 'success', label: 'Checks passed' },
  failure: { icon: CircleX, variant: 'danger', label: 'Checks failed' },
  pending: { icon: Clock, variant: 'warning', label: 'Checks running' },
}
const reviewSignals: Record<NonNullable<WorkItem['reviewDecision']>, Signal> = {
  APPROVED: { icon: ThumbsUp, variant: 'success', label: 'Approved' },
  CHANGES_REQUESTED: { icon: FileDiff, variant: 'danger', label: 'Changes requested' },
  REVIEW_REQUIRED: { icon: Eye, variant: 'warning', label: 'Review required' },
}

/** On a list row a chip is only its icon until the row has room for the label, which takes more beside the project's status and deadline. */
type Room = 'row' | 'shared-row'
const labelFrom: Record<Room, { chip: string; label: string }> = {
  row: { chip: 'px-1 @min-[36rem]/work-list:px-1.5', label: 'sr-only @min-[36rem]/work-list:not-sr-only' },
  'shared-row': { chip: 'px-1 @min-[52rem]/work-list:px-1.5', label: 'sr-only @min-[52rem]/work-list:not-sr-only' },
}

function SignalChip({ icon: Icon, variant, label, room }: Signal & { room?: Room }) {
  return <Badge variant={variant} title={label} className={room && cn(labelFrom[room].chip, onSelectedRow)}>
    <Icon strokeWidth={2} aria-hidden="true" />
    <span className={room && labelFrom[room].label}>{label}</span>
  </Badge>
}

export function PullCheckSignal({ state, room }: { state: NonNullable<WorkItem['checks']>; room?: Room }) {
  return <SignalChip {...checkSignals[state]} room={room} />
}

/** CI result and review decision of an open pull request on its list row. A value that is not known draws nothing. */
export function PullSignals({ item, room }: { item: Pick<WorkItem, 'kind' | 'state' | 'checks' | 'reviewDecision'>; room: Room }) {
  if (item.kind !== 'pull_request' || (item.state !== 'open' && item.state !== 'draft')) return null
  return <>
    {item.checks && <PullCheckSignal state={item.checks} room={room} />}
    {item.reviewDecision && <SignalChip {...reviewSignals[item.reviewDecision]} room={room} />}
  </>
}

const reasonIcons = { 'snooze-ended': AlarmClock, snoozed: Moon, mention: AtSign, 'review-requested': Eye, comment: MessageSquare,
  assigned: UserCheck, yours: PenLine, 'changes-requested': FileDiff, approved: ThumbsUp, merged: GitMerge, closed: CircleX, reopened: CircleDot }

/** Why an item is in the inbox. Snooze ended, notification events and your own work use the accent. */
export function ReasonChip({ reason }: { reason: Reason }) {
  // The author chip has no icon: the row shows the author's avatar next to it.
  const Icon = reason.kind !== 'author' && reasonIcons[reason.kind]
  const variant: BadgeVariant = reason.kind === 'snooze-ended' ? 'warning' : reason.kind === 'snoozed' || reason.kind === 'author' ? 'chip' : 'accent'
  return <Badge variant={variant} className={cn('min-w-0', onSelectedRow)}>{Icon && <Icon strokeWidth={2} aria-hidden="true" />}<span className="truncate">{reason.label}</span></Badge>
}

/** The first letters of the first two words, or the first `letters` of a name with one word. */
export function initials(name: string, letters = 1) {
  const parts = name.split(/[\s./_-]+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? name).slice(0, letters)).toUpperCase()
}

/** GitHub profile picture of a login; letters while it loads or when there is none (bots, no login). */
export function UserAvatar({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  const login = /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(name) ? name : null
  return <Avatar title={name} aria-label={name} role="img" className={className} style={{ width: size, height: size } as CSSProperties}>
    {login && <AvatarImage src={`https://avatars.githubusercontent.com/${login}?s=${Math.ceil(size * 2)}`} alt="" />}
    <AvatarFallback className={onSelectedRow} style={{ fontSize: Math.max(8, Math.round(size * 0.4)) }}>{initials(name)}</AvatarFallback>
  </Avatar>
}
