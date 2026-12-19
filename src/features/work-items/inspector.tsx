import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import {
  Archive, ArchiveRestore, Check, ChevronDown, ChevronRight, CircleCheck, CircleDot, CircleX, Clock, Copy, Ellipsis, ExternalLink, FileDiff, GitBranch,
  GitCommitHorizontal, GitMerge, GitPullRequest, Layers, Mail, MailOpen, Maximize2, MessageSquare, Minimize2, Moon,
  PanelRightClose, Pin, PinOff, Tag, Terminal, UserPlus, X, type LucideIcon,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api, type ActionOption, type Check as CheckRun, type Dashboard, type ItemDetails, type ItemEvent, type Label, type MergeMethod, type Person, type WorkItem } from '@/api'
import { FormDialog } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { Notice } from '@/components/shared/notice'
import { SearchInput } from '@/components/shared/search-input'
import { Button, IconButton } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { launchableActions, useItemActions } from '@/features/sessions/work-sessions'
import type { Command } from '@/features/workspace/command-palette'
import { errorText, relativeTime, untilTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { snoozePresets, type ItemInfo } from './triage'
import { LARGE_PATCH_ROWS, PatchView, usePullPatches } from './pull-diff'
import { linkReferences } from './references'
import { UserAvatar, WorkKindIcon, WorkStatus } from './work-item-meta'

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
export function SnoozeMenu({ info, open, onOpenChange, onSnooze, compact, trigger }: {
  info: ItemInfo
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
        <span className="flex-1">{preset.label}</span><span className="text-[11px] text-muted-foreground">{untilTime(preset.until)}</span>
      </MenuItem>)}
      <form className="mt-1 flex items-center gap-1.5 border-t border-border-subtle px-1 pt-1.5 pb-1" onSubmit={event => {
        event.preventDefault()
        const time = new Date(custom)
        if (custom && time.getTime() > Date.now()) { onSnooze(time.toISOString()); onOpenChange(false) }
      }}>
        <input type="datetime-local" aria-label="Custom snooze time" value={custom} min={localInputValue(new Date())} onChange={event => setCustom(event.target.value)}
          className="h-[26px] min-w-0 flex-1 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring" />
        <Button type="submit" size="sm" disabled={!custom || new Date(custom).getTime() <= Date.now()}>Set</Button>
      </form>
      {(info.snoozed || info.snoozeEnded) && <MenuItem className="mt-0.5 border-t border-border-subtle" onClick={() => onSnooze(null)}><X />End snooze</MenuItem>}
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

/** Live details of an issue or pull request; reload after a write action. */
export function useItemDetails(url: string) {
  const [details, setDetails] = useState<ItemDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let stale = false
    setLoading(true)
    setError(null)
    api.itemDetails(url)
      .then(result => { if (!stale) setDetails(result) }, failure => { if (!stale) setError(errorText(failure)) })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [url, version])
  const reload = useCallback(() => setVersion(count => count + 1), [])
  return { details, error, loading, reload }
}

function Markdown({ text, repo, onOpenLink }: { text: string; repo?: string; onOpenLink: (url: string) => void }) {
  return <div className="work-markdown">
    <ReactMarkdown remarkPlugins={[remarkGfm, linkReferences(repo)]} disallowedElements={['img']} components={{
      a: ({ href, children }) => href && /^https?:\/\//i.test(href)
        ? <a href={href} onClick={event => { event.preventDefault(); onOpenLink(href) }}>{children}</a> : <span>{children}</span>,
      table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div>,
    }}>{text}</ReactMarkdown>
  </div>
}

/** A searchable checklist in a popover: labels, reviewers, assignees. It stays open so several can be toggled. */
function Picker<T extends { id: string }>({ label, icon: Icon, load, name, render, isOn, lockOn, onToggle, disabled }: {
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
            : !options.length ? <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing found</p>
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

function LabelChip({ label }: { label: Pick<Label, 'name' | 'color'> }) {
  return <span className="inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-full border px-2 text-[11.5px]">
    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: `#${label.color}` }} aria-hidden="true" />
    <span className="truncate">{label.name}</span>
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
    <span className={cn('absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background', tone?.className ?? 'bg-warning')} aria-hidden="true" />
  </span>
}

// The ! beats MenuItem's own icon color.
const checkIcons: Record<CheckRun['state'], { icon: LucideIcon; className: string }> = {
  success: { icon: CircleCheck, className: 'text-success!' },
  skipped: { icon: CircleCheck, className: 'text-muted-foreground!' },
  failure: { icon: CircleX, className: 'text-destructive!' },
  pending: { icon: Clock, className: 'text-warning!' },
}

/** "19 of 20 passing", as on GitHub; the popover lists every check. Skipped and neutral checks count as passing. */
export function checksSummary(checks: CheckRun[]) {
  const passing = checks.filter(check => check.state === 'success' || check.state === 'skipped').length
  const failing = checks.filter(check => check.state === 'failure').length
  const state: CheckRun['state'] = failing ? 'failure' : checks.some(check => check.state === 'pending') ? 'pending' : 'success'
  return { passing, failing, state, text: `${passing} of ${checks.length} passing` }
}

function ChecksMenu({ checks, onOpenLink }: { checks: CheckRun[]; onOpenLink: (url: string) => void }) {
  if (!checks.length) return null
  const summary = checksSummary(checks)
  const { icon: Icon, className } = checkIcons[summary.state]
  return <Popover>
    <PopoverTrigger asChild>
      <Button variant="ghost" size="sm" className="text-xs text-foreground"><Icon size={14} className={className} />{summary.text}</Button>
    </PopoverTrigger>
    <PopoverContent align="end" aria-label="Checks" className="w-72 p-1">
      <div className="max-h-72 overflow-y-auto">
        {checks.map((check, index) => {
          const tone = checkIcons[check.state]
          return <MenuItem key={`${check.name}-${index}`} title={check.url ? 'Open on GitHub' : undefined} onClick={() => check.url && onOpenLink(check.url)}>
            <tone.icon className={tone.className} /><span className="min-w-0 flex-1 truncate">{check.name}</span>
            <span className="text-[11px] text-muted-foreground">{check.state}</span>
          </MenuItem>
        })}
      </div>
    </PopoverContent>
  </Popover>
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

function Timeline({ events, repo, onOpenLink }: { events: ItemEvent[]; repo: string; onOpenLink: (url: string) => void }) {
  if (!events.length) return <p className="text-xs text-muted-foreground">No activity yet.</p>
  return <ol aria-label="Timeline" className="flex flex-col gap-3">
    {events.map(event => {
      const Icon = eventIcons[event.kind]
      return <li key={event.id} className="flex gap-2.5">
        {event.actor ? <UserAvatar name={event.actor} size={22} className="mt-px" /> : <span className="grid size-[22px] shrink-0 place-items-center"><Icon size={14} className="text-muted-foreground" /></span>}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-subtle-foreground">
            <b className="font-semibold text-foreground">{event.actor ?? 'Someone'}</b> {event.url && event.kind !== 'comment'
              ? <a href={event.url} className="hover:text-primary hover:underline" onClick={click => { click.preventDefault(); onOpenLink(event.url!) }}>{eventText(event)}</a>
              : eventText(event)} · <span title={new Date(event.at).toLocaleString()}>{relativeTime(event.at).toLowerCase()}</span>
          </p>
          {event.body && <div className="mt-1.5 rounded-lg border border-border-subtle px-3 py-2"><Markdown text={event.body} repo={repo} onOpenLink={onOpenLink} /></div>}
        </div>
      </li>
    })}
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
  const { files, error, retry } = usePullPatches(details)
  // Only the files the user folded or unfolded; the rest are open unless their patch is large.
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  return <div className="flex flex-col gap-1">
    {error ? <Notice notice={{ message: error, error: true, action: { label: 'Try again', run: retry } }} />
      : !files && <p className="text-xs text-muted-foreground">Reading changes…</p>}
    <ul aria-label="Changed files" className="flex flex-col">
      {pull.files.map((file, index) => {
        const change = changeLetters[file.changeType] ?? { letter: 'M', className: 'text-warning' }
        // A file past the first 100 is missing from the patches GitHub sends: no text diff for it.
        const patch = files && (files.get(file.path) ?? null)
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

/** Field row of the summary: a label column, then the value. */
function Field({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return <div className="flex min-h-8 items-center gap-3">
    <span className="flex w-28 shrink-0 items-center gap-2 text-xs text-subtle-foreground"><Icon size={15} aria-hidden="true" />{label}</span>
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</div>
  </div>
}

/** T3 sessions of a synced item: as menu items in Check out, or as buttons. */
function T3Actions({ item, checkoutPath, data, pending, onLaunch, asMenu }: {
  item: WorkItem
  checkoutPath?: string | null
  data: Dashboard
  pending: boolean
  onLaunch: (action: ActionOption) => void
  asMenu?: boolean
}) {
  const { actions } = useItemActions(item, checkoutPath)
  const runs = data.runs.filter(run => run.itemId === item.id)
  const requests = (data.pendingRuns || []).filter(request => request.itemId === item.id)
  return <>{launchableActions(item, actions, runs, requests).map(({ action, title }) => asMenu
    ? <MenuItem key={`${action.integrationId}/${action.actionId}`} disabled={!!action.disabledReason || pending} title={action.disabledReason ?? undefined} onClick={() => onLaunch(action)}>
      <Terminal />{pending ? 'Starting…' : title}
    </MenuItem>
    : <Button key={`${action.integrationId}/${action.actionId}`} disabled={!!action.disabledReason || pending} title={action.disabledReason ?? undefined} onClick={() => onLaunch(action)}>
      <Terminal size={13} />{pending ? 'Starting…' : title}
    </Button>)}</>
}

type Tab = 'summary' | 'timeline' | 'code'

const mergeMethodNames: Record<MergeMethod, string> = { MERGE: 'Create a merge commit', SQUASH: 'Squash and merge', REBASE: 'Rebase and merge' }
const textareaStyles = 'min-h-20 w-full resize-y rounded-md border border-input bg-background px-2.5 py-2 text-[13px] font-normal outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring'

/**
 * The preview of an issue or pull request, laid out as GitHub's: header, branch and files, tabs (Summary, Timeline, Code) and a
 * comment box. Details load live from GitHub; write actions (ready for review, reviewers, labels, assignees, comments, merge,
 * review, close and reopen) change the item on GitHub with the GitHub CLI account, then reload. Inbox actions (pin, read,
 * archive, snooze) need a synced item.
 */
export function Inspector({ subject, info, data, compact = false, expanded, onToggleExpand, pending, snoozeOpen, onSnoozeOpenChange, onTriage, onOpenLink, onLaunch, onClose, onNotice, onChanged, onCommands }: {
  subject: PreviewSubject
  /** The synced work item, when the preview shows one: enables pin, read, archive, snooze and T3. */
  info?: ItemInfo
  data: Dashboard
  compact?: boolean
  expanded?: boolean
  onToggleExpand?: () => void
  pending: boolean
  snoozeOpen: boolean
  onSnoozeOpenChange: (open: boolean) => void
  onTriage: (action: TriageAction) => void
  onOpenLink: (url: string) => void
  onLaunch: (action: ActionOption) => void
  onClose?: () => void
  onNotice: (message: string, error?: boolean) => void
  /** After a merge, review, close or reopen: the list row of the item is out of date. */
  onChanged?: () => void
  /** Receives the merge, review, close and reopen commands that work right now, for the command palette. */
  onCommands?: Dispatch<SetStateAction<Command[]>>
}) {
  const { details, error, loading, reload } = useItemDetails(subject.url)
  const [tab, setTab] = useState<Tab>('summary')
  const [descriptionOpen, setDescriptionOpen] = useState(true)
  const [composing, setComposing] = useState(false)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<'merge' | 'changes' | null>(null)
  const [dialogError, setDialogError] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const collapsible = useRef<HTMLDivElement>(null)
  // The snooze menu needs its button, so an open menu brings the full header back.
  const collapsed = scrolled && !snoozeOpen

  const isPull = subject.kind === 'pull_request'
  const pull = details?.pull ?? null
  const state = details?.state ?? subject.state
  const repo = details?.repo ?? subject.repo
  const number = details?.number ?? subject.number
  const author = details?.author ?? subject.author ?? null
  const updatedAt = details?.updatedAt ?? subject.updatedAt
  const body = details?.body ?? subject.body ?? ''
  const checkout = `gh pr checkout ${number}`
  const pad = compact ? 'px-[18px]' : 'px-[22px]'

  /** Runs a write action on GitHub, then reloads the details. `fail` shows the error: a notice, unless a dialog shows its own. */
  async function act(run: (id: string) => Promise<void>, done: string, fail = (message: string) => onNotice(message, true)) {
    if (!details || busy) return false
    setBusy(true)
    try {
      await run(details.id)
      onNotice(done)
      reload()
      return true
    } catch (failure) {
      fail(errorText(failure))
      return false
    } finally { setBusy(false) }
  }
  /** As `act`, for merge, review, close and reopen: the list shows what they change, so the item's repository is synced too. */
  async function change(run: (id: string) => Promise<void>, done: string, fail?: (message: string) => void) {
    const changed = await act(run, done, fail)
    if (changed) onChanged?.()
    return changed
  }
  /** A dialog's action: a failure stays in the dialog, which a notice could not be dismissed behind. */
  async function submit(run: (id: string) => Promise<void>, done: string) {
    setDialogError('')
    if (await change(run, done, setDialogError)) setDialog(null)
  }
  const openDialog = (next: 'merge' | 'changes') => { setDialogError(''); setDialog(next) }
  const approve = () => void change(id => api.reviewPull(id, 'APPROVE'), 'Pull request approved.')
  const setOpen = (open: boolean) => void change(id => api.setOpen(id, subject.kind, open), `${isPull ? 'Pull request' : 'Issue'} ${open ? 'reopened' : 'closed'}.`)

  const kindName = isPull ? 'pull request' : 'issue'
  const openNow = details?.state === 'open' || details?.state === 'draft'
  const showMerge = !!pull && details?.state === 'open'
  const mergeBlocked = !pull ? null
    : pull.mergeable === 'CONFLICTING' ? `This pull request conflicts with ${pull.base}. Resolve the conflicts on ${pull.head}, then merge.`
      : !pull.canMerge ? `Your GitHub CLI account cannot merge in ${repo}. Ask a maintainer for write access.` : null
  // GitHub rejects a review of your own pull request.
  const canReview = !!pull && openNow && !pull.viewerDidAuthor
  const commands: Command[] = !details || busy ? [] : [
    ...(showMerge && !mergeBlocked ? [{ id: 'merge-pull', title: 'Merge pull request…', run: () => openDialog('merge') }] : []),
    ...(canReview ? [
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
  }, [details, busy])
  const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => onNotice(done), () => window.prompt('Copy', text))
  const loadLabels = useCallback((search: string) => api.repoLabels(repo, search), [repo])
  const loadPeople = useCallback((search: string) => api.repoPeople(repo, search), [repo])
  async function sendComment() {
    if (await act(id => api.addComment(id, comment), 'Comment posted.')) { setComment(''); setComposing(false); setTab('timeline') }
  }

  /** Collapses the header once the content scrolls, and brings it back at the top. */
  function onScroll(panel: HTMLElement) {
    if (scrolled) { if (panel.scrollTop < 8) setScrolled(false); return }
    // Collapse only if the content still scrolls once the header gives its height back, or the header would flap.
    const spare = panel.scrollHeight - panel.clientHeight - (collapsible.current?.offsetHeight ?? 0)
    if (panel.scrollTop > 24 && spare > 24) setScrolled(true)
  }

  const tabs: { id: Tab; label: string }[] = [{ id: 'summary', label: 'Summary' }, { id: 'timeline', label: 'Timeline' }, ...(isPull ? [{ id: 'code' as const, label: 'Code' }] : [])]

  return <aside aria-label="Preview" className="relative flex h-full min-h-0 min-w-0 flex-col bg-background">
    <div data-collapsed={collapsed || undefined} className={cn('flex flex-col border-b pt-3 transition-[padding] duration-200', collapsed ? 'pb-3' : 'pb-2.5', pad)}>
      <div className="flex items-center gap-1">
        <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md bg-secondary px-2 text-xs text-subtle-foreground">
          <WorkKindIcon item={{ kind: subject.kind, state }} size={13} />#{number}
        </span>
        <span aria-hidden={!collapsed} title={details?.title ?? subject.title}
          className={cn('min-w-0 flex-1 truncate pl-1.5 text-[13px] font-semibold transition-opacity duration-200', collapsed ? 'opacity-100' : 'invisible opacity-0')}>
          {details?.title ?? subject.title}
        </span>
        {onToggleExpand && <IconButton label={expanded ? 'Collapse preview' : 'Expand preview'} onClick={onToggleExpand}>{expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</IconButton>}
        {onClose && <IconButton label="Close preview" title="Close (esc)" onClick={onClose}><PanelRightClose size={15} /></IconButton>}
      </div>

      {/* Rows fold to zero height; visibility hides them from focus once the fold ends. */}
      <div className={cn('grid transition-[grid-template-rows,opacity,visibility] duration-200', collapsed ? 'invisible grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]')}>
      {/* Padding sits inside the clipped box, so the fold reaches zero; the inset keeps room for focus rings. */}
      <div className="-mx-1 min-h-0 overflow-hidden px-1">
      <div ref={collapsible} className="flex flex-col gap-2.5 pt-2.5 pb-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <a href={subject.url} title="Open on GitHub (o)" onClick={event => { event.preventDefault(); onOpenLink(subject.url) }}
          className="group inline-flex min-w-0 items-center gap-1 text-[13px] text-foreground">
          <span className="truncate">{repo}</span>
          <span className="text-muted-foreground underline decoration-dotted underline-offset-2 group-hover:text-primary">#{number}</span>
          <ExternalLink size={12} className="shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
        </a>
        {/* Wraps: at the panel's narrowest the buttons of an open pull request do not fit one row. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
        {details && <Button variant="ghost" size="sm" aria-label={`${details.comments} comments`} title="Show the timeline" onClick={() => setTab('timeline')}>
          <MessageSquare size={14} />{details.comments}
        </Button>}
        {isPull && state === 'draft' && <Button disabled={!details || busy} title="Mark this pull request ready for review on GitHub"
          onClick={() => void act(api.markReady, 'Marked ready for review.')}>
          <GitPullRequest size={13} />Ready for review
        </Button>}
        {showMerge && <Button disabled={busy || !!mergeBlocked} aria-describedby={mergeBlocked ? 'merge-blocked' : undefined} onClick={() => openDialog('merge')}>
          <GitMerge size={13} />Merge
        </Button>}
        {canReview && <Popover>
          <PopoverTrigger asChild><Button disabled={busy}><CircleCheck size={13} />Review<ChevronDown size={13} /></Button></PopoverTrigger>
          <PopoverContent align="end" aria-label="Review" className="w-56 p-1">
            <MenuItem onClick={approve}><CircleCheck />Approve</MenuItem>
            <MenuItem onClick={() => openDialog('changes')}><FileDiff />Request changes…</MenuItem>
          </PopoverContent>
        </Popover>}
        {!isPull && info && <T3Actions item={info.item} checkoutPath={info.repo?.checkoutPath} data={data} pending={pending} onLaunch={onLaunch} />}
        {isPull && <Popover>
          <PopoverTrigger asChild><Button><GitBranch size={13} />Check out<ChevronDown size={13} /></Button></PopoverTrigger>
          <PopoverContent align="end" aria-label="Check out" className="w-64 p-1">
            <MenuItem onClick={() => copy(checkout, 'Command copied.')}><Copy />Copy <code className="font-mono text-[11.5px]">{checkout}</code></MenuItem>
            {pull && <MenuItem onClick={() => copy(pull.head, 'Branch name copied.')}><GitBranch />Copy branch name</MenuItem>}
            {info && <T3Actions item={info.item} checkoutPath={info.repo?.checkoutPath} data={data} pending={pending} onLaunch={onLaunch} asMenu />}
          </PopoverContent>
        </Popover>}
        {info && <SnoozeMenu info={info} open={snoozeOpen} onOpenChange={onSnoozeOpenChange}
          onSnooze={until => { onTriage({ type: 'snooze', until }); onSnoozeOpenChange(false) }}
          trigger={<IconButton label="Snooze" title="Snooze (s)" className={info.snoozed ? 'text-primary hover:text-primary' : undefined}><Moon size={15} /></IconButton>} />}
        <Popover>
          <PopoverTrigger asChild><IconButton label="More actions"><Ellipsis size={15} /></IconButton></PopoverTrigger>
          <PopoverContent align="end" className="w-56 p-1" aria-label="More actions">
            {info && <>
              <MenuItem onClick={() => onTriage({ type: 'pin', value: !info.pinned })}>{info.pinned ? <PinOff /> : <Pin />}{info.pinned ? 'Unpin' : 'Pin'}<kbd className="kbd">p</kbd></MenuItem>
              <MenuItem onClick={() => onTriage({ type: 'seen', value: info.unread })}>
                {info.unread ? <MailOpen /> : <Mail />}{info.unread ? 'Mark as read' : 'Mark as unread'}<kbd className="kbd">u</kbd>
              </MenuItem>
              <MenuItem onClick={() => onTriage({ type: 'archive', value: !info.archived })}>
                {info.archived ? <ArchiveRestore /> : <Archive />}{info.archived ? 'Move to inbox' : 'Archive'}<kbd className="kbd">e</kbd>
              </MenuItem>
            </>}
            <MenuItem onClick={() => copy(subject.url, 'Link copied.')}><Copy />Copy link</MenuItem>
            <MenuItem onClick={() => onOpenLink(subject.url)}><ExternalLink />Open on GitHub<kbd className="kbd">o</kbd></MenuItem>
            {openNow && <MenuItem disabled={busy} onClick={() => setOpen(false)}><CircleX />Close {kindName}</MenuItem>}
            {details?.state === 'closed' && <MenuItem disabled={busy} onClick={() => setOpen(true)}><CircleDot />Reopen {kindName}</MenuItem>}
          </PopoverContent>
        </Popover>
        </div>
      </div>
      {/* Shown as text: a disabled button takes no pointer, so it could not show the reason as a tooltip. */}
      {showMerge && mergeBlocked && <p id="merge-blocked" className="text-xs text-subtle-foreground">{mergeBlocked}</p>}

      <h2 className={cn('font-semibold wrap-anywhere', compact ? 'text-[15px] leading-[21px]' : 'text-[17px] leading-6')}>{details?.title ?? subject.title}</h2>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle-foreground">
        {author && <span className="flex items-center gap-1.5"><UserAvatar name={author} size={18} /><b className="font-semibold text-foreground">{author}</b></span>}
        {updatedAt && <span title={new Date(updatedAt).toLocaleString()}>· updated {relativeTime(updatedAt).toLowerCase()}</span>}
        {state !== 'open' && <WorkStatus item={{ kind: subject.kind, state }} />}
        {isPull && <button type="button" title="Copy the checkout command" onClick={() => copy(checkout, 'Command copied.')}
          className="ml-auto rounded font-mono text-[11.5px] hover:text-foreground">{checkout}</button>}
      </div>

      {pull && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-subtle-foreground">
        <span className="flex min-w-0 items-center gap-1.5" aria-label={`Merging ${pull.head} into ${pull.base}`}>
          <Layers size={13} aria-hidden="true" /><span className="truncate">{pull.base}</span><span aria-hidden="true">←</span><span className="truncate">{pull.head}</span>
        </span>
        <button type="button" onClick={() => setTab('code')} className="ml-auto flex items-center gap-1.5 font-sans text-xs hover:text-foreground">
          <FileDiff size={14} aria-hidden="true" /><span className="text-foreground">{pull.changedFiles} files</span>
          <span className="font-mono text-success">+{pull.additions.toLocaleString()}</span><span className="font-mono text-destructive">-{pull.deletions.toLocaleString()}</span>
        </button>
      </div>}
      </div>
      </div>
      </div>
    </div>

    <div className={cn('flex items-center gap-2 border-b py-2', pad)}>
      <div role="tablist" aria-label="Preview sections" className="flex rounded-lg bg-secondary p-0.5">
        {tabs.map(entry => <button key={entry.id} type="button" role="tab" id={`preview-tab-${entry.id}`} aria-selected={tab === entry.id} aria-controls="preview-panel"
          onClick={() => setTab(entry.id)}
          className="h-6 rounded-md px-2.5 text-xs font-medium text-subtle-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-sm">
          {entry.label}
        </button>)}
      </div>
      <span className="flex-1" />
      {pull && <ChecksMenu checks={pull.checks} onOpenLink={onOpenLink} />}
    </div>

    <div id="preview-panel" role="tabpanel" aria-labelledby={`preview-tab-${tab}`} onScroll={event => onScroll(event.currentTarget)} className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain py-4 pb-16', pad)}>
      {error && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2 text-xs text-destructive">
        <span className="min-w-0 flex-1">{error}</span>
        <Button size="sm" onClick={reload} disabled={loading}>Try again</Button>
      </div>}
      {loading && !details && !error && <p className="text-xs text-muted-foreground">Loading from GitHub…</p>}

      {tab === 'summary' && <>
        {details && <div className="flex flex-col gap-0.5">
          {pull ? <Field icon={UserPlus} label="Reviewers">
            {pull.reviewers.map(reviewer => <ReviewerAvatar key={reviewer.login} login={reviewer.login} state={reviewer.state} />)}
            <Picker<Person> label="Request a review" icon={UserPlus} load={loadPeople} name={person => person.login} lockOn disabled={busy}
              render={person => <><UserAvatar name={person.login} size={18} />{person.login}</>}
              isOn={person => pull.reviewers.some(reviewer => reviewer.login === person.login)}
              onToggle={(person, on) => { if (on) void act(id => api.requestReviewer(id, person.id), `Review requested from ${person.login}.`) }} />
          </Field> : <Field icon={UserPlus} label="Assignees">
            {details.assignees.length ? details.assignees.map(person => <span key={person.id} className="flex items-center gap-1.5 text-xs"><UserAvatar name={person.login} size={20} />{person.login}</span>)
              : <span className="text-xs text-muted-foreground">None</span>}
            <Picker<Person> label="Assign people" icon={UserPlus} load={loadPeople} name={person => person.login} disabled={busy}
              render={person => <><UserAvatar name={person.login} size={18} />{person.login}</>}
              isOn={person => details.assignees.some(assignee => assignee.id === person.id)}
              onToggle={(person, on) => void act(id => api.setAssignee(id, person.id, on), on ? `Assigned ${person.login}.` : `Unassigned ${person.login}.`)} />
          </Field>}
          <Field icon={Tag} label="Labels">
            {details.labels.length ? details.labels.map(label => <LabelChip key={label.id} label={label} />) : <span className="text-xs text-muted-foreground">None</span>}
            <Picker<Label> label="Edit labels" icon={Tag} load={loadLabels} name={label => label.name} disabled={busy}
              render={label => <><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: `#${label.color}` }} aria-hidden="true" /><span className="truncate">{label.name}</span></>}
              isOn={label => details.labels.some(entry => entry.id === label.id)}
              onToggle={(label, on) => void act(id => api.setLabel(id, label.id, on), on ? `Added ${label.name}.` : `Removed ${label.name}.`)} />
          </Field>
        </div>}
        <section className="flex flex-col gap-2">
          <button type="button" aria-expanded={descriptionOpen} onClick={() => setDescriptionOpen(open => !open)}
            className="flex items-center gap-1 self-start text-xs font-medium text-subtle-foreground hover:text-foreground">
            Description <ChevronDown size={14} className={cn('transition-transform', !descriptionOpen && '-rotate-90')} aria-hidden="true" />
          </button>
          {descriptionOpen && (body ? <Markdown text={body} repo={repo} onOpenLink={onOpenLink} /> : <p className="text-xs text-muted-foreground">No description.</p>)}
        </section>
      </>}
      {tab === 'timeline' && details && <Timeline events={details.timeline} repo={repo} onOpenLink={onOpenLink} />}
      {tab === 'code' && details?.pull && <Files details={details} onOpenLink={onOpenLink} />}
    </div>

    {composing ? <form aria-label="New comment" className={cn('flex flex-col gap-2 border-t bg-background py-3', pad)}
      onSubmit={event => { event.preventDefault(); void sendComment() }}>
      <textarea autoFocus aria-label="Comment" value={comment} onChange={event => setComment(event.target.value)} rows={4} placeholder="Leave a comment (Markdown)"
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void sendComment() }
          if (event.key === 'Escape') { event.stopPropagation(); setComposing(false) }
        }}
        className={textareaStyles} />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[11px] text-muted-foreground">Posts on GitHub as your GitHub CLI account</span>
        <Button variant="ghost" onClick={() => setComposing(false)}>Cancel</Button>
        <Button type="submit" variant="default" disabled={!comment.trim() || busy || !details}>{busy ? 'Posting…' : 'Comment'}</Button>
      </div>
    </form> : <IconButton label="Write a comment" disabled={!details} onClick={() => setComposing(true)}
      className="absolute right-4 bottom-4 size-10 rounded-full border bg-background shadow-md hover:bg-accent"><MessageSquare size={17} /></IconButton>}

    <AnimatePresence>
      {dialog === 'merge' && details && pull && <FormDialog key="merge" title="Merge pull request" submitLabel="Merge" busyLabel="Merging…" busy={busy} error={dialogError}
        onClose={() => setDialog(null)} onSave={fields => void submit(id => api.mergePull(id, fields.get('method') as MergeMethod), 'Pull request merged.')}>
        <p className="text-[13px] wrap-anywhere">
          Merge <b className="font-semibold">#{details.number} {details.title}</b> into <code className="font-mono text-xs">{pull.base}</code> on GitHub, as your GitHub CLI account?
        </p>
        <FormField label="Merge method">
          <NativeSelect name="method">{pull.mergeMethods.map(method => <option key={method} value={method}>{mergeMethodNames[method]}</option>)}</NativeSelect>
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
