import { useState } from 'react'
import { FolderGit2, FolderPlus, Link2, RefreshCw, Trash, TriangleAlert } from 'lucide-react'
import { desktop, type GitStatus, type Repository } from '@/api'
import { EmptyState } from '@/components/shared/empty-state'
import { Notice } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { relativeTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { AiActionSettings } from './ai-action-settings'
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
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const repo = repositories.find(repo => repo.id === selectedId) ?? repositories[0]
  if (!repo) return <div className="mx-6 mb-6 overflow-y-auto rounded-lg border border-dashed">
    <EmptyState icon={FolderGit2} title="Add your first repository" description="Choose a local Git folder with a GitHub remote, or connect a repository by name.">
      <AddRepositoryButtons adding={adding} onAddFolder={onAddFolder} onConnect={() => onConnect()} />
    </EmptyState>
  </div>

  return <div className="flex min-h-0 flex-1 flex-col border-t @min-[520px]:flex-row">
    <nav aria-label="Repositories"
      className="flex max-h-36 min-h-0 shrink-0 flex-col border-b bg-sidebar/60 @min-[520px]:max-h-none @min-[520px]:w-[min(32%,13rem)] @min-[520px]:border-r @min-[520px]:border-b-0">
      <h2 className="section-label shrink-0 px-3 pt-3 pb-2">Repositories</h2>
      <ul className="min-h-0 space-y-px overflow-y-auto px-1.5 pb-2">
        {repositories.map(project => {
          const selected = project.id === repo.id
          return <li key={project.id}>
            <button type="button" title={project.slug} aria-current={selected ? 'true' : undefined} onClick={() => setSelectedId(project.id)}
              className={cn('flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                selected && 'bg-selection font-medium hover:bg-selection')}>
              <FolderGit2 size={15} className={selected ? 'shrink-0 text-primary' : 'shrink-0 text-subtle-foreground'} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{project.slug}</span>
              {project.syncError && <TriangleAlert size={13} className="shrink-0 text-warning" role="img" aria-label="Sync failed" />}
            </button>
          </li>
        })}
      </ul>
    </nav>

    <section key={repo.id} aria-label={repo.slug} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid max-w-[760px] gap-5 px-6 pt-5 pb-8">
        <h2 className="wrap-anywhere text-base font-semibold">{repo.slug}</h2>
        <section className="grid gap-2">
          <h3 className="text-[13px] font-semibold">Connection</h3>
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border px-3 py-2.5">
            <div className="min-w-0 flex-1 basis-28">
              <p className="wrap-anywhere text-[13px] font-medium">{repo.host}</p>
              <p className="mt-0.5 text-xs text-subtle-foreground">
                {repo.lastSyncedAt ? `Synced ${relativeTime(repo.lastSyncedAt).toLowerCase()}` : 'Waiting for first sync'}
                {repo.hasToken && ' · saved token'}
              </p>
            </div>
            <Button size="sm" disabled={syncing} onClick={() => onSync(repo.id)}><RefreshCw size={12} aria-hidden="true" />Sync</Button>
            <Button size="sm" onClick={() => onConnect(repo)}>Connection…</Button>
          </div>
          {repo.syncError && <Notice notice={{ message: repo.syncError, error: true }} />}
        </section>
        <section className="grid gap-2">
          <h3 className="text-[13px] font-semibold">Local checkout</h3>
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border px-3 py-2.5">
            <div className="min-w-0 flex-1 basis-36 text-xs text-muted-foreground">
              {repo.checkoutPath
                ? <p className="font-mono text-[length:var(--code-font-size,11px)] wrap-anywhere">{repo.checkoutPath}</p>
                : <p>Link this repository to a local Git folder.</p>}
            </div>
            <Button size="sm" onClick={() => onCheckout(repo)}>{repo.checkoutPath ? 'Change…' : 'Link checkout…'}</Button>
            {repo.checkoutPath && <Button variant="link" size="inline" className="text-xs" onClick={() => onCheckout(repo, true)}>Unlink</Button>}
          </div>
          {repo.checkoutPath && <GitStatusPanel status={gitStatuses[repo.id]} checking={!!gitChecking[repo.id]} onRefresh={() => onRefreshGit(repo.id)} />}
        </section>
        <section className="grid gap-2">
          <h3 className="text-[13px] font-semibold">AI actions</h3>
          {desktop ? <AiActionSettings repoId={repo.id} />
            : <p className="text-xs text-muted-foreground">Available in the desktop app.</p>}
        </section>
        <div className="border-t pt-3">
          <Button size="sm" className="text-destructive" onClick={() => onRemove(repo)}>
            <Trash size={12} aria-hidden="true" />Remove repository…
          </Button>
        </div>
      </div>
    </section>
  </div>
}
