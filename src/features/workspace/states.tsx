import { Columns3, RefreshCw, TriangleAlert } from 'lucide-react'
import type { GitHubCliStatus, Repository } from '@/api'
import { Button } from '@/components/ui/button'
import { AddRepositoryButtons } from '@/features/repositories/repositories'

/** Shown under the toolbar while a repository fails to sync. The list keeps its cached items. */
export function SyncBanner({ failed, syncing, onRetry, onOpenRepositories }: {
  failed: Repository[]
  syncing: boolean
  onRetry: () => void
  onOpenRepositories: () => void
}) {
  const [first] = failed
  return <div role="alert" className="flex shrink-0 items-center gap-2.5 border-b border-warning/30 bg-warning/10 py-1.5 pr-3 pl-[18px] text-xs">
    <TriangleAlert size={14} className="shrink-0 text-warning" aria-hidden="true" />
    <span className="min-w-0 flex-1 truncate" title={failed.map(repo => `${repo.slug}: ${repo.syncError}`).join('\n')}>
      <b className="font-semibold">{failed.length > 1 ? `${failed.length} repositories did not sync.` : `${first.slug} did not sync.`}</b>
      {' '}<span className="text-subtle-foreground">{failed.length > 1 ? 'Showing cached items.' : `${first.syncError} Showing cached items.`}</span>
    </span>
    <Button size="sm" disabled={syncing} onClick={onRetry}><RefreshCw size={12} className={syncing ? 'animate-spin' : undefined} /> Retry</Button>
    <Button size="sm" onClick={onOpenRepositories}>Repositories…</Button>
  </div>
}

/** First run: no repository yet. */
export function Welcome({ cli, adding, onAddFolder, onConnect, onOpenGitHub }: {
  cli: GitHubCliStatus | null
  adding: boolean
  onAddFolder: () => void
  onConnect: () => void
  onOpenGitHub: () => void
}) {
  const steps = ['Add a repository', 'Sync its issues and pull requests', 'Archive, snooze and pin as you go']
  return <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-background p-8">
    <div className="flex w-full max-w-[440px] flex-col items-center text-center">
      <span className="mb-5 grid size-12 place-items-center rounded-xl bg-primary-solid text-primary-foreground shadow-sm"><Columns3 size={24} aria-hidden="true" /></span>
      <h2 className="text-[22px] font-semibold tracking-[-0.01em]">Welcome to GitDeck</h2>
      <p className="mt-2 text-[13px] leading-[19px] text-subtle-foreground">Issues and pull requests from every repository you work in, in one inbox and one board.</p>
      <div className="mt-6"><AddRepositoryButtons size="lg" adding={adding} onAddFolder={onAddFolder} onConnect={onConnect} /></div>
      <p className="mt-4 text-xs text-muted-foreground">
        {cli?.login ? <>Signed in to the GitHub CLI as <b className="font-semibold text-foreground">{cli.login}</b>.</>
          : <>Sign in with <code className="rounded-sm bg-secondary px-1 font-mono text-foreground">gh auth login</code> to use your GitHub account. <Button variant="link" size="inline" className="text-xs" onClick={onOpenGitHub}>GitHub settings</Button></>}
      </p>
      <ol className="mt-8 flex w-full flex-col gap-1.5 border-t pt-5 text-left text-xs text-subtle-foreground">
        {steps.map((step, index) => <li key={step} className="flex items-center gap-2.5">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-foreground">{index + 1}</span>{step}
        </li>)}
      </ol>
    </div>
  </div>
}
