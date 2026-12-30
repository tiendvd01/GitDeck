import type { ReactNode } from 'react'
import * as ContextMenu from '@radix-ui/react-context-menu'
import { Bookmark, ChartGantt, Check, FolderGit2, FolderPlus, KanbanSquare, PanelLeftClose, PanelLeftOpen, Pencil, RefreshCw, Trash, X, type LucideIcon } from 'lucide-react'
import type { GitStatus, Repository } from '@/api'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/button'
import { changeCount } from '@/features/repositories/use-git-status'
import type { SavedView } from '@/features/work-items/saved-views'
import { inboxViews, type InboxView } from '@/features/work-items/triage'
import { initials, UserAvatar } from '@/features/work-items/work-item-meta'
import { plural, relativeTime, repoName } from '@/lib/format'
import { keys, overlayTitleBar } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { PaneResizer, SIDEBAR } from './pane-resizer'
import { GitHubAccountMenu, type GitHubAccountList } from './github-account-menu'

export type Mode = 'list' | 'board'
export type ViewCount = { total: number; unread: number }

function SidebarItem({ icon: Icon, label, letters, selected, onClick, title, unread, collapsed, children, toggle }: {
  icon: LucideIcon
  label: string
  /** Shown in place of the icon in the collapsed sidebar, where items with the same icon look alike. */
  letters?: string
  selected: boolean
  onClick: () => void
  title?: string
  /** Unread notifications: a pill before the children, or a dot on the icon in the collapsed sidebar. */
  unread?: number
  collapsed: boolean
  children?: ReactNode
  toggle?: boolean
}) {
  const notifications = unread ? plural(unread, 'unread notification') : undefined
  return <button type="button" aria-current={!toggle && selected ? 'page' : undefined} aria-pressed={toggle ? selected : undefined}
    title={collapsed ? [title ?? label, notifications].filter(Boolean).join(' · ') : title} onClick={onClick}
    className={cn('group relative flex h-7 w-full shrink-0 items-center gap-2 rounded-[10px] px-2 text-left text-[13px] text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
      collapsed && 'w-7 justify-center px-0', selected && 'bg-selection font-medium hover:bg-selection')}>
    {collapsed && letters ? <span aria-hidden="true" className={cn('text-[11px] font-semibold', selected ? 'text-foreground' : 'text-subtle-foreground')}>{letters}</span>
      : <Icon size={16} strokeWidth={1.8} aria-hidden="true" className={selected ? 'text-primary' : 'text-subtle-foreground'} />}
    <span className={collapsed ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
    {notifications && (collapsed ? <span role="img" aria-label={notifications} className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
      : <Badge variant="count" aria-label={notifications} title={notifications}>{unread}</Badge>)}
    {!collapsed && children}
  </button>
}

/** How many items a row stands for. The numbers share a column, also when there is none, so the pills and dots before them line up. */
function Total({ count, className }: { count?: number; className?: string }) {
  return <span className={cn('min-w-[3ch] shrink-0 text-right text-xs text-muted-foreground tabular-nums group-aria-pressed:text-foreground group-aria-[current=page]:text-foreground', className)}>{count || ''}</span>
}

function GitHint({ status }: { status?: GitStatus }) {
  if (!status) return null
  const changes = changeCount(status)
  if (!changes && !status.conflicted) return null
  const label = [status.branch ?? 'Detached HEAD', plural(changes, 'uncommitted change'),
    status.ahead ? `${status.ahead} ahead` : '', status.behind ? `${status.behind} behind` : ''].filter(Boolean).join(' · ')
  return <span className={cn('size-1.5 shrink-0 rounded-full', status.conflicted > 0 ? 'bg-destructive' : 'bg-warning')} title={label} role="img" aria-label={label} />
}

export function WorkspaceSidebar({ view, onView, savedViews, onSavedView, board, onBoard, counts, repositories, repoCounts, gitStatuses,
  selectedRepositories, onToggleRepository, onClearRepositories,
  onAddFolder, onRemoveRepository, login, syncing, updated, onSettings, onAccountSettings, onSwitchAccount, onAccountsChanged, accountList, accountBusy, collapsed, width, onResize }: {
  view: InboxView
  onView: (view: InboxView) => void
  /** Each saved view with the number of items it lists; `selected` while the filters are exactly its own. */
  savedViews: { view: SavedView; count: number; selected: boolean }[]
  onSavedView: (view: SavedView, action: 'select' | 'rename' | 'delete') => void
  /** The chosen GitHub project: selected while it is shown, as a board or a timeline. */
  board: { selected: boolean; layout: 'board' | 'timeline'; title: string | null }
  onBoard: (layout: 'board' | 'timeline') => void
  counts: Record<InboxView, ViewCount>
  repositories: Repository[]
  repoCounts: Map<number, number>
  gitStatuses: Record<number, GitStatus>
  selectedRepositories: ReadonlySet<number>
  onToggleRepository: (slug: string) => void
  onClearRepositories: () => void
  onAddFolder: () => void
  onRemoveRepository: (repo: Repository) => void
  login: string | null
  syncing: boolean
  updated?: string | null
  onSettings: () => void
  onAccountSettings: () => void
  onSwitchAccount: (login: string) => void
  onAccountsChanged: (removed?: string) => void
  accountList: GitHubAccountList
  accountBusy: boolean
  collapsed: boolean
  width: number
  onResize: (width: number, commit?: boolean) => number
}) {
  const sync = syncing ? 'Syncing…' : updated ? `synced ${relativeTime(updated).toLowerCase()}` : 'not synced yet'
  const savedShown = savedViews.some(entry => entry.selected)
  const slugs = repositories.map(repo => repo.slug)
  const clearRepositories = selectedRepositories.size > 0 && <IconButton size="icon-sm" label="Clear repository filter"
    title="Show all repositories" onClick={onClearRepositories}><X size={13} /></IconButton>
  return <div className="relative flex w-(--workspace-sidebar-width) shrink-0">
    <nav id="workspace-sidebar" aria-label="Sidebar" className="glass flex min-w-0 flex-1 flex-col overflow-hidden rounded-pane px-2 pb-2">
      {/* On macOS the traffic lights take the left of this row, so the name starts after them. */}
      <div data-tauri-drag-region className="mb-1.5 flex h-9 shrink-0 items-center overflow-hidden">
        {(!collapsed || !overlayTitleBar) && <span data-tauri-drag-region className="flex items-center gap-2 text-[13px] font-semibold">
          <img src="/icon.png" alt="" className={cn('pointer-events-none size-5 shrink-0 select-none', collapsed ? 'ml-1' : overlayTitleBar ? 'ml-[74px]' : 'ml-2')} draggable={false} />{!collapsed && 'GitDeck'}
        </span>}
      </div>
      {/* Collapsed, the sidebar is as wide as its icons: a scrollbar would cut them and their unread dots. */}
      <div className={cn('-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1', collapsed && 'items-center [&::-webkit-scrollbar]:hidden')}>
        {!collapsed && <div className="section-label px-2 pt-0.5 pb-1.5">Inbox</div>}
        <div className="flex flex-col gap-px">
          {(Object.keys(inboxViews) as InboxView[]).map(key => {
            const entry = inboxViews[key]
            const needsLogin = (key === 'assigned' || key === 'created' || key === 'reviews') && !login
            return <SidebarItem key={key} icon={entry.icon} label={entry.title} collapsed={collapsed} selected={!board.selected && !savedShown && view === key} onClick={() => onView(key)}
              title={needsLogin ? 'Sign in with the GitHub CLI to use this view' : entry.description} unread={counts[key].unread}>
              <Total count={key === 'notifications' ? 0 : counts[key].total} />
            </SidebarItem>
          })}
        </div>

        {savedViews.length > 0 && <>
          {!collapsed && <div className="section-label px-2 pt-4 pb-1.5">Saved</div>}
          <div className={cn('flex flex-col gap-px', collapsed && 'mt-2 border-t pt-2')}>
            {savedViews.map(({ view: saved, count, selected }) => <div key={saved.name} className="group/saved relative">
              <SidebarItem icon={Bookmark} label={saved.name} collapsed={collapsed} selected={!board.selected && selected} onClick={() => onSavedView(saved, 'select')} title={saved.name}>
                {/* On hover and on focus the count gives its place to the two buttons laid over the row. */}
                <Total count={count} className="group-focus-within/saved:invisible group-focus-within/saved:w-11 group-hover/saved:invisible group-hover/saved:w-11" />
              </SidebarItem>
              {/* Not hidden, only transparent: the buttons stay in the Tab order and show once one of them has focus. */}
              {!collapsed && <div className="absolute inset-y-0 right-1 flex items-center opacity-0 group-focus-within/saved:opacity-100 group-hover/saved:opacity-100">
                <IconButton size="icon-sm" className="text-foreground" label={`Rename ${saved.name}`} onClick={() => onSavedView(saved, 'rename')}><Pencil size={13} /></IconButton>
                <IconButton size="icon-sm" className="text-foreground" label={`Delete ${saved.name}`} onClick={() => onSavedView(saved, 'delete')}><Trash size={13} /></IconButton>
              </div>}
            </div>)}
          </div>
        </>}

        {!collapsed && <div className="section-label shrink-0 truncate px-2 pt-4 pb-1.5" title={board.title ?? undefined}>{board.title ?? 'GitHub project'}</div>}
        <div className={cn('flex flex-col gap-px', collapsed && 'mt-2 border-t pt-2')}>
          <SidebarItem icon={KanbanSquare} label="Board" collapsed={collapsed} selected={board.selected && board.layout === 'board'} onClick={() => onBoard('board')}
            title={`GitHub project board (${keys('⌘', '2')})`} />
          {/* Without a project there is nothing to place on a timeline yet. */}
          {board.title && <SidebarItem icon={ChartGantt} label="Timeline" collapsed={collapsed} selected={board.selected && board.layout === 'timeline'} onClick={() => onBoard('timeline')}
            title="GitHub project timeline" />}
        </div>

        {!collapsed && <div className="section-label flex items-center px-2 pt-4 pb-1">
          Repositories
          <div className="-mr-1 ml-auto flex items-center">
            {clearRepositories}
            <IconButton size="icon-sm" label="Add folder" onClick={onAddFolder}><FolderPlus size={13} /></IconButton>
          </div>
        </div>}
        <div className={cn('flex flex-col gap-px', collapsed && 'mt-2 border-t pt-2')}>
          {collapsed && clearRepositories}
          {/* Not modal: the menu would still block the window when the dialog of its item opens, and the dialog would leave it so on closing. */}
          {repositories.map(repo => <ContextMenu.Root key={repo.id} modal={false}>
            <ContextMenu.Trigger asChild>
              <div>
                <SidebarItem icon={FolderGit2} label={repoName(repo.slug, slugs)} letters={initials(repoName(repo.slug, slugs), 2)} collapsed={collapsed} toggle
                  title={repo.syncError ? `${repo.slug}: ${repo.syncError}` : repo.slug}
                  selected={selectedRepositories.has(repo.id)} onClick={() => onToggleRepository(repo.slug)}>
                  <GitHint status={gitStatuses[repo.id]} />
                  {repo.syncError && <span className="size-1.5 shrink-0 rounded-full bg-destructive" role="img" aria-label="Sync error" />}
                  {selectedRepositories.has(repo.id) && <Check size={13} aria-hidden="true" className="shrink-0 text-primary" />}
                  <Total count={repoCounts.get(repo.id)} />
                </SidebarItem>
              </div>
            </ContextMenu.Trigger>
            <ContextMenu.Portal>
              <ContextMenu.Content aria-label={repo.slug} className="glass-float z-40 min-w-44 rounded-float p-1 text-popover-foreground">
                <ContextMenu.Item className="flex h-7 cursor-default items-center gap-2 rounded-md px-2 text-[13px] text-destructive outline-none data-highlighted:bg-accent"
                  onSelect={() => onRemoveRepository(repo)}>
                  <Trash size={14} aria-hidden="true" /> Remove repository…
                </ContextMenu.Item>
              </ContextMenu.Content>
            </ContextMenu.Portal>
          </ContextMenu.Root>)}
          {(collapsed || !repositories.length) && <SidebarItem icon={FolderPlus} label="Add folder" collapsed={collapsed} selected={false} onClick={onAddFolder} />}
        </div>
      </div>
      <div className={cn('mt-2 flex shrink-0 items-center border-t pt-2', collapsed && 'justify-center')}>
        <GitHubAccountMenu login={login} accountList={accountList} busy={accountBusy} onSwitch={onSwitchAccount}
          onAccountsChanged={onAccountsChanged} onSettings={onSettings} onAccountSettings={onAccountSettings}>
          <button type="button" aria-label={login ? `Switch GitHub account, current account @${login}` : 'GitHub accounts'}
            className={cn('flex min-w-0 items-center gap-2 rounded-md text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent',
              collapsed ? 'size-7 justify-center' : 'flex-1 px-1.5 py-1')}>
            <UserAvatar name={login ?? '?'} size={26} />
            {!collapsed && <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{login ?? 'Not signed in'}</span>
                <span className="block truncate text-[11px] text-muted-foreground">GitHub · {sync}</span>
              </span>
            </>}
          </button>
        </GitHubAccountMenu>
      </div>
    </nav>
    {/* Beside the glass, not in it: the system draws its material as wide as what sticks out of the element. */}
    {!collapsed && <PaneResizer size={SIDEBAR} label="Resize sidebar" width={width} onResize={onResize} />}
  </div>
}

export function WorkspaceToolbar({ title, subtitle, actions, tools, syncing, canSync, updated, onSync,
  sidebarExpanded, onToggleSidebar }: {
  title: string
  subtitle: string
  actions?: ReactNode
  /** Icon buttons that share the capsule of Sync. */
  tools?: ReactNode
  syncing: boolean
  canSync: boolean
  updated?: string | null
  onSync: () => void
  sidebarExpanded: boolean
  onToggleSidebar: () => void
}) {
  const sidebarLabel = sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'
  const SidebarIcon = sidebarExpanded ? PanelLeftClose : PanelLeftOpen
  return <header data-tauri-drag-region className="flex h-9 shrink-0 items-center gap-2">
    <IconButton className="bead size-8" label={sidebarLabel} title={`${sidebarLabel} (${keys('⌘', 'B')})`}
      aria-expanded={sidebarExpanded} aria-controls="workspace-sidebar" onClick={onToggleSidebar}>
      <SidebarIcon size={15} aria-hidden="true" />
    </IconButton>
    <div data-tauri-drag-region className="min-w-0 flex-1">
      <h1 data-tauri-drag-region className="truncate text-sm leading-[18px] font-semibold">{title}</h1>
      <div data-tauri-drag-region className="mt-px truncate text-[11px] text-muted-foreground" aria-live="polite">{subtitle}</div>
    </div>
    {actions}
    <div className="bead flex h-8 shrink-0 items-center rounded-full p-0.5">
      {tools}
      <IconButton label="Sync now" title={updated ? `Sync now (${keys('⌘', 'R')}) · last synced ${relativeTime(updated).toLowerCase()}` : `Sync now (${keys('⌘', 'R')})`}
        disabled={syncing || !canSync} onClick={onSync}>
        <RefreshCw size={15} className={syncing ? 'animate-spin' : undefined} />
      </IconButton>
    </div>
  </header>
}
