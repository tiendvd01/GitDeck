import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { ArrowDown, ArrowUp, GitBranch, GitCommitHorizontal, RefreshCw } from 'lucide-react'
import { api, type FileDiff, type GitChange, type GitStatus } from '@/api'
import { Notice } from '@/components/shared/notice'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/button'
import { plural, relativeTime } from '@/lib/format'
import { ChangeDialog } from './change-dialog'
import { changeCount } from './use-git-status'

const operations: Record<NonNullable<GitStatus['operation']>, string> = {
  merge: 'Merge in progress',
  rebase: 'Rebase in progress',
  am: 'Applying patches',
  'cherry-pick': 'Cherry-pick in progress',
  revert: 'Revert in progress',
}

const kindLetters: Record<GitChange['kind'], string> = {
  modified: 'M', added: 'A', deleted: 'D', renamed: 'R', copied: 'C', untracked: 'U', conflicted: '!',
}
const kindTones: Record<GitChange['kind'], string> = {
  modified: 'text-warning', added: 'text-success', deleted: 'text-destructive', renamed: 'text-primary',
  copied: 'text-primary', untracked: 'text-success', conflicted: 'text-destructive',
}
const unavailable: Record<NonNullable<FileDiff['unavailable']>, string> = {
  binary: 'Binary file. GitDeck shows changes for text files only.',
  'too-large': 'This file is larger than 1 MB. Open it in your editor to see the changes.',
}
const areaLabels: Record<GitChange['area'], string> = {
  staged: 'Staged', unstaged: 'Changed', untracked: 'Untracked', conflicted: 'Conflict',
}

function Upstream({ status }: { status: GitStatus }) {
  if (!status.branch) return null
  if (!status.upstream) return <span className="text-muted-foreground">No upstream</span>
  const title = status.upstreamConfigured ? `Tracking ${status.upstream}` : `Compared with ${status.upstream}; the branch has no upstream set`
  if (!status.ahead && !status.behind) return <span className="text-muted-foreground" title={title}>Up to date with {status.upstream}</span>
  return <span className="flex items-center gap-1.5 tabular-nums" title={title}>
    {status.ahead > 0 && <span className="flex items-center" aria-label={`${plural(status.ahead, 'commit')} ahead`}><ArrowUp size={13} aria-hidden="true" />{status.ahead}</span>}
    {status.behind > 0 && <span className="flex items-center" aria-label={`${plural(status.behind, 'commit')} behind`}><ArrowDown size={13} aria-hidden="true" />{status.behind}</span>}
    <span className="text-muted-foreground">{status.upstream}</span>
  </span>
}

export function GitStatusPanel({ status, checking, onRefresh }: { status?: GitStatus; checking: boolean; onRefresh: () => void }) {
  const total = changeCount(status)
  const [opened, setOpened] = useState<GitChange | null>(null)
  return <div className="grid gap-2.5 rounded-lg border border-border-subtle bg-muted p-3 text-xs">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {!status ? <span className="text-muted-foreground">Reading Git status…</span> : <>
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          {status.branch ? <GitBranch size={14} aria-hidden="true" /> : <GitCommitHorizontal size={14} aria-hidden="true" />}
          <span className="truncate">{status.branch ?? (status.head ? `Detached at ${status.head.slice(0, 7)}` : 'No commits yet')}</span>
        </span>
        <Upstream status={status} />
        {status.operation && <Badge variant="warning">{operations[status.operation]}</Badge>}
      </>}
      <span className="ml-auto flex items-center gap-1 text-muted-foreground">
        {status && <span title={new Date(status.checkedAt).toLocaleString()}>Checked {relativeTime(status.checkedAt).toLowerCase()}</span>}
        <IconButton size="icon-sm" label="Refresh Git status" disabled={checking} onClick={onRefresh}><RefreshCw size={13} className={checking ? 'animate-spin' : undefined} /></IconButton>
      </span>
    </div>

    {status && <div className="flex flex-wrap items-center gap-1.5">
      {total === 0 && !status.hitLimit ? <Badge variant="success">Clean</Badge> : <>
        {status.conflicted > 0 && <Badge variant="danger">{status.conflicted} conflicted</Badge>}
        {status.staged > 0 && <Badge variant="success">{status.staged} staged</Badge>}
        {status.unstaged > 0 && <Badge variant="warning">{status.unstaged} changed</Badge>}
        {status.untracked > 0 && <Badge variant="neutral">{status.untracked} untracked</Badge>}
      </>}
      {status.added !== null && status.removed !== null && total > 0 && <span className="ml-1 tabular-nums">
        <span className="text-success">+{status.added.toLocaleString()}</span> <span className="text-destructive">−{status.removed.toLocaleString()}</span>
      </span>}
      {status.hitLimit && <span className="text-muted-foreground">More than 1,000 changes. Line counts are skipped; consider ignoring generated folders.</span>}
    </div>}

    {status && status.changes.length > 0 && <details className="group">
      <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
        {status.changes.length < total ? `Show first ${status.changes.length} of ${total} changes` : `Show ${plural(status.changes.length, 'change')}`}
      </summary>
      <ul className="mt-2 grid max-h-64 overflow-y-auto pr-1 font-mono text-[length:var(--code-font-size,11px)]">
        {status.changes.map((change, index) => <li key={`${change.area}:${change.path}:${index}`}>
          <button type="button" onClick={() => setOpened(change)}
            className="flex min-h-6 w-full min-w-0 items-center gap-2 rounded-md px-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span className={`w-3 shrink-0 text-center font-semibold ${kindTones[change.kind]}`} title={change.kind}>{kindLetters[change.kind]}</span>
            <span className="min-w-0 flex-1 truncate" title={change.oldPath ? `${change.oldPath} → ${change.path}` : change.path}>
              {change.oldPath && <span className="text-muted-foreground">{change.oldPath} → </span>}{change.path}
            </span>
            <span className="shrink-0 font-sans text-muted-foreground">{areaLabels[change.area]}</span>
          </button>
        </li>)}
      </ul>
    </details>}

    {status?.error && <Notice notice={{ message: status.error, error: true }} />}

    <AnimatePresence>
      {status && opened && <ChangeDialog title={opened.path} onClose={() => setOpened(null)}
        read={async () => {
          const diff = await api.gitFileDiff(status.repositoryId, opened)
          return { ...diff, message: diff.unavailable ? unavailable[diff.unavailable] : undefined }
        }} />}
    </AnimatePresence>
  </div>
}
