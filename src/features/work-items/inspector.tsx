import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import {
  Archive, ArchiveRestore, CalendarDays, Check, ChevronDown, ChevronRight, CircleCheck, CircleDot, CircleSlash2, CircleX, Clock, Copy, Ellipsis, ExternalLink, FileDiff,
  Flag, GitCommitHorizontal, GitMerge, GitPullRequest, Layers, Link, Mail, MailOpen, Maximize2, MessageSquare, Minimize2, Moon,
  PanelRightClose, Pin, PinOff, Repeat, Tag, TriangleAlert, UserPlus, X, type LucideIcon,
} from 'lucide-react'
import { AnimatePresence, useIsPresent } from 'motion/react'
import { api, desktop, type Check as CheckRun, type IssueStatusUpdate, type ItemDetails, type ItemEvent, type Label, type MergeMethod, type NotifiedEvent, type NotifiedThread, type Person, type PlanningStatus, type ProjectCard, type ProjectFieldValue, type ReviewComment, type ReviewThread, type WorkItem } from '@/api'
import { FormDialog } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { Notice } from '@/components/shared/notice'
import { SearchInput } from '@/components/shared/search-input'
import { Badge } from '@/components/ui/badge'
import { Button, IconButton } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Command } from '@/features/workspace/command-palette'
import { clockTime, errorText, plural, relativeTime, untilTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { AiActionsMenu } from './ai-actions-menu'
import { ProjectField, type ItemInProject } from './project-fields'
import { isOpen, snoozePresets, type ItemInfo } from './triage'
import { LARGE_PATCH_ROWS, PatchView, usePullPatches } from './pull-diff'
import { Markdown } from './markdown'
import { PullCheckSignal, UserAvatar, WorkKindIcon, WorkStatus } from './work-item-meta'

export type TriageAction =
  | { type: 'pin'; value: boolean }
  | { type: 'archive'; value: boolean }
  | { type: 'snooze'; until: string | null }
  | { type: 'seen'; value: boolean }

function localInputValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Snooze presets, a custom time, and ending a running snooze. Open it with s. */
export function SnoozeMenu({ canEnd, open, onOpenChange, onSnooze, compact, trigger }: {
  /** Offers End snooze, for items that are snoozed or whose snooze just ended. */
  canEnd: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onSnooze: (until: string | null) => void
  compact?: boolean
  /** Replaces the Snooze button. */
  trigger?: ReactNode
}) {
  const [custom, setCustom] = useState('')
  const presets = snoozePresets()
  return <Popover open={open} onOpenChange={next => { setCustom(''); onOpenChange(next) }}>
    <PopoverTrigger asChild>
      {trigger ?? <Button title={`Snooze (s)`}><Moon size={13} />Snooze {!compact && <kbd className="kbd">s</kbd>}</Button>}
    </PopoverTrigger>
    <PopoverContent align="end" className="w-60 p-1" aria-label="Snooze until">
      <div className="section-label px-2 pt-1.5 pb-1">Snooze until</div>
      {presets.map(preset => <MenuItem key={preset.id} onClick={() => onSnooze(preset.until)}>
        <span className="flex-1">{preset.label}</span>
        <span className="text-[11px] text-muted-foreground">{preset.id === 'tomorrow' ? clockTime(preset.until) : untilTime(preset.until)}</span>
      </MenuItem>)}
      <form className="mt-1 flex items-center gap-1.5 border-t border-border-subtle px-1 pt-1.5 pb-1" onSubmit={event => {
        event.preventDefault()
        const time = new Date(custom)
        if (custom && time.getTime() > Date.now()) { onSnooze(time.toISOString()); onOpenChange(false) }
      }}>
        <input type="datetime-local" aria-label="Custom snooze time" value={custom} min={localInputValue(new Date())} onChange={event => setCustom(event.target.value)}
          className="h-[26px] min-w-0 flex-1 rounded-md border border-input bg-control px-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring" />
        <Button type="submit" size="sm" disabled={!custom || new Date(custom).getTime() <= Date.now()}>Set</Button>
      </form>
      {canEnd && <MenuItem className="mt-0.5 border-t border-border-subtle" onClick={() => onSnooze(null)}><X />End snooze</MenuItem>}
    </PopoverContent>
  </Popover>
}

/** What the preview knows before GitHub answers: a synced work item or a project card. */
export type PreviewSubject = {
  url: string
  kind: 'issue' | 'pull_request'
  number: number
  title: string
  repo: string
  state: WorkItem['state']
  author?: string | null
  updatedAt?: string
  body?: string
}

type DetailUpdate = Pick<ItemDetails, 'state'> | IssueStatusUpdate
type DetailTransition = { from: ItemDetails; to: DetailUpdate }

/** Live fields supplement the synced row. A write refreshes the whole item. While the item is read again, the last answer stays. */
function useItemDetails(url: string, synced?: WorkItem) {
  const syncedUpdatedAt = synced?.updatedAt
  // A sync can change the row without advancing updatedAt, especially for CI and reviews.
  const version = useMemo(() => synced ? JSON.stringify([
    synced.updatedAt, synced.state, synced.title, synced.author, synced.body, synced.labels, synced.assignees,
    synced.baseRef, synced.headSha, synced.checks, synced.reviewDecision, synced.requestedReviewers,
  ]) : '', [synced])
  const code = synced && `${synced.baseRef} ${synced.headSha}`
  const [snapshot, setSnapshot] = useState<{ code?: string; details: ItemDetails } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [request, setRequest] = useState<{ refreshVersion?: string; transition?: DetailTransition }>({})
  const details = snapshot?.details ?? null
  /** The row knows of a newer head or base than the details: a merge or review would act on code not shown here. */
  const moved = !!snapshot && !!synced && snapshot.code !== code && Date.parse(synced.updatedAt) > Date.parse(snapshot.details.updatedAt)
  const updatedAt = request.refreshVersion === version ? undefined : syncedUpdatedAt
  useEffect(() => {
    let stale = false
    setLoading(true)
    setError(null)
    const read = updatedAt ? api.itemDetails(url, updatedAt) : api.itemDetails(url)
    read
      .then(result => {
        if (stale) return
        // The first read after a successful write can still show the previous state.
        const transition = request.refreshVersion === version ? request.transition : undefined
        setSnapshot(current => {
          // GitHub leaves out a summary the row already has. An unchanged item keeps the one read before, with its label colors.
          const summary = result.summary ?? (current?.details.updatedAt === result.updatedAt ? current.details.summary : null)
          return { code, details: withTransition({ ...result, summary }, transition) }
        })
      }, failure => { if (!stale) setError(errorText(failure)) })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [url, updatedAt, version, request])
  const reload = useCallback((from?: ItemDetails, to?: DetailUpdate) => {
    const transition = from && to ? { from, to } : undefined
    if (transition) setSnapshot(current => current && { ...current, details: withTransition(current.details, transition) })
    setRequest(current => ({
      refreshVersion: from ? version : current.refreshVersion,
      transition,
    }))
  }, [version])
  const newerSummaryAt = updatedAt && details?.summary && Date.parse(details.updatedAt) > Date.parse(updatedAt) ? details.updatedAt : null
  return { details, moved, error, loading, reload, newerSummaryAt }
}

function withTransition(details: ItemDetails, transition?: DetailTransition): ItemDetails {
  if (!transition || details.state !== transition.from.state) return details
  const { from, to } = transition
  if ('status' in to) {
    const planning = details.issuePlanning
    if (!planning || planning.status?.id !== from.issuePlanning?.status?.id || Date.parse(details.updatedAt) > Date.parse(to.updatedAt)) return details
    return { ...details, state: to.state, updatedAt: to.updatedAt, issuePlanning: { ...planning, status: to.status } }
  }
  return { ...details, state: to.state, pull: details.pull && { ...details.pull, isDraft: to.state === 'draft' } }
}

/** A searchable checklist in a popover: labels, reviewers, assignees. It stays open so several can be toggled. */
function Picker<T extends { id: string }>({ label, icon: Icon, load, name, render, isOn, lockOn, onToggle, disabled, emptyMessage = 'Nothing found' }: {
  label: string
  icon: LucideIcon
  load: (search: string) => Promise<T[]>
  name: (option: T) => string
  render: (option: T) => ReactNode
  isOn: (option: T) => boolean
  /** Options that are on cannot be turned off (requested reviewers). */
  lockOn?: boolean
  onToggle: (option: T, on: boolean) => void
  disabled?: boolean
  emptyMessage?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [options, setOptions] = useState<T[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let stale = false
    const timer = window.setTimeout(() => {
      load(search).then(found => { if (!stale) { setOptions(found); setError(null) } }, failure => { if (!stale) setError(errorText(failure)) })
    }, search ? 250 : 0)
    return () => { stale = true; window.clearTimeout(timer) }
  }, [open, search, load])
  return <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setSearch('') }}>
    <PopoverTrigger asChild><IconButton size="icon-sm" label={label} disabled={disabled}><Icon size={14} /></IconButton></PopoverTrigger>
    <PopoverContent align="start" aria-label={label} className="flex w-64 flex-col gap-1.5 p-1.5">
      <SearchInput autoFocus containerClassName="h-7" aria-label={`Search ${label.toLowerCase()}`} placeholder="Search" value={search} onChange={event => setSearch(event.target.value)} />
      <div className="max-h-64 overflow-y-auto">
        {error ? <p className="px-2 py-2 text-xs text-destructive">{error}</p>
          : !options ? <p className="px-2 py-3 text-center text-xs text-muted-foreground">Loading…</p>
            : !options.length ? <p className="px-2 py-3 text-center text-xs text-muted-foreground">{emptyMessage}</p>
              : options.map(option => {
                const on = isOn(option)
                return <button key={option.id} type="button" role="menuitemcheckbox" aria-checked={on} aria-label={name(option)} disabled={on && lockOn}
                  onClick={() => onToggle(option, !on)}
                  className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60">
                  {render(option)}
                  {on && <Check size={13} aria-hidden="true" className="ml-auto shrink-0 text-primary" />}
                </button>
              })}
      </div>
    </PopoverContent>
  </Popover>
}

/** A label. A synced item knows only its name; GitHub sends the color with a summary newer than the synced one. */
function LabelChip({ name, color }: { name: string; color?: string }) {
  return <span className="inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-full border px-2 text-[11.5px]">
    {color && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: `#${color}` }} aria-hidden="true" />}
    <span className="truncate">{name}</span>
  </span>
}

const reviewTone: Record<string, { label: string; className: string }> = {
  APPROVED: { label: 'approved', className: 'bg-success' },
  CHANGES_REQUESTED: { label: 'requested changes', className: 'bg-destructive' },
  COMMENTED: { label: 'commented', className: 'bg-draft' },
  DISMISSED: { label: 'review dismissed', className: 'bg-draft' },
  PENDING: { label: 'review pending', className: 'bg-warning' },
}

function ReviewerAvatar({ login, state }: { login: string; state: string | null }) {
  const tone = state ? reviewTone[state] : null
  const label = `${login}: ${tone?.label ?? 'review requested'}`
  return <span className="relative" title={label} role="img" aria-label={label}>
    <UserAvatar name={login} size={24} />
    <span className={cn('absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-(--popover)', tone?.className ?? 'bg-warning')} aria-hidden="true" />
  </span>
}

// The ! beats MenuItem's own icon color.
const checkStatus: Record<CheckRun['state'], { icon: LucideIcon; className: string; label: string }> = {
  success: { icon: CircleCheck, className: 'text-success!', label: 'Passed' },
  skipped: { icon: CircleSlash2, className: 'text-muted-foreground!', label: 'Skipped' },
  failure: { icon: CircleX, className: 'text-destructive!', label: 'Failed' },
  pending: { icon: Clock, className: 'text-warning!', label: 'Pending' },
}
/** What needs a look comes first; checks in the same state keep GitHub's order. */
const checkOrder: CheckRun['state'][] = ['failure', 'pending', 'success', 'skipped']

/** "19 of 20 passing", as on GitHub; the popover lists every check. Skipped and neutral checks count as passing. */
export function checksSummary(checks: CheckRun[]) {
  const passing = checks.filter(check => check.state === 'success' || check.state === 'skipped').length
  const failing = checks.filter(check => check.state === 'failure').length
  const running = checks.filter(check => check.state === 'pending').length
  const state: CheckRun['state'] = failing ? 'failure' : running ? 'pending' : 'success'
  return { passing, failing, running, state, text: `${passing} of ${checks.length} passing` }
}

/** What a merge would not wait for: "2 checks failed and 1 is still running." Empty when nothing failed or runs. */
function unfinishedChecks(checks: CheckRun[]) {
  const { failing, running } = checksSummary(checks)
  const parts = [
    ...failing ? [`${plural(failing, 'check')} failed`] : [],
    ...running ? [`${failing ? running : plural(running, 'check')} ${running === 1 ? 'is' : 'are'} still running`] : [],
  ]
  return parts.length ? `${parts.join(' and ')}.` : ''
}

function ChecksMenu({ checks, onOpenLink }: { checks: CheckRun[]; onOpenLink: (url: string) => void }) {
  if (!checks.length) return null
  const summary = checksSummary(checks)
  const { icon: Icon, className } = checkStatus[summary.state]
  return <Popover>
    <PopoverTrigger asChild>
      <Button variant="ghost" size="sm" className="-mr-2.5 text-xs text-foreground"><Icon size={14} className={className} />{summary.text}</Button>
    </PopoverTrigger>
    <PopoverContent align="end" aria-label="Checks" className="w-72 p-1">
      <div className="max-h-72 overflow-y-auto">
        {checks.map((check, index) => {
          const tone = checkStatus[check.state]
          return <MenuItem key={`${check.name}-${index}`} aria-label={`${check.name} ${tone.label}`}
            title={check.url ? 'Open on GitHub' : undefined} onClick={() => check.url && onOpenLink(check.url)}>
            <tone.icon className={tone.className} /><span className="min-w-0 flex-1 truncate">{check.name}</span>
            <span className="text-[11px] text-muted-foreground">{tone.label}</span>
          </MenuItem>
        })}
      </div>
    </PopoverContent>
  </Popover>
}

function SummarySection({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId()
  return <section className="flex flex-col gap-2">
    <h2>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
        className="flex min-h-6 items-center gap-1.5 rounded-sm text-[13px] font-semibold text-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
        {title}
        <ChevronDown size={14} className={cn('text-muted-foreground transition-transform', !open && '-rotate-90')} aria-hidden="true" />
      </button>
    </h2>
    <div id={id} hidden={!open}>{open && children}</div>
  </section>
}

function ChecksList({ checks, onOpenLink }: { checks: CheckRun[]; onOpenLink: (url: string) => void }) {
  if (!checks.length) return <p className="text-xs text-muted-foreground">No checks reported.</p>
  const row = 'flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs'
  return <ul aria-label="Checks">
    {checks.map(({ name, state, url }, index) => {
      const { icon: Icon, className, label } = checkStatus[state]
      const content = <>
        <Icon size={15} className={cn('shrink-0', className)} aria-hidden="true" />
        <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
        <span className="shrink-0 text-muted-foreground">{label}</span>
      </>
      return <li key={`${name}-${index}`}>
        {url ? <button type="button" aria-label={`${name} ${label}`} title="Open check details" onClick={() => onOpenLink(url)}
          className={cn(row, 'outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}>
          {content}
        </button> : <div className={row}>{content}</div>}
      </li>
    })}
  </ul>
}

const eventIcons: Record<ItemEvent['kind'], LucideIcon> = {
  comment: MessageSquare, review: CircleCheck, commit: GitCommitHorizontal, closed: CircleX, reopened: CircleDot, merged: GitMerge,
  ready: GitPullRequest, draft: GitPullRequest, review_requested: UserPlus, labeled: Tag, assigned: UserPlus, referenced: ExternalLink,
}

function eventText(event: ItemEvent) {
  switch (event.kind) {
    case 'comment': return 'commented'
    case 'review': return reviewTone[event.detail ?? '']?.label ?? 'reviewed'
    case 'commit': return `committed ${event.detail ?? ''}`
    case 'closed': return 'closed this'
    case 'reopened': return 'reopened this'
    case 'merged': return 'merged this'
    case 'ready': return 'marked this ready for review'
    case 'draft': return 'converted this to a draft'
    case 'review_requested': return `requested a review from ${event.detail ?? 'someone'}`
    case 'labeled': return `added the ${event.detail ?? ''} label`
    case 'assigned': return `assigned ${event.detail ?? 'someone'}`
    case 'referenced': return `mentioned this in ${event.detail ?? 'another item'}`
  }
}

type LinkProps = { repo: string; onOpenLink: (url: string) => void; onCopyLink: (url: string) => void }
type DiscussionProps = LinkProps & { events: ItemEvent[]; threads: ReviewThread[] }

function CopyLinkButton({ actor, url, onCopyLink }: { actor: string | null; url: string; onCopyLink: (url: string) => void }) {
  return <IconButton size="icon-sm" className="-my-1 text-muted-foreground" label={`Copy link to ${actor ?? 'someone'}'s comment`} title="Copy link"
    onClick={() => onCopyLink(url)}><Link size={13} /></IconButton>
}

function discussionEntries(events: ItemEvent[], threads: ReviewThread[]) {
  if (!threads.length) return events
  const at = (entry: ItemEvent | ReviewThread) => 'at' in entry ? entry.at : entry.comments[0]?.at ?? ''
  return [...events, ...threads].sort((a, b) => at(a).localeCompare(at(b)))
}

function Timeline({ events, threads, ...links }: DiscussionProps) {
  const { repo, onOpenLink, onCopyLink } = links
  const entries = discussionEntries(events, threads)
  if (!entries.length) return <p className="text-xs text-muted-foreground">No activity yet.</p>
  return <ol aria-label="Timeline" className="flex flex-col gap-3">
    {entries.map(event => {
      if ('comments' in event) return <li key={event.id}><ReviewThreadCard thread={event} {...links} /></li>
      const Icon = eventIcons[event.kind]
      return <li key={event.id} data-entry={event.id} className="flex gap-2.5">
        {event.actor ? <UserAvatar name={event.actor} size={22} className="mt-px" /> : <span className="grid size-[22px] shrink-0 place-items-center"><Icon size={14} className="text-muted-foreground" /></span>}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2 text-xs text-subtle-foreground">
            <p className="min-w-0 flex-1"><b className="font-semibold text-foreground">{event.actor ?? 'Someone'}</b> {event.url && event.kind !== 'comment'
              ? <a href={event.url} className="hover:text-primary hover:underline" onClick={click => { click.preventDefault(); onOpenLink(event.url!) }}>{eventText(event)}</a>
              : eventText(event)} · <span title={new Date(event.at).toLocaleString()}>{relativeTime(event.at).toLowerCase()}</span></p>
            {event.url && (event.kind === 'comment' || event.kind === 'review') && <CopyLinkButton actor={event.actor} url={event.url} onCopyLink={onCopyLink} />}
          </div>
          {event.body && <div className="mt-1.5 rounded-lg border border-border-subtle px-3 py-2"><Markdown text={event.body} repo={repo} onOpenLink={onOpenLink} /></div>}
        </div>
      </li>
    })}
  </ol>
}

function CommentContent({ comment, repo, onOpenLink, onCopyLink }: LinkProps & { comment: ItemEvent | ReviewComment }) {
  const { actor, at, body, url } = comment
  const review = 'kind' in comment && comment.kind === 'review'
  const tone = review ? reviewTone[comment.detail ?? ''] : undefined
  const time = <time dateTime={at} title={new Date(at).toLocaleString()}>{relativeTime(at).toLowerCase()}</time>
  return <>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {actor && <UserAvatar name={actor} size={20} />}
      <span className="min-w-0 font-semibold wrap-anywhere">{actor ?? 'Someone'}</span>
      {url ? <a href={url} className="text-muted-foreground hover:text-primary hover:underline"
        onClick={event => { event.preventDefault(); onOpenLink(url) }}>{time}</a> : <span className="text-muted-foreground">{time}</span>}
      <span className="ml-auto flex items-center gap-1">
        {review && <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
          <span className={cn('size-1.5 rounded-full', tone?.className ?? 'bg-draft')} aria-hidden="true" />
          <span className="first-letter:uppercase">{tone?.label ?? 'Reviewed'}</span>
        </span>}
        {url && <CopyLinkButton actor={actor} url={url} onCopyLink={onCopyLink} />}
      </span>
    </div>
    {body && <div className="mt-2"><Markdown text={body} repo={repo} onOpenLink={onOpenLink} /></div>}
  </>
}

function ReviewThreadCard({ thread, ...links }: LinkProps & { thread: ReviewThread }) {
  const { path, line, startLine, diffHunk, comments } = thread
  const [showDiff, setShowDiff] = useState(false)
  const diffId = useId()
  const lineLabel = line === null ? null : startLine !== null && startLine !== line ? `Lines ${startLine}–${line}` : `Line ${line}`
  const location = <>
    <span className="min-w-0 truncate font-mono" title={path}>{path}</span>
    {lineLabel && <span className="shrink-0 text-muted-foreground">{lineLabel}</span>}
  </>
  return <div className="min-w-0 rounded-lg border border-border-subtle bg-card text-card-foreground">
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border-subtle px-3 py-1 text-xs">
      {diffHunk ? <button type="button" aria-label={lineLabel ? `${path} ${lineLabel}` : path} aria-expanded={showDiff} aria-controls={showDiff ? diffId : undefined}
        onClick={() => setShowDiff(open => !open)}
        className="flex min-h-6 min-w-0 items-center gap-1.5 rounded-sm text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight size={13} aria-hidden="true" className={cn('shrink-0 text-muted-foreground', showDiff && 'rotate-90')} />
        {location}
      </button> : <div className="flex min-w-0 items-center gap-1.5">{location}</div>}
      {thread.isOutdated && <Badge variant="warning">Outdated</Badge>}
      {thread.isResolved && <Badge variant="success">Resolved</Badge>}
    </div>
    {showDiff && diffHunk && <PatchView id={diffId} path={path} patch={diffHunk} />}
    <ol aria-label="Inline comments" className="divide-y divide-border-subtle">
      {/* Scrolled to, a comment leaves room for the row above it, where a new thread names its file. */}
      {comments.map(comment => <li key={comment.id} data-entry={comment.id} className="scroll-mt-9 px-3 py-2.5"><CommentContent comment={comment} {...links} /></li>)}
    </ol>
    {comments.length < thread.commentCount && comments[0] && <Button variant="link" size="inline" className="mx-3 mb-2 text-xs"
      onClick={() => links.onOpenLink(comments[0].url)}>View remaining replies on GitHub</Button>}
  </div>
}

function Comments({ events, threads, ...links }: DiscussionProps) {
  const entries = discussionEntries(events, threads)
  if (!entries.length) return <p className="text-xs text-muted-foreground">No comments yet.</p>
  return <ol aria-label="Comments and reviews" className="flex flex-col gap-2">
    {entries.slice().reverse().map(entry => 'comments' in entry
      ? <li key={entry.id}><ReviewThreadCard thread={entry} {...links} /></li>
      : <li key={entry.id} className="rounded-lg border border-border-subtle bg-card px-3 py-2.5 text-card-foreground">
        <CommentContent comment={entry} {...links} />
      </li>)}
  </ol>
}

const changeLetters: Record<string, { letter: string; className: string }> = {
  added: { letter: 'A', className: 'text-success' },
  deleted: { letter: 'D', className: 'text-destructive' },
  renamed: { letter: 'R', className: 'text-violet' },
  copied: { letter: 'C', className: 'text-violet' },
}

function Files({ details, onOpenLink }: { details: ItemDetails; onOpenLink: (url: string) => void }) {
  const pull = details.pull!
  const { files, outdated, error, retry } = usePullPatches(details)
  // Only the files the user folded or unfolded; the rest are open unless their patch is large.
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  return <div className="flex flex-col gap-1">
    {error ? <Notice notice={{ message: error, error: true, action: { label: 'Try again', run: retry } }} />
      : !files && <p className="text-xs text-muted-foreground">Reading changes…</p>}
    <ul aria-label="Changed files" className="flex flex-col">
      {pull.files.map((file, index) => {
        const change = changeLetters[file.changeType] ?? { letter: 'M', className: 'text-warning' }
        // A file past the first 100 is missing from the patches GitHub sends: no text diff for it.
        const patch = files && (outdated && !files.has(file.path) ? undefined : files.get(file.path) ?? null)
        const open = toggled[file.path] ?? (patch?.split('\n').length ?? 0) <= LARGE_PATCH_ROWS
        const id = `patch-${index}`
        return <li key={file.path}>
          <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} title={`${file.path} · ${file.changeType}`}
            onClick={() => setToggled(current => ({ ...current, [file.path]: !open }))}
            className="flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left font-mono text-[length:var(--code-font-size,11.5px)] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <ChevronRight size={13} aria-hidden="true" className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
            <span className={cn('w-3 shrink-0 text-center font-semibold', change.className)}>{change.letter}</span>
            <span className="min-w-0 flex-1 truncate">{file.path}</span>
            <span className="text-success tabular-nums">+{file.additions}</span><span className="text-destructive tabular-nums">-{file.deletions}</span>
          </button>
          {open && files && <PatchView id={id} path={file.path} patch={patch} />}
        </li>
      })}
    </ul>
    {pull.changedFiles > pull.files.length && <Button variant="link" size="inline" className="self-start text-xs" onClick={() => onOpenLink(`${details.url}/files`)}>
      Showing {pull.files.length} of {pull.changedFiles} files. Open the rest on GitHub
    </Button>}
  </div>
}

/** Field row of the summary: a label column, then the value and its picker, whose place is kept until GitHub answers. */
function Field({ icon: Icon, label, picker, children }: { icon: LucideIcon; label: string; picker: ReactNode; children: ReactNode }) {
  return <div className="flex min-h-8 items-center gap-3">
    <span className="flex w-28 shrink-0 items-center gap-2 text-xs text-subtle-foreground"><Icon size={15} aria-hidden="true" />{label}</span>
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}{picker || <span className="size-6" />}</div>
  </div>
}

/** The project's fields in the summary; its status is in the header. */
const projectRows = [['iteration', Repeat], ['deadline', CalendarDays], ['priority', Flag]] as const

type Tab = 'summary' | 'timeline' | 'code'

/** The activities that are a comment or a review. A mention is in the description, which the Summary shows. */
const commentEvents: NotifiedEvent[] = ['comment', 'comment_mention', 'review_commented', 'changes_requested', 'approved']

/** Comments being written, by item URL, and the items whose comment GitHub has not answered yet. They outlive the panel, not the app. */
const drafts = new Map<string, string>()
const posting = new Set<string>()
/** The comment box on screen. A failure is shown there, also when its panel opened after the comment was sent. */
let commentBox: { url: string; fail: (message: string) => void } | null = null
/** Focusing a field leaves the caret before its text; a draft goes on from its end. */
const caretToEnd = (field: HTMLTextAreaElement | null) => field?.setSelectionRange(field.value.length, field.value.length)

/** The timeline row of a notified comment. A review without text of its own is read at the first inline comment sent with it. */
function commentEntry(list: Element, eventId: string, details: ItemDetails | null) {
  const inline = details?.timeline.some(event => event.id === eventId && event.body) ? undefined
    : details?.pull?.reviewThreads.threads.flatMap(thread => thread.comments).find(comment => comment.reviewId === eventId)
  return list.querySelector(`[data-entry="${inline?.id ?? eventId}"]`)
}

const menuGroup = 'not-first:mt-1 not-first:border-t not-first:pt-1'
const mergeMethodNames: Record<MergeMethod, string> = { MERGE: 'Create a merge commit', SQUASH: 'Squash and merge', REBASE: 'Rebase and merge' }
const textareaStyles = 'min-h-20 w-full resize-y rounded-lg border border-input bg-control px-2.5 py-2 text-[13px] font-normal outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring'

function IssueStatusIcon({ status }: { status: PlanningStatus | null }) {
  const completed = status?.category.key === 'completed'
  const closed = status?.category.state === 'CLOSED'
  const Icon = completed ? CircleCheck : closed ? CircleSlash2 : CircleDot
  return <Icon size={14} className={cn('shrink-0', completed ? 'text-violet!' : !status || closed ? 'text-muted-foreground!' : 'text-success!')} aria-hidden="true" />
}

function IssueStatusControl({ planning, state, busy, onSelect }: {
  planning: ItemDetails['issuePlanning']
  state: ItemDetails['state']
  busy: boolean
  onSelect: (status: PlanningStatus) => void
}) {
  const status = planning?.status ?? null
  if (!planning?.canSetStatus || !planning.options.length) {
    return status ? <Badge><IssueStatusIcon status={status} />{status.name}</Badge> : <WorkStatus item={{ kind: 'issue', state }} />
  }
  const label = status?.name ?? 'No status'
  return <Popover>
    <PopoverTrigger asChild><Button size="sm" aria-label={`Issue status: ${label}`} disabled={busy}>
      <IssueStatusIcon status={status} />{label}<ChevronDown size={12} aria-hidden="true" />
    </Button></PopoverTrigger>
    <PopoverContent align="start" aria-label="Issue status" className="max-h-(--radix-popover-content-available-height) w-44 overflow-y-auto p-1">
      {planning.options.map(option => <MenuItem key={option.id} aria-current={option.id === status?.id} onClick={() => onSelect(option)}>
        <IssueStatusIcon status={option} /><span className="flex-1">{option.name}</span>
        {option.id === status?.id && <Check className="text-muted-foreground" aria-hidden="true" />}
      </MenuItem>)}
    </PopoverContent>
  </Popover>
}

/**
 * The preview of an issue or pull request, laid out as GitHub's: header, branch and files, tabs (Summary, Timeline, Code) and a
 * comment box. Details load live from GitHub; write actions (ready for review, reviewers, labels, assignees, comments, merge,
 * review, close, reopen and the fields of the chosen project) change the item on GitHub with the GitHub CLI account, then reload.
 * Inbox actions (pin, read, archive, snooze) need a synced item.
 */
export function Inspector({ subject, info, project, activity, login, repositoryId, compact = false, expanded, onToggleExpand, snoozeOpen, onSnoozeOpenChange, onTriage, onOpenLink, onClose, onNotice, onChanged, onProjectChange, onCommands }: {
  subject: PreviewSubject
  /** The synced work item, when the preview shows one: enables pin, read, archive and snooze. */
  info?: ItemInfo
  /** The item in the chosen project: its status there takes the place of GitHub's own issue status. */
  project?: ItemInProject
  /** The activity the item was opened for. Each new object opens the timeline at its comment. */
  activity?: NotifiedThread | null
  /** The GitHub CLI account that comments and merges, once it is known. */
  login?: string | null
  repositoryId?: number
  compact?: boolean
  expanded?: boolean
  onToggleExpand?: () => void
  snoozeOpen: boolean
  onSnoozeOpenChange: (open: boolean) => void
  onTriage: (action: TriageAction) => void
  onOpenLink: (url: string) => void
  onClose?: () => void
  onNotice: (message: string, error?: boolean) => void
  /** After a merge, review, close or reopen: the list row of the item is out of date. */
  onChanged?: () => void
  /** After a change of a project field: the item as it is now. */
  onProjectChange?: (card: ProjectCard) => void
  /** Receives the merge, review, close and reopen commands that work right now, for the command palette. */
  onCommands?: Dispatch<SetStateAction<Command[]>>
}) {
  const synced = info?.item
  const { details, moved, error, loading, reload, newerSummaryAt } = useItemDetails(subject.url, synced)
  const refreshedSummaryAt = useRef<string | null>(null)
  useEffect(() => {
    if (!newerSummaryAt || !onChanged || refreshedSummaryAt.current === newerSummaryAt) return
    refreshedSummaryAt.current = newerSummaryAt
    onChanged()
  }, [newerSummaryAt, onChanged])
  const [tab, setTab] = useState<Tab>('summary')
  /** The activity whose comment the timeline shows, until the user opens a tab or posts a comment. */
  const [target, setTarget] = useState<NotifiedThread | null>(null)
  useLayoutEffect(() => {
    if (!activity || !commentEvents.includes(activity.event)) return
    setTarget(activity)
    setTab('timeline')
    holdEntry.current = true
  }, [activity])
  const openTab = (next: Tab) => {
    if (next === tab) return
    setTarget(null)
    setTab(next)
  }
  const [descriptionOpen, setDescriptionOpen] = useState(true)
  const [checksOpen, setChecksOpen] = useState(true)
  const [commentsOpen, setCommentsOpen] = useState(true)
  const [composing, setComposing] = useState(false)
  const [, redraw] = useReducer((count: number) => count + 1, 0)
  const comment = drafts.get(subject.url) ?? ''
  const setComment = (text: string) => { if (text) drafts.set(subject.url, text); else drafts.delete(subject.url); redraw() }
  const sending = posting.has(subject.url)
  const [commentError, setCommentError] = useState('')
  /** False while the panel slides out: its comment box is still drawn, but no longer read. */
  const present = useIsPresent()
  useEffect(() => {
    if (!composing || !present) return
    commentBox = { url: subject.url, fail: setCommentError }
    return () => { commentBox = null }
  }, [composing, present, subject.url])
  /** The error and the buttons of the comment box. In a window too small for the whole panel, it scrolls to them. */
  const sendRow = useRef<HTMLDivElement>(null)
  useEffect(() => { sendRow.current?.scrollIntoView({ block: 'nearest' }) }, [composing, commentError])
  /** The item was opened again before GitHub answered its comment: the details here are older than the answer. */
  const awaiting = useRef(sending)
  useEffect(() => {
    if (!awaiting.current || sending) return
    awaiting.current = false
    reload()
  }, [sending, reload])
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<'merge' | 'changes' | { status: PlanningStatus } | null>(null)
  const [dialogError, setDialogError] = useState('')
  /** The method chosen in the Merge dialog. A push that lands meanwhile has the dialog drawn anew. */
  const mergeMethod = useRef<string>()
  const [scrolled, setScrolled] = useState(false)
  const collapsible = useRef<HTMLDivElement>(null)
  // The snooze menu needs its button, so an open menu brings the full header back.
  const collapsed = scrolled && !snoozeOpen

  const scroller = useRef<HTMLDivElement>(null)
  /** Keeps the entry the timeline opened at in view, until the reader scrolls, clicks or tabs into it. */
  const holdEntry = useRef(false)
  const release = () => { holdEntry.current = false }
  const timeline = tab === 'timeline' && details?.timeline.length ? details.timeline : undefined
  const timelineOpen = !!timeline
  /** Scrolls to the comment of the activity, or else to the newest entry, at the bottom. */
  const showEntry = useRef(() => {})
  showEntry.current = () => {
    const list = scroller.current?.querySelector('[aria-label="Timeline"]')
    if (!list || !holdEntry.current) return
    const entry = (target && commentEntry(list, target.eventId, details)) ?? list.lastElementChild
    entry?.scrollIntoView()
  }
  // Images load after the timeline opened, and would push its entry out of view.
  useLayoutEffect(() => {
    const panel = scroller.current
    const list = panel?.querySelector('[aria-label="Timeline"]')
    if (!panel || !list) return
    const before = panel.scrollTop
    holdEntry.current = true
    const growth = new ResizeObserver(() => showEntry.current())
    growth.observe(list)
    return () => {
      growth.disconnect()
      release()
      // The tabs share one scroller; the others stay where they were.
      panel.scrollTop = before
    }
  }, [timelineOpen])
  // Entries read again leave a reader who scrolled where they are.
  useLayoutEffect(() => showEntry.current(), [timeline, target])

  const isPull = subject.kind === 'pull_request'
  const pull = details?.pull ?? null
  const threads = pull?.reviewThreads?.threads ?? []
  const hasOlderThreads = pull?.reviewThreads?.hasOlder ?? false
  const commentCount = (details?.comments ?? 0) + threads.reduce((total, thread) => total + thread.commentCount, 0)
  const commentCountLabel = `${commentCount}${hasOlderThreads ? '+' : ''}`
  const checks = pull ? [...pull.checks].sort((a, b) => checkOrder.indexOf(a.state) - checkOrder.indexOf(b.state)) : []
  const summary = details?.summary
  // Until GitHub answers, the header is drawn from the synced item with its buttons disabled, so nothing moves when it does.
  const syncedPull = !details && synced?.kind === 'pull_request' && isOpen(synced) ? synced : null
  const branches = pull ?? (synced?.kind === 'pull_request' ? { base: synced.baseRef ?? '…', head: synced.filterMetadata?.headRef ?? '…' } : null)
  const approved = pull?.approved ?? synced?.reviewDecision === 'APPROVED'
  const reviewers = pull?.reviewers ?? synced?.requestedReviewers.map(login => ({ login, state: null })) ?? []
  const assignees = summary?.assignees.map(person => person.login) ?? synced?.assignees ?? []
  const state = details?.state ?? subject.state
  const repo = details?.repo ?? subject.repo
  const number = details?.number ?? subject.number
  const title = summary?.title ?? subject.title
  const author = summary ? summary.author : subject.author
  const updatedAt = details?.updatedAt ?? subject.updatedAt
  const body = summary?.body ?? subject.body ?? ''
  // Expanded, the text keeps a readable width: one column of 760px in the middle.
  const pad = expanded ? 'px-[max(22px,calc(50%-380px))]' : compact ? 'px-[18px]' : 'px-[22px]'

  /** Runs a write action on GitHub, then reloads the details. `fail` shows the error: a notice, unless a dialog shows its own. */
  async function act(run: (id: string) => Promise<void | IssueStatusUpdate>, done: string, fail = (message: string) => onNotice(message, true), nextState?: ItemDetails['state']) {
    if (!details || busy) return false
    setBusy(true)
    try {
      const updated = await run(details.id)
      onNotice(done)
      reload(details, updated || (nextState ? { state: nextState } : undefined))
      return true
    } catch (failure) {
      fail(errorText(failure))
      return false
    } finally { setBusy(false) }
  }
  /** Sync the item's repository after actions that affect the list. */
  async function change(run: (id: string) => Promise<void | IssueStatusUpdate>, done: string, fail?: (message: string) => void, nextState?: ItemDetails['state']) {
    const changed = await act(run, done, fail, nextState)
    if (changed) onChanged?.()
    return changed
  }
  /** A dialog's action: a failure stays in the dialog, which a notice could not be dismissed behind. */
  async function submit(run: (id: string) => Promise<void | IssueStatusUpdate>, done: string) {
    setDialogError('')
    if (await change(run, done, setDialogError, dialog === 'merge' ? 'merged' : undefined)) setDialog(null)
  }
  const openDialog = (next: NonNullable<typeof dialog>) => { setDialogError(''); mergeMethod.current = undefined; setDialog(next) }
  const approve = () => void change(id => api.reviewPull(id, 'APPROVE'), 'Pull request approved.')
  const setOpen = (open: boolean) => void change(id => api.setOpen(id, subject.kind, open), `${isPull ? 'Pull request' : 'Issue'} ${open ? 'reopened' : 'closed'}.`)
  const selectIssueStatus = (status: PlanningStatus) => {
    if (status.id === details?.issuePlanning?.status?.id) return
    if (status.category.key === 'duplicate') openDialog({ status })
    else void change(id => api.setIssueStatus(id, status.id, repo), `Issue status changed to ${status.name}.`)
  }
  const setProjectField = ({ board }: ItemInProject) => (field: string, value: ProjectFieldValue | null, label: string | null, next: ProjectCard) =>
    void change(async () => {
      await api.setProjectField(board.id, next.id, board.fields.ids[field], value)
      onProjectChange?.(next)
    }, label ? `${field} changed to ${label}.` : `${field} cleared.`)
  /** What GitHub's own status can say that Close and the project's status cannot. */
  const closeReasons = project && details?.issuePlanning?.canSetStatus
    ? details.issuePlanning.options.filter(({ category }) => category.state === 'CLOSED' && category.key !== 'completed') : []

  const kindName = isPull ? 'pull request' : 'issue'
  const openNow = details?.state === 'open' || details?.state === 'draft'
  const showMerge = (pull ? details : syncedPull)?.state === 'open'
  const mergeBlocked = !pull ? null
    : pull.mergeable === 'CONFLICTING' ? `This pull request conflicts with ${pull.base}. Resolve the conflicts on ${pull.head}, then merge.`
      : !pull.canMerge ? `Your GitHub CLI account cannot merge in ${repo}. Ask a maintainer for write access.`
        : !pull.mergeMethods.length ? `${repo} has no merge method enabled.` : null
  // GitHub rejects a review of your own pull request.
  const canReview = pull ? openNow && !pull.viewerDidAuthor : !!syncedPull && !info?.mine
  const codeLocked = !pull || moved || busy
  const account = login ? `@${login}` : 'your GitHub CLI account'
  const commands: Command[] = !details || busy ? [] : [
    ...(showMerge && !mergeBlocked && !moved ? [{ id: 'merge-pull', title: 'Merge pull request…', run: () => openDialog('merge') }] : []),
    ...(canReview && !moved ? [
      { id: 'approve-pull', title: 'Approve pull request', run: approve },
      { id: 'request-changes', title: 'Request changes…', run: () => openDialog('changes') },
    ] : []),
    ...(openNow ? [{ id: 'close-item', title: `Close ${kindName}`, run: () => setOpen(false) }] : []),
    ...(details.state === 'closed' ? [{ id: 'reopen-item', title: `Reopen ${kindName}`, run: () => setOpen(true) }] : []),
  ]
  useEffect(() => {
    if (!onCommands) return
    onCommands(commands)
    // Only while the list is still this one: a panel that is sliding out must not clear the list of the panel that replaced it.
    return () => onCommands(current => current === commands ? [] : current)
  }, [details, moved, busy])
  const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => onNotice(done), () => window.prompt('Copy', text))
  const copyLink = (url: string) => copy(url, 'Link copied.')
  const loadLabels = useCallback((search: string) => api.repoLabels(repo, search), [repo])
  const loadPeople = useCallback((search: string) => api.repoPeople(repo, search), [repo])
  const loadReviewers = useCallback(async (search: string) => {
    const people = await loadPeople(search)
    return people.filter(person => person.login.toLowerCase() !== author?.toLowerCase())
  }, [author, loadPeople])
  async function sendComment() {
    if (!comment.trim() || !details || busy || sending) return
    setCommentError('')
    posting.add(subject.url)
    const posted = await act(async id => {
      try { await api.addComment(id, comment); setComment('') } finally { posting.delete(subject.url) }
    }, 'Comment posted.', message => commentBox?.url === subject.url ? commentBox.fail(message) : onNotice(message, true))
    if (posted) { setComposing(false); setTarget(null); setTab('timeline'); holdEntry.current = true }
  }

  /** Collapses the header once the content scrolls, and brings it back at the top. */
  function onScroll(panel: HTMLElement) {
    if (scrolled) { if (panel.scrollTop < 8) setScrolled(false); return }
    // Collapse only if the content still scrolls once the header gives its height back, or the header would flap.
    const spare = panel.scrollHeight - panel.clientHeight - (collapsible.current?.offsetHeight ?? 0)
    if (!holdEntry.current && panel.scrollTop > 24 && spare > 24) setScrolled(true)
  }

  const tabs: { id: Tab; label: string }[] = [{ id: 'summary', label: 'Summary' }, { id: 'timeline', label: 'Timeline' }, ...(isPull ? [{ id: 'code' as const, label: 'Code' }] : [])]

  /** The last buttons of a pull request's actions. An issue has no such row, so there they end the author's line. */
  const itemButtons = <div className="ml-auto flex items-center gap-1.5">
    {(details || synced) && <Button variant="ghost" size="sm" disabled={!details} title="Show the timeline" onClick={() => openTab('timeline')}
      aria-label={!details ? 'Comments' : hasOlderThreads ? `${commentCountLabel} comments` : plural(commentCount, 'comment')}>
      <MessageSquare size={14} /><span className="min-w-[2ch] text-left">{details ? commentCountLabel : '…'}</span>
    </Button>}
    {info && <SnoozeMenu canEnd={info.snoozed || info.snoozeEnded} open={snoozeOpen} onOpenChange={onSnoozeOpenChange}
      onSnooze={until => { onTriage({ type: 'snooze', until }); onSnoozeOpenChange(false) }}
      trigger={<IconButton label="Snooze" title="Snooze (s)" className={info.snoozed ? 'text-primary hover:text-primary' : undefined}><Moon size={15} /></IconButton>} />}
    <Popover>
      <PopoverTrigger asChild><IconButton label="More actions"><Ellipsis size={15} /></IconButton></PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-1" aria-label="More actions">
        {info && <div className={menuGroup}>
          <MenuItem onClick={() => onTriage({ type: 'pin', value: !info.pinned })}>{info.pinned ? <PinOff /> : <Pin />}{info.pinned ? 'Unpin' : 'Pin'}<kbd className="kbd">p</kbd></MenuItem>
          <MenuItem onClick={() => onTriage({ type: 'seen', value: info.unread })}>
            {info.unread ? <MailOpen /> : <Mail />}{info.unread ? 'Mark as read' : 'Mark as unread'}<kbd className="kbd">u</kbd>
          </MenuItem>
          <MenuItem onClick={() => onTriage({ type: 'archive', value: !info.archived })}>
            {info.archived ? <ArchiveRestore /> : <Archive />}{info.archived ? 'Unarchive' : 'Archive'}<kbd className="kbd">e</kbd>
          </MenuItem>
        </div>}
        <div className={menuGroup}>
          <MenuItem onClick={() => copyLink(subject.url)}><Copy />Copy link</MenuItem>
          <MenuItem onClick={() => onOpenLink(subject.url)}><ExternalLink />Open on GitHub<kbd className="kbd">o</kbd></MenuItem>
        </div>
        {(openNow || details?.state === 'closed') && <div className={menuGroup}>
          {openNow ? <MenuItem disabled={busy} onClick={() => setOpen(false)}><CircleX />Close {kindName}</MenuItem>
            : <MenuItem disabled={busy} onClick={() => setOpen(true)}><CircleDot />Reopen {kindName}</MenuItem>}
          {openNow && closeReasons.map(reason => <MenuItem key={reason.id} disabled={busy} onClick={() => selectIssueStatus(reason)}>
            <CircleSlash2 />Close as {reason.name.toLowerCase()}{reason.category.key === 'duplicate' && '…'}
          </MenuItem>)}
        </div>}
      </PopoverContent>
    </Popover>
  </div>

  return <aside aria-label="Preview" className="relative flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden overflow-y-auto rounded-[inherit]">
    <div data-collapsed={collapsed || undefined} className={cn('flex flex-col pt-3 transition-[padding-bottom] duration-200', collapsed ? 'pb-1' : 'pb-1.5', pad)}>
      <div className="flex items-center gap-1">
        <a href={subject.url} title={`${repo}#${number} · Open on GitHub (o)`} onClick={event => { event.preventDefault(); onOpenLink(subject.url) }}
          className={cn('group flex h-7 min-w-0 items-center gap-1.5 rounded-full text-xs text-subtle-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', collapsed && 'shrink-0')}>
          <WorkKindIcon item={{ kind: subject.kind, state }} size={16} />
          {!collapsed && <span className="truncate">{repo}</span>}
          <span className="shrink-0 font-medium text-foreground">#{number}</span>
          {!collapsed && <ExternalLink size={12} className="shrink-0 opacity-70 group-hover:opacity-100" aria-hidden="true" />}
        </a>
        <span aria-hidden={!collapsed} title={title}
          className={cn('min-w-0 flex-1 truncate pl-1.5 text-[13px] font-semibold transition-opacity duration-200', collapsed ? 'opacity-100' : 'invisible opacity-0')}>
          {title}
        </span>
        <AiActionsMenu repoId={repositoryId} kind={subject.kind} url={subject.url} disabled={!desktop}
          onError={message => onNotice(message, true)} />
        {/* Without the mouse-down the focus stays in the comment box, or its next letters would run shortcuts. */}
        {onToggleExpand && <IconButton label={expanded ? 'Collapse preview' : 'Expand preview'} onMouseDown={event => event.preventDefault()} onClick={onToggleExpand}>
          {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </IconButton>}
        {onClose && <IconButton label="Close preview" title="Close (esc)" onClick={onClose}><PanelRightClose size={15} /></IconButton>}
      </div>

      {/* Rows fold to zero height; visibility hides them from focus once the fold ends. */}
      <div className={cn('grid transition-[grid-template-rows,opacity,visibility] duration-200', collapsed ? 'invisible grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]')}>
      {/* Padding sits inside the clipped box, so the fold reaches zero; the inset keeps room for focus rings. */}
      <div className="-mx-1 min-h-0 overflow-hidden px-1">
      <div ref={collapsible} className="flex flex-col gap-2 pt-1.5 pb-1">
      <h2 className={cn('font-semibold wrap-anywhere', compact ? 'text-[15px] leading-[21px]' : 'text-[17px] leading-6')}>{title}</h2>

      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle-foreground">
        {author && <span className="flex items-center gap-1.5"><UserAvatar name={author} size={18} /><b className="font-semibold text-foreground">{author}</b></span>}
        {updatedAt && <span title={new Date(updatedAt).toLocaleString()}>· updated {relativeTime(updatedAt).toLowerCase()}</span>}
        {!isPull && !project && <IssueStatusControl planning={details?.issuePlanning ?? null} state={state} busy={busy} onSelect={selectIssueStatus} />}
        {(isPull || project) && state !== 'open' && <WorkStatus item={{ kind: subject.kind, state }} />}
        {project && <ProjectField kind="status" item={project} disabled={!details || busy} onChange={setProjectField(project)} />}
        {approved && <Badge variant="success"><Check aria-hidden="true" />Approved</Badge>}
        {!isPull && itemButtons}
      </div>

      {branches && <div className="flex min-h-6 items-center gap-3 font-mono text-[11.5px] text-subtle-foreground">
        <span className="flex min-w-0 flex-1 items-center gap-1.5" title={`Merging ${branches.head} into ${branches.base}`} aria-label={`Merging ${branches.head} into ${branches.base}`}>
          <Layers size={13} aria-hidden="true" className="shrink-0" /><span className="max-w-1/2 shrink-0 truncate">{branches.base}</span><span aria-hidden="true">←</span><span className="truncate">{branches.head}</span>
        </span>
        {pull && <button type="button" onClick={() => openTab('code')}
          className="-mx-1 flex min-h-6 shrink-0 items-center gap-1.5 rounded-sm px-1 font-sans text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <FileDiff size={14} aria-hidden="true" /><span className="text-foreground">{plural(pull.changedFiles, 'file')}</span>
          <span className="font-mono text-success">+{pull.additions.toLocaleString()}</span><span className="font-mono text-destructive">-{pull.deletions.toLocaleString()}</span>
        </button>}
      </div>}
      {/* Wraps: at the panel's narrowest the buttons of an open pull request do not fit one row. */}
      {isPull && <div className="flex flex-wrap items-center gap-1.5">
        {state === 'draft' && <Button disabled={!details || busy} title="Mark this pull request ready for review on GitHub"
          onClick={() => void change(api.markReady, 'Marked ready for review.', undefined, 'open')}>
          <GitPullRequest size={13} />Ready for review
        </Button>}
        {showMerge && <Button disabled={codeLocked || !!mergeBlocked} aria-describedby={mergeBlocked ? 'merge-blocked' : undefined} onClick={() => openDialog('merge')}>
          <GitMerge size={13} />Merge
        </Button>}
        {canReview && <Popover>
          <PopoverTrigger asChild><Button disabled={codeLocked}><CircleCheck size={13} />Review<ChevronDown size={13} /></Button></PopoverTrigger>
          <PopoverContent align="start" aria-label="Review" className="w-56 p-1">
            {/* The menu can still be open when a sync brings a push. */}
            <MenuItem disabled={codeLocked} onClick={approve}><CircleCheck />Approve</MenuItem>
            <MenuItem disabled={codeLocked} onClick={() => openDialog('changes')}><FileDiff />Request changes…</MenuItem>
          </PopoverContent>
        </Popover>}
        {itemButtons}
      </div>}
      {/* Shown as text: a disabled button takes no pointer, so it could not show the reason as a tooltip. */}
      {showMerge && mergeBlocked && <p id="merge-blocked" className="text-xs text-subtle-foreground">{mergeBlocked}</p>}
      </div>
      </div>
      </div>
    </div>

    <div className={cn('flex items-center gap-2 border-b py-2', pad)}>
      <div role="tablist" aria-label="Preview sections" className="flex rounded-full bg-well p-0.5">
        {tabs.map(entry => <button key={entry.id} type="button" role="tab" id={`preview-tab-${entry.id}`} aria-selected={tab === entry.id} aria-controls="preview-panel"
          onClick={() => openTab(entry.id)}
          className="h-6 rounded-full px-[11px] text-xs font-medium text-subtle-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-selected:bead aria-selected:text-foreground">
          {entry.label}
        </button>)}
      </div>
      <span className="flex-1" />
      {pull ? <ChecksMenu checks={checks} onOpenLink={onOpenLink} />
        : syncedPull?.checks && <PullCheckSignal state={syncedPull.checks} />}
    </div>

    {/* The space above and below is a gap, not padding, so the content can give all its height to the comment box. Without
        the box it keeps some, so it can be scrolled, which folds the header, in a window too small for the whole panel.
        The scrollbar keeps its room, or the rows would wrap anew when the details make the content longer. */}
    <div ref={scroller} id="preview-panel" role="tabpanel" aria-labelledby={`preview-tab-${tab}`} onScroll={event => onScroll(event.currentTarget)}
      onWheel={release} onPointerDown={release} onFocus={release}
      className={cn('flex flex-1 scroll-pt-4 flex-col gap-4 overflow-y-scroll overscroll-contain before:block after:block', composing ? 'min-h-0' : 'min-h-12', expanded && tab === 'code' ? 'px-[22px]' : pad)}>
      {error && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2 text-xs text-destructive">
        <span className="min-w-0 flex-1">{error}</span>
        <Button size="sm" onClick={() => reload()} disabled={loading}>Try again</Button>
      </div>}
      {tab === 'summary' && <>
        {(details || synced) && <div className="flex flex-col gap-0.5">
          {isPull ? <Field icon={UserPlus} label="Reviewers" picker={pull && <Picker<Person> label="Request a review" icon={UserPlus} load={loadReviewers} name={person => person.login} lockOn disabled={busy}
            emptyMessage="No eligible reviewers found"
            render={person => <><UserAvatar name={person.login} size={18} />{person.login}</>}
            isOn={person => pull.reviewers.some(reviewer => reviewer.login === person.login)}
            onToggle={(person, on) => { if (on) void change(id => api.requestReviewer(id, person.id), `Review requested from ${person.login}.`) }} />}>
            {reviewers.map(reviewer => <ReviewerAvatar key={reviewer.login} login={reviewer.login} state={reviewer.state} />)}
          </Field> : <Field icon={UserPlus} label="Assignees" picker={details && <Picker<Person> label="Assign people" icon={UserPlus} load={loadPeople} name={person => person.login} disabled={busy}
            render={person => <><UserAvatar name={person.login} size={18} />{person.login}</>}
            isOn={person => assignees.includes(person.login)}
            onToggle={(person, on) => void change(id => api.setAssignee(id, person.id, on), on ? `Assigned ${person.login}.` : `Unassigned ${person.login}.`)} />}>
            {assignees.length ? assignees.map(login => <span key={login} className="flex items-center gap-1.5 text-xs"><UserAvatar name={login} size={20} />{login}</span>)
              : <span className="text-xs text-muted-foreground">None</span>}
          </Field>}
          <Field icon={Tag} label="Labels" picker={details && <Picker<Label> label="Edit labels" icon={Tag} load={loadLabels} name={label => label.name} disabled={busy}
            render={label => <><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: `#${label.color}` }} aria-hidden="true" /><span className="truncate">{label.name}</span></>}
            isOn={label => summary ? summary.labels.some(entry => entry.id === label.id) : synced?.labels.includes(label.name) ?? false}
            onToggle={(label, on) => void change(id => api.setLabel(id, label.id, on), on ? `Added ${label.name}.` : `Removed ${label.name}.`)} />}>
            {summary ? summary.labels.map(label => <LabelChip key={label.id} name={label.name} color={label.color} />)
              : synced?.labels.map(name => <LabelChip key={name} name={name} />)}
            {!(summary?.labels.length ?? synced?.labels.length) && <span className="text-xs text-muted-foreground">None</span>}
          </Field>
          {project && projectRows.map(([kind, icon]) => project.fields[kind] && <Field key={kind} icon={icon} label={project.fields[kind]} picker={null}>
            <ProjectField kind={kind} item={project} disabled={!details || busy} onChange={setProjectField(project)} />
          </Field>)}
        </div>}
        {(details || subject.body !== undefined) && <SummarySection title="Description" open={descriptionOpen} onToggle={() => setDescriptionOpen(open => !open)}>
          {body ? <Markdown text={body} repo={repo} onOpenLink={onOpenLink} /> : <p className="text-xs text-muted-foreground">No description.</p>}
        </SummarySection>}
        {pull && details && <>
          <SummarySection title="Checks" open={checksOpen} onToggle={() => setChecksOpen(open => !open)}>
            <ChecksList checks={checks} onOpenLink={onOpenLink} />
          </SummarySection>
          <SummarySection title={`Comments (${pull.discussion.events.length + threads.length}${pull.discussion.hasOlder || hasOlderThreads ? '+' : ''})`}
            open={commentsOpen} onToggle={() => setCommentsOpen(open => !open)}>
            <Comments events={pull.discussion.events} threads={threads} repo={repo} onOpenLink={onOpenLink} onCopyLink={copyLink} />
            {(pull.discussion.hasOlder || hasOlderThreads) && <Button variant="link" size="inline" className="mt-2 text-xs" onClick={() => onOpenLink(details.url)}>
              View older comments on GitHub
            </Button>}
          </SummarySection>
        </>}
      </>}
      {tab === 'timeline' && details && <>
        {details.timelineHasOlder && <Button variant="link" size="inline" className="self-start text-xs" onClick={() => onOpenLink(details.url)}>
          View older activity on GitHub
        </Button>}
        <Timeline events={details.timeline} threads={threads} repo={repo} onOpenLink={onOpenLink} onCopyLink={copyLink} />
        {hasOlderThreads && <Button variant="link" size="inline" className="self-start text-xs" onClick={() => onOpenLink(details.url)}>
          View older comments on GitHub
        </Button>}
      </>}
      {tab === 'code' && details?.pull && <Files details={details} onOpenLink={onOpenLink} />}
      {loading && !details && !error && <p role="status" className="text-xs text-muted-foreground">Loading from GitHub…</p>}
    </div>

    {composing ? <form data-comment="form" aria-label="New comment" className={cn('flex min-h-0 flex-col gap-2 border-t py-3', pad)}
      onSubmit={event => { event.preventDefault(); void sendComment() }}>
      <textarea ref={caretToEnd} autoFocus aria-label="Comment" readOnly={sending} value={comment} onChange={event => setComment(event.target.value)} rows={4} placeholder="Leave a comment (Markdown)"
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void sendComment() }
          if (event.key === 'Escape') { event.stopPropagation(); setComposing(false) }
        }}
        className={cn(textareaStyles, 'min-h-12')} />
      <div ref={sendRow} className="flex shrink-0 scroll-mb-3 items-center justify-end gap-2">
        {commentError ? <p role="alert" className="mr-auto max-h-8 min-w-0 overflow-y-auto text-xs text-destructive wrap-anywhere">{commentError}</p>
          : <span className="mr-auto min-w-0 truncate text-[11px] text-muted-foreground">Posts on GitHub as {account}</span>}
        <Button variant="ghost" onClick={() => setComposing(false)}>Cancel</Button>
        <Button type="submit" variant="default" disabled={!comment.trim() || busy || sending || !details}>{sending ? 'Posting…' : 'Comment'}</Button>
      </div>
    </form> : <div data-comment="bar" className={cn('veil sticky bottom-0 shrink-0 py-2.5', pad)}>
      <button type="button" disabled={!details} onClick={() => { setCommentError(''); setComposing(true) }}
        className="flex h-7 w-full items-center gap-2 rounded-full border border-input bg-well px-3 text-left text-xs text-subtle-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45">
        <MessageSquare size={14} aria-hidden="true" className="shrink-0" /><span className="truncate">{comment.trim() ? `Draft: ${comment.trim()}` : 'Write a comment'}</span>
      </button>
    </div>}

    <AnimatePresence>
      {dialog && typeof dialog === 'object' && <FormDialog key="duplicate" title="Mark issue as duplicate" submitLabel="Mark as duplicate" busy={busy} error={dialogError}
        onClose={() => setDialog(null)} onSave={fields => {
          const original = String(fields.get('original') ?? '').trim()
          if (original) void submit(id => api.setIssueStatus(id, dialog.status.id, repo, original), 'Issue marked as duplicate.')
          else setDialogError('Enter the issue this duplicates.')
        }}>
        <FormField label="Original issue">
          <Input name="original" placeholder="#123 or GitHub issue URL" data-initial-focus />
        </FormField>
      </FormDialog>}
      {dialog === 'merge' && details && pull && !moved && <FormDialog key="merge" title="Merge pull request" submitLabel="Merge" busyLabel="Merging…" busy={busy} error={dialogError}
        onClose={() => setDialog(null)} onSave={fields => void submit(id => api.mergePull(id, fields.get('method') as MergeMethod), 'Pull request merged.')}>
        <p className="text-[13px] wrap-anywhere">
          Merge <b className="font-semibold">#{details.number} {title}</b> into <code className="font-mono text-xs">{pull.base}</code> on GitHub, as {account}?
        </p>
        {unfinishedChecks(checks) && <p className="flex items-center gap-1.5 text-xs text-warning">
          <TriangleAlert size={13} className="shrink-0" aria-hidden="true" />{unfinishedChecks(checks)}
        </p>}
        <FormField label="Merge method">
          <NativeSelect name="method" defaultValue={mergeMethod.current} onChange={event => { mergeMethod.current = event.target.value }}>{pull.mergeMethods.map(method => <option key={method} value={method}>{mergeMethodNames[method]}</option>)}</NativeSelect>
        </FormField>
      </FormDialog>}
      {dialog === 'changes' && <FormDialog key="changes" title="Request changes" submitLabel="Request changes" busyLabel="Sending…" busy={busy} error={dialogError}
        onClose={() => setDialog(null)} onSave={fields => {
          const body = String(fields.get('body') ?? '').trim()
          if (body) void submit(id => api.reviewPull(id, 'REQUEST_CHANGES', body), 'Changes requested.')
          else setDialogError('Write what needs to change, then request changes.')
        }}>
        <FormField label="What needs to change (Markdown)">
          <textarea name="body" data-initial-focus rows={5} className={textareaStyles} />
        </FormField>
      </FormDialog>}
    </AnimatePresence>
  </aside>
}
