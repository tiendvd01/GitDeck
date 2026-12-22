import { useState } from 'react'
import { FolderGit2, FolderPlus, GitBranch, Link2, RefreshCw, Sparkles, Trash } from 'lucide-react'
import { desktop, type GitStatus, type Repository } from '@/api'
import { EmptyState } from '@/components/shared/empty-state'
import { Notice } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { relativeTime } from '@/lib/format'
import { RepositoryAiActionsDialog } from './ai-actions-dialog'
import { GitStatusPanel } from './git-status'

export function AddRepositoryButtons({ onAddFolder, onConnect, adding, size = 'default' }: {
  onAddFolder: () => void
  onConnect: () => void
  adding: boolean
  size?: 'default' | 'lg'
}) {
  return <div className="flex flex-wrap items-center gap-2">
    <Button size={size} onClick={onConnect}><Link2 size={13} /> Connect by name</Button>
    <Button size={size} variant="default" disabled={adding} onClick={onAddFolder}><FolderPlus size={13} /> {adding ? 'Adding…' : 'Add folder'}</Button>
  </div>
}

/** Settings › Repositories: each connected repository, its sync, its connection and its local checkout. */
export function Repositories({ repositories, gitStatuses, gitChecking, onRefreshGit, syncing, adding, onAddFolder, onConnect, onSync, onCheckout, onRemove }: {
  repositories: Repository[]
  gitStatuses: Record<number, GitStatus>
  gitChecking: Record<number, boolean>
  onRefreshGit: (repoId: number) => void
  syncing: boolean
  adding: boolean
  onAddFolder: () => void
  onConnect: (repo?: Repository) => void
  onSync: (repoId: number) => void
  onCheckout: (repo: Repository, unlink?: boolean) => void
  onRemove: (repo: Repository) => void
}) {
  const [aiActionsRepoId, setAiActionsRepoId] = useState<number | null>(null)
  const aiActionsRepo = repositories.find(repo => repo.id === aiActionsRepoId)
  if (!repositories.length) return <div className="mt-6 rounded-lg border border-dashed">
    <EmptyState icon={FolderGit2} title="Add your first project" description="Choose a local Git folder with a GitHub remote, or connect a repository by name.">
      <AddRepositoryButtons adding={adding} onAddFolder={onAddFolder} onConnect={() => onConnect()} />
    </EmptyState>
  </div>

  return <div className="mt-[26px]">
    {repositories.map(repo => <section key={repo.id} aria-label={repo.slug} className="flex flex-col gap-3 border-t border-border-subtle py-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-subtle-foreground"><FolderGit2 size={16} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[13px] font-semibold">{repo.slug}</h2>
          <p className="mt-0.5 text-xs text-subtle-foreground">
            {repo.lastSyncedAt ? `Synced ${relativeTime(repo.lastSyncedAt).toLowerCase()}` : 'Waiting for first sync'}
            {repo.hasToken && ' · saved token'}
          </p>
        </div>
        <Button size="sm" disabled={syncing} onClick={() => onSync(repo.id)}><RefreshCw size={12} /> Sync</Button>
        <Button size="sm" onClick={() => onConnect(repo)}>Connection…</Button>
        <Button size="sm" disabled={!desktop} onClick={() => setAiActionsRepoId(repo.id)}><Sparkles size={12} aria-hidden="true" /> AI actions…</Button>
        <Button size="sm" className="text-destructive" onClick={() => onRemove(repo)}><Trash size={12} /> Remove repository…</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 pl-11">
        <GitBranch size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-32 flex-1">
          <div className="text-xs font-medium">Local checkout</div>
          <p className="font-mono text-[length:var(--code-font-size,11px)] wrap-anywhere text-muted-foreground">{repo.checkoutPath || <span className="font-sans">Link the matching Git folder to start T3 sessions.</span>}</p>
        </div>
        <Button size="sm" onClick={() => onCheckout(repo)}>{repo.checkoutPath ? 'Change…' : 'Link checkout…'}</Button>
        {repo.checkoutPath && <Button variant="link" size="inline" className="text-xs" onClick={() => onCheckout(repo, true)}>Unlink</Button>}
      </div>
      {repo.checkoutPath && <div className="pl-11"><GitStatusPanel status={gitStatuses[repo.id]} checking={!!gitChecking[repo.id]} onRefresh={() => onRefreshGit(repo.id)} /></div>}
      {repo.syncError && <div className="pl-11"><Notice notice={{ message: repo.syncError, error: true }} /></div>}
    </section>)}
    {aiActionsRepo && <RepositoryAiActionsDialog key={aiActionsRepo.id} repo={aiActionsRepo} onClose={() => setAiActionsRepoId(null)} />}
  </div>
}
