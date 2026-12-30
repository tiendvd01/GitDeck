import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CircleCheckBig, Search, UserRound, RefreshCw } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { api, desktop, type Dashboard, type GitHubCliStatus, type ItemTriage, type NotifiedThread, type ProjectCard, type Repository, type WorkItem } from '@/api'
import { EmptyState } from '@/components/shared/empty-state'
import { FormDialog } from '@/components/shared/form-dialog'
import { Notice, type NoticeData } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { ConnectionDialog } from '@/features/repositories/connection-dialog'
import { useGitStatus } from '@/features/repositories/use-git-status'
import { Settings, pages as settingsPages, type SettingsPage } from '@/features/settings/settings'
import { activeFilterCount, FilterBar, SavedViewDialog } from '@/features/work-items/filters'
import { filterQuery, githubSearchUrl, parseFilterQuery } from '@/features/work-items/github-search'
import { Inspector, type PreviewSubject, type TriageAction } from '@/features/work-items/inspector'
import { WorkList, type ListTriage } from '@/features/work-items/list'
import { OpenProject, ProjectBoardControls, ProjectBoardView, useProjectBoard } from '@/features/work-items/project-board'
import type { ItemInProject } from '@/features/work-items/project-fields'
import { planItems } from '@/features/work-items/project-plan'
import { todayOf } from '@/features/work-items/project-timeline'
import { isSavedViewShown, resolveRepositoryIds, savedViewNameProblem, savedViewState, toSavedView, useSavedViews, type SavedView } from '@/features/work-items/saved-views'
import { defaultFilters, describe, filtersForView, groupItems, inboxViews, inView, isOpen, isOpenOnly, matchesFilters, shownItems, usesAssignee, usesStatus, type HeldRow, type InboxView, type ItemInfo, type WorkFilters } from '@/features/work-items/triage'
import { CommandPalette, type Command } from '@/features/workspace/command-palette'
import type { GitHubAccountList } from '@/features/workspace/github-account-menu'
import { WorkspaceSidebar, WorkspaceToolbar, type Mode, type ViewCount } from '@/features/workspace/layout'
import { DETAIL, PaneResizer, SIDEBAR, usePaneWidth } from '@/features/workspace/pane-resizer'
import { SyncBanner, Welcome } from '@/features/workspace/states'
import { errorText, plural, repoName } from '@/lib/format'
import { handleZoomKey } from '@/lib/display'
import { isMac, isTyping, keys, overlayTitleBar } from '@/lib/platform'
import { syncDue } from '@/lib/sync-schedule'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'

type Modal = { type: 'connect'; repo?: Repository }
  | { type: 'remove-repository'; repo: Repository }
  | { type: 'save-view'; rename?: string }

type Layout = { mode: Mode; view: InboxView; sidebar: boolean; collapsed: string[]; repositorySlugs: string[] }

const empty: Dashboard = { repositories: [], items: [], runs: [], pendingRuns: [], triage: [], notifications: [] }
const layoutKey = 'gitdeck.layout'
const defaultLayout: Layout = { mode: 'list', view: 'all', sidebar: true, collapsed: [], repositorySlugs: [] }
const allRepositories: ReadonlySet<number> = new Set()
const goKeys: Record<string, InboxView> = { a: 'all', m: 'assigned', c: 'created', r: 'reviews', p: 'pulls', i: 'issues', n: 'notifications', s: 'snoozed', e: 'archived' }
const openDialog = '[data-slot=dialog-content],[data-slot=sheet-content]'
/** The banner under the toolbar and Settings › Repositories name a repository that did not sync; the other pages need a notice. */
const showsSyncErrors = (page: SettingsPage | null) => !page || page === 'repositories'

// Drop data left by earlier builds: the sample board and the list column's width.
for (const key of ['gitdeck.demo-board', 'gitdeck.show-demo', 'gitdeck.list-width']) localStorage.removeItem(key)

function loadLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(layoutKey) || 'null') as Partial<Layout> | null
    return {
      mode: saved?.mode === 'board' ? 'board' : 'list',
      view: saved?.view && saved.view in inboxViews ? saved.view : 'all',
      sidebar: saved?.sidebar ?? true,
      collapsed: Array.isArray(saved?.collapsed) ? saved.collapsed.filter(entry => typeof entry === 'string') : [],
      repositorySlugs: Array.isArray(saved?.repositorySlugs)
        ? saved.repositorySlugs.filter(slug => typeof slug === 'string' && !!slug)
        : [],
    }
  } catch {
    return defaultLayout
  }
}

export function App() {
  const [data, setData] = useState<Dashboard>(empty)
  const [isLoaded, setLoaded] = useState(!desktop)
  const appearance = useTheme()
  const [sidebarWidth, setSidebarWidth] = usePaneWidth(SIDEBAR)
  const [detailWidth, setDetailWidth] = usePaneWidth(DETAIL)
  const [layout, setLayoutState] = useState(loadLayout)
  const [cli, setCli] = useState<GitHubCliStatus | null>(null)
  const [checkingCli, setCheckingCli] = useState(false)
  const [accountList, setAccountList] = useState<GitHubAccountList>({ accounts: null, error: null })
  const accountCheck = useRef(0)
  const [cliRepositories, setCliRepositories] = useState<string[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [held, setHeld] = useState<HeldRow | null>(null)
  /** Whether the detail panel shows the selection; it is not saved, as the selection is not. */
  const [panelOpen, setPanelOpen] = useState(false)
  /** A board card that is not a synced item: the preview reads it from GitHub. */
  const [external, setExternal] = useState<PreviewSubject | null>(null)
  /** The activity the selected item was opened for: the detail panel goes to its comment. */
  const [activity, setActivity] = useState<NotifiedThread | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  /** Merge, review, close and reopen, as far as the item shown in the detail panel allows them; the panel reports them. */
  const [itemCommands, setItemCommands] = useState<Command[]>([])
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [requestedFilters, setFilters] = useState<WorkFilters>(defaultFilters)
  const [savedViews, updateSavedViews] = useSavedViews()
  const [modal, setModal] = useState<Modal | null>(null)
  /** `sync` marks what a sync said, of the whole run or of one repository that failed: the next sync takes it back. */
  const [notice, setNotice] = useState<NoticeData & { sync?: 'run' | 'repository' } | null>(null)
  const [isSyncing, setSyncing] = useState(false)
  const [isBackgroundSyncing, setBackgroundSyncing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [addingFolder, setAddingFolder] = useState(false)
  const [now, setNow] = useState(() => new Date().toISOString())
  const reduceMotion = useReducedMotion()
  const git = useGitStatus(data.repositories)
  const search = useRef<HTMLInputElement>(null)
  const detailPanel = useRef<HTMLElement>(null)
  const settingsPageRef = useRef(settingsPage)
  settingsPageRef.current = settingsPage
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const syncQueue = useRef<Promise<void> | null>(null)
  const foregroundSyncs = useRef(0)
  const dashboardVersion = useRef(0)
  const syncStarted = useRef(false)
  /** When the last sync of any kind ended; the background schedule counts from it. */
  const lastSyncAt = useRef(0)
  /** Items the user marked unread while open; they stay unread until another item is opened. */
  const keepUnread = useRef(new Set<number>())
  const markingRead = useRef(new Map<number, Promise<ItemTriage>>())
  const goPending = useRef(0)
  /** Items checked in the list for a batch action. */
  const [checked, setChecked] = useState<Set<number>>(() => new Set())
  /** Puts back the last archive or snooze; ⌘Z and the notice's Undo button both spend it. */
  const undoLast = useRef<(() => void) | null>(null)
  const lastCommand = useRef({ id: '', source: '', at: 0 })
  const { mode, view } = layout

  const setLayout = useCallback((next: Partial<Layout> | ((current: Layout) => Partial<Layout>)) => {
    setLayoutState(current => {
      const value = { ...current, ...(typeof next === 'function' ? next(current) : next) }
      localStorage.setItem(layoutKey, JSON.stringify(value))
      return value
    })
  }, [])

  const login = cli?.login ?? null
  const project = useProjectBoard(mode === 'board', login)
  const { reloadOpen } = project
  const today = todayOf(new Date(now))
  const plan = useMemo(() => project.open && project.fields && planItems(project.open, project.fields, today), [project.open, project.fields, today])
  const repositories = useMemo(() => new Map(data.repositories.map(repo => [repo.id, repo])), [data.repositories])
  const repositoryIds = useMemo(() => resolveRepositoryIds(layout.repositorySlugs, data.repositories), [layout.repositorySlugs, data.repositories])
  const appliedRepositorySlugs = useDeferredValue(layout.repositorySlugs)
  const appliedRepositoryIds = useMemo(() => appliedRepositorySlugs === layout.repositorySlugs
    ? repositoryIds : resolveRepositoryIds(appliedRepositorySlugs, data.repositories),
  [appliedRepositorySlugs, data.repositories, layout.repositorySlugs, repositoryIds])
  const infos = useMemo(() => {
    const triage = new Map(data.triage.map(entry => [entry.itemId, entry]))
    const notified = new Map<string, Dashboard['notifications']>()
    for (const event of data.notifications) {
      const events = notified.get(event.url)
      if (events) events.push(event)
      else notified.set(event.url, [event])
    }
    return data.items.map(item => describe(item, repositories.get(item.repositoryId), triage.get(item.id), login, now, notified.get(item.url), plan?.plans.get(item.url)))
  }, [data.items, data.triage, data.notifications, repositories, login, now, plan])
  const unreadNotifications = useMemo(() => new Set(infos.filter(info =>
    info.event && inView(info, 'notifications')).map(info => info.item.id)), [infos])
  const infoById = useMemo(() => new Map(infos.map(info => [info.item.id, info])), [infos])
  const updated = data.repositories.map(repo => repo.lastSyncedAt).filter(Boolean).sort().at(-1)
  const failed = data.repositories.filter(repo => repo.syncError)

  const counts = useMemo(() => {
    const result = Object.fromEntries(Object.keys(inboxViews).map(key => [key, { total: 0, unread: 0 }])) as Record<InboxView, ViewCount>
    for (const info of infos) {
      if (mode === 'list' && appliedRepositoryIds.size && !appliedRepositoryIds.has(info.item.repositoryId)) continue
      const unread = unreadNotifications.has(info.item.id)
      for (const key of Object.keys(inboxViews) as InboxView[]) {
        if (!inView(info, key) || (usesStatus(key) && !isOpen(info.item))) continue
        result[key].total += 1
        if (unread) result[key].unread += 1
      }
    }
    return result
  }, [infos, mode, appliedRepositoryIds, unreadNotifications])
  const repoCounts = useMemo(() => {
    const result = new Map<number, number>()
    for (const info of infos) if (inView(info, 'all') && isOpen(info.item)) result.set(info.item.repositoryId, (result.get(info.item.repositoryId) ?? 0) + 1)
    return result
  }, [infos])

  const assigneeApplies = usesAssignee(view)
  const filters = useMemo(() => filtersForView(requestedFilters, view), [requestedFilters, view])
  const appliedQuery = useDeferredValue(query)
  const deferredFilters = useDeferredValue(requestedFilters)
  const appliedFilters = useMemo(() => filtersForView(deferredFilters, view), [deferredFilters, view])
  const filteringItems = query !== appliedQuery || requestedFilters !== deferredFilters || layout.repositorySlugs !== appliedRepositorySlugs
  const listed = useMemo(() => infos.filter(info => inView(info, view) && matchesFilters(info, appliedQuery, appliedFilters, appliedRepositoryIds, usesStatus(view))),
    [infos, view, appliedQuery, appliedFilters, appliedRepositoryIds])
  const groups = useMemo(() => groupItems(listed, view, appliedFilters.sort, held, plan?.sections), [listed, view, appliedFilters.sort, held, plan])
  // Behind the board no row is on screen, so an item read there holds none in place.
  const groupsRef = useRef(groups)
  groupsRef.current = mode === 'board' ? [] : groups
  const collapsed = useMemo(() => new Set(layout.collapsed), [layout.collapsed])
  const rows = useMemo(() => shownItems(groups, collapsed).map(info => info.item.id), [groups, collapsed])
  // Checked items whose row is gone are no longer checked, so a batch never acts on rows out of sight.
  useEffect(() => setChecked(current => {
    if (!current.size) return current
    const next = new Set(rows.filter(id => current.has(id)))
    return next.size === current.size ? current : next
  }), [rows])
  const savedCounts = useMemo(() => savedViews.map(saved => {
    const target = savedViewState(saved, data.repositories)
    return {
      view: saved,
      count: infos.filter(info => inView(info, target.view) && matchesFilters(info, target.query, target.filters, target.repositoryIds, usesStatus(target.view))).length,
    }
  }), [savedViews, data.repositories, infos])
  const isFiltered = !!query.trim() || activeFilterCount(filters) > 0 || repositoryIds.size > 0
  const savedRows = savedCounts.map(row => ({
    ...row,
    // Without its repositories a saved view may have nothing left to filter by: the list then shows the plain view.
    selected: isFiltered && isSavedViewShown(row.view, { view, query, filters, repositoryIds }, data.repositories),
  }))
  /** The saved view whose filters are set. The list shows it; behind the board they wait for the list. */
  const appliedSaved = savedRows.find(row => row.selected)?.view
  const shownSaved = mode === 'list' ? appliedSaved : undefined
  const toggleGroup = useCallback((id: string) => {
    setLayout({ collapsed: collapsed.has(id) ? layout.collapsed.filter(entry => entry !== id) : [...layout.collapsed, id] })
  }, [setLayout, collapsed, layout.collapsed])
  const itemIdsByUrl = useMemo(() => new Map(data.items.map(item => [item.url, item.id])), [data.items])
  /** Items in the order j and k walk through them; the board has none. */
  const order = mode === 'board' ? [] : rows

  const chosen = selected === null ? undefined : infoById.get(selected)
  const onBoard = (url: string) => mode === 'board' && !!project.board?.cards.some(card => card.url === url)
  /** The selection while the user sees it: in the open panel, as a row or as a card. Keys and commands act on nothing else. */
  const current = chosen && (panelOpen || order.includes(chosen.item.id) || onBoard(chosen.item.url)) ? chosen : undefined
  const preview: { subject: PreviewSubject; info?: ItemInfo } | null = current ? { subject: { ...current.item, repo: current.repo?.slug ?? '' }, info: current }
    : external && mode === 'board' && (panelOpen || onBoard(external.url)) ? { subject: external } : null
  const panelShown = !!preview && panelOpen
  /** The item of the panel in the chosen project: on the board on screen, else among the project's open items. */
  const inProject = (url: string): ItemInProject | undefined => {
    for (const board of [mode === 'board' ? project.board : null, project.open]) {
      const card = board?.cards.find(entry => entry.url === url)
      if (board && card && project.fields) return { board, card, fields: project.fields }
    }
  }
  const welcome = isLoaded && !data.repositories.length

  const refresh = useCallback(async () => {
    if (!desktop) return
    let version: number
    let snapshot: Dashboard
    do {
      version = dashboardVersion.current
      snapshot = await api.dashboard()
    } while (version !== dashboardVersion.current)
    setData(snapshot)
  }, [])

  const checkCli = useCallback(async (removed?: string) => {
    if (!desktop) return
    const check = ++accountCheck.current
    setCheckingCli(true)
    if (removed) setAccountList(current => ({
      ...current, accounts: current.accounts?.filter(account => account !== removed) ?? null,
    }))
    const refreshAccounts = api.githubCliAccounts().then(
      accounts => { if (check === accountCheck.current) setAccountList({ accounts, error: null }) },
      error => {
        if (check === accountCheck.current) setAccountList(current => ({ ...current, error: errorText(error) }))
      },
    )
    try {
      const status = await api.githubCli()
      if (check !== accountCheck.current) return
      setCli(status)
      const suggestions = status.login ? await api.githubCliRepositories().catch(() => []) : []
      if (check === accountCheck.current) setCliRepositories(suggestions)
    } catch (error) {
      if (check === accountCheck.current) setCli({ installed: false, login: null, error: errorText(error) })
    } finally {
      await refreshAccounts
      if (check === accountCheck.current) setCheckingCli(false)
    }
  }, [])

  const switchGitHubAccount = async (account: string) => {
    setCheckingCli(true)
    try {
      const status = await api.selectGitHubCliAccount(account)
      setCli(status)
      setCliRepositories([])
      setCliRepositories(await api.githubCliRepositories().catch(() => []))
    } catch (error) {
      setNotice({ message: errorText(error), error: true })
    } finally {
      setCheckingCli(false)
    }
  }

  const sync = useCallback(async (repoId: number | null = null, quiet = false, background = false) => {
    if (!desktop || (background && syncQueue.current)) return
    if (repoId === null) reloadOpen()
    if (background) {
      setBackgroundSyncing(true)
    } else {
      foregroundSyncs.current++
      setSyncing(true)
    }

    // Keep foreground requests that arrive during a background sync.
    const task = (syncQueue.current ?? Promise.resolve()).then(async () => {
      const version = dashboardVersion.current
      try {
        const result = await api.sync(repoId, background)
        if (version !== dashboardVersion.current) {
          await refresh()
          return
        }
        setData(result)
        if (quiet) return
        const failure = result.repositories.find(repo => (repoId === null || repo.id === repoId) && repo.syncError)
        if (!failure) setNotice({ message: 'Repositories synced.', sync: 'run' })
        else if (!showsSyncErrors(settingsPageRef.current)) setNotice({ message: `${failure.slug}: ${failure.syncError}`, error: true, sync: 'repository' })
        else setNotice(current => current?.sync ? null : current)
      } catch (error) {
        setNotice({ message: errorText(error), error: true, sync: 'run' })
      }
    })
    syncQueue.current = task
    try {
      await task
    } finally {
      if (syncQueue.current === task) syncQueue.current = null
      if (background) {
        setBackgroundSyncing(false)
      } else if (--foregroundSyncs.current === 0) {
        setSyncing(false)
      }
      lastSyncAt.current = Date.now()
    }
  }, [refresh, reloadOpen])

  useEffect(() => {
    if (showsSyncErrors(settingsPage)) setNotice(current => current?.sync === 'repository' ? null : current)
  }, [settingsPage])

  useEffect(() => {
    if (!desktop) return
    refresh().catch(error => setNotice({ message: errorText(error), error: true })).finally(() => setLoaded(true))
    void checkCli()
  }, [refresh, checkCli])

  useEffect(() => {
    if (!desktop || !data.repositories.length) return
    if (!syncStarted.current) { syncStarted.current = true; void sync(null, true, true) }
    const check = () => {
      if (syncDue({ lastSyncAt: lastSyncAt.current, now: Date.now(), focused: document.hasFocus(), hidden: document.hidden })) void sync(null, true, true)
    }
    const timer = window.setInterval(check, 30_000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [data.repositories.length, sync])

  // Snoozes end on time without a sync.
  useEffect(() => {
    const tick = () => setNow(new Date().toISOString())
    const timer = window.setInterval(tick, 30_000)
    window.addEventListener('focus', tick)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick) }
  }, [])

  useEffect(() => {
    if (!notice || notice.error) return
    const timer = window.setTimeout(() => setNotice(null), notice.action ? 6000 : 4200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    setSnoozeOpen(false)
    for (const id of keepUnread.current) if (id !== selected) keepUnread.current.delete(id)
  }, [selected])

  const hasPreview = !!preview
  useEffect(() => { if (!hasPreview) setPanelOpen(false) }, [hasPreview])
  useEffect(() => { if (!panelOpen) setExpanded(false) }, [panelOpen])

  const applyTriage = useCallback((entry: ItemTriage) => {
    // A snapshot requested before this write may still contain the previous state.
    dashboardVersion.current++
    setData(current => ({ ...current, triage: [...current.triage.filter(other => other.itemId !== entry.itemId), entry] }))
  }, [])

  const markRead = useCallback((id: number) => {
    const pending = markingRead.current.get(id)
    if (pending) return pending
    const request = api.markSeen(id, true).finally(() => markingRead.current.delete(id))
    markingRead.current.set(id, request)
    return request
  }, [])

  /** Keeps the row of an item in the group it is in now, until another item is selected or another view is shown. */
  const hold = useCallback((id: number | null) => {
    const group = groupsRef.current.find(entry => entry.items.some(info => info.item.id === id))
    // An unchanged hold stays the same object, so that the list is not drawn again.
    setHeld(current => !group || id === null ? null : current?.id === id && current.group === group.id ? current : { id, group: group.id })
  }, [])

  // Opening the inspector reads the item and acknowledges a snooze that has ended.
  const unseen = !settingsPage && panelShown && current && (current.unread || current.snoozeEnded) && !keepUnread.current.has(current.item.id) ? current : undefined
  const unseenId = unseen?.item.id
  useEffect(() => {
    if (unseenId === undefined || !desktop) return
    void markRead(unseenId).then(applyTriage, () => {})
  }, [unseenId, unseen?.item.updatedAt, unseen?.triage?.seenAt, markRead, applyTriage])

  /** ⌘R and the sync button: sync repositories, and reload the project when the board is shown. */
  const syncAll = () => {
    if (data.repositories.length && !foregroundSyncs.current) void sync()
    if (mode === 'board') project.reload()
  }
  const openModal = (next: Modal) => { setFormError(''); setModal(next) }
  const openLink = (url: string) => { void api.openLink(url).catch(error => setNotice({ message: errorText(error), error: true })) }
  const openSettings = (page: SettingsPage = 'appearance') => setSettingsPage(page)

  /** `asked` is the activity of a clicked alert; a row of the Notifications view stands for the latest one of its item. */
  const select = useCallback((id: number | null, open = false, asked?: NotifiedThread) => {
    setSelected(id)
    hold(id)
    setExternal(null)
    const row = groupsRef.current.find(group => group.id === 'notifications')?.items.find(info => info.item.id === id)
    const next = asked ?? row?.notifications[0]
    // A new object each time, so that opening the same activity again goes back to its comment.
    setActivity(next ? { ...next } : null)
    if (open && id !== null) setPanelOpen(true)
  }, [hold])
  const selectListItem = useCallback((id: number) => select(id, true), [select])
  // Since it was selected, a sync may have moved its row, or another view may have been shown.
  useEffect(() => { if (panelShown) hold(selected) }, [panelShown])

  async function triage(targets: ItemInfo | ItemInfo[], action: TriageAction, undoable = true) {
    if (!desktop) { setNotice({ message: 'Open the GitDeck desktop app to triage items.', error: true }); return }
    const infos = Array.isArray(targets) ? targets : [targets]
    const results = await Promise.allSettled(infos.map(({ item }) => action.type === 'pin' ? api.pin(item.id, action.value)
      : action.type === 'archive' ? api.archive(item.id, action.value)
        : action.type === 'snooze' ? api.snooze(item.id, action.until)
          : action.value ? markRead(item.id) : api.markSeen(item.id, false)))
    const done: { info: ItemInfo; next: ItemTriage }[] = []
    results.forEach((result, index) => { if (result.status === 'fulfilled') done.push({ info: infos[index], next: result.value }) })
    if (done.length) {
      const leaving = new Set<number>()
      for (const { info: { item, repo, notifications }, next } of done) {
        if (action.type === 'seen') {
          if (action.value) keepUnread.current.delete(item.id)
          else if (item.id === selectedRef.current) keepUnread.current.add(item.id)
        }
        if (!inView(describe(item, repo, next, login, now, notifications), view)) leaving.add(item.id)
      }
      // The answer moves the selection only while it is still on the same item.
      if (mode === 'list' && selected !== null && selected === selectedRef.current && done.some(({ info }) => info.item.id === selected)) {
        const index = order.indexOf(selected)
        const stays = (id: number) => !leaving.has(id)
        // When the selected item leaves the list, the selection moves on to its nearest neighbor that stays, as in Mail.
        if (index >= 0 && leaving.has(selected)) select(order.slice(index + 1).find(stays) ?? order.slice(0, index).reverse().find(stays) ?? null)
        // An item opened from a notification may have no row here: hiding it closes the panel instead of opening some other item.
        else if (index < 0 && ((action.type === 'archive' && action.value) || (action.type === 'snooze' && action.until))) select(null)
        else hold(selected)
      }
      for (const { next } of done) applyTriage(next)
      const several = done.length > 1
      const name = several ? `${done.length} items` : `${done[0].info.repo?.slug ?? ''} #${done[0].info.item.number}`
      const message = action.type === 'archive' && action.value ? `Archived ${name}. ${several ? 'They come' : 'It comes'} back when ${several ? 'they change' : 'it changes'}.`
        : action.type === 'snooze' && action.until ? `Snoozed ${name} until ${new Date(action.until).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.` : null
      if (message) {
        const previous = done.map(({ info }) => ({ item: info.item, previous: info.triage ?? { itemId: info.item.id, pinnedAt: null, archivedAt: null, snoozedUntil: null, seenAt: null } }))
        const undo = undoable ? () => { undoLast.current = null; void restore(previous) } : null
        undoLast.current = undo
        setNotice({ message, action: undo ? { label: 'Undo', run: undo } : undefined })
      }
    }
    const failure = results.find(result => result.status === 'rejected')
    if (failure) setNotice({ message: errorText(failure.reason), error: true })
  }
  const triageRef = useRef(triage)
  triageRef.current = triage
  const listTriage = useCallback<ListTriage>((infos, action) => void triageRef.current(infos, action), [])

  /** Undo for archive and snooze: puts back the archive and snooze state the items had. */
  async function restore(entries: { item: WorkItem; previous: ItemTriage }[]) {
    const results = await Promise.allSettled(entries.map(async ({ item, previous }) => {
      let entry = await api.archive(item.id, false)
      if (previous.archivedAt && item.updatedAt <= previous.archivedAt) entry = await api.archive(item.id, true)
      const until = previous.snoozedUntil && previous.snoozedUntil > new Date().toISOString() ? previous.snoozedUntil : null
      entry = await api.snooze(item.id, until)
      if (!previous.seenAt || item.updatedAt > previous.seenAt) entry = await api.markSeen(item.id, false)
      return entry
    }))
    // Drawn before one of them is selected, which holds its row in its group.
    flushSync(() => { for (const result of results) if (result.status === 'fulfilled') applyTriage(result.value) })
    if (results[0]?.status === 'fulfilled') select(entries[0].item.id)
    const failure = results.find(result => result.status === 'rejected')
    if (failure) setNotice({ message: errorText(failure.reason), error: true })
  }

  async function saveModal(fields: FormData) {
    if (!modal || saving) return
    setSaving(true)
    setFormError('')
    try {
      if (modal.type === 'connect') {
        if (!desktop) throw new Error('Open the GitDeck desktop app to connect a repository.')
        const repo = await api.saveRepository(String(fields.get('slug')), String(fields.get('token') || ''))
        syncStarted.current = true
        await refresh()
        setModal(null)
        await sync(repo.id)
      } else if (modal.type === 'remove-repository') {
        const { repo } = modal
        if (!desktop) throw new Error('Open the GitDeck desktop app to remove a repository.')
        const result = await api.removeRepository(repo.id)
        dashboardVersion.current++
        setData(result)
        // The list stays as it is when the repository did not filter it.
        setLayout(current => current.repositorySlugs.includes(repo.slug) ? { repositorySlugs: current.repositorySlugs.filter(slug => slug !== repo.slug) } : {})
        if (current?.item.repositoryId === repo.id) {
          setSelected(null)
          setExpanded(false)
          setPanelOpen(false)
        }
        setModal(null)
        setNotice({ message: `${repo.slug} removed from GitDeck.` })
      } else if (modal.type === 'save-view') {
        const name = String(fields.get('name') ?? '')
        const { rename } = modal
        const problem = savedViewNameProblem(name, savedViews, rename)
        if (problem) throw new Error(problem)
        updateSavedViews(current => rename
          ? current.map(entry => entry.name === rename ? { ...entry, name: name.trim() } : entry)
          : [...current, toSavedView(name, { view, query, filters, repositoryIds }, data.repositories)])
        setModal(null)
      }
    } catch (error) { setFormError(errorText(error)) }
    finally { setSaving(false) }
  }

  async function addFolder() {
    if (!desktop) {
      setNotice({ message: 'Open the GitDeck desktop app to add a folder.', error: true })
      return
    }
    setAddingFolder(true)
    try {
      const path = await api.chooseCheckout()
      if (!path) return
      const repo = await api.addRepositoryFolder(path)
      syncStarted.current = true
      await refresh()
      setNotice({ message: `${repo.slug} added from ${repo.checkoutPath ?? path}.` })
      await sync(repo.id, true)
    } catch (error) {
      setNotice({ message: errorText(error), error: true })
    } finally {
      setAddingFolder(false)
    }
  }

  async function checkout(repo: Repository, unlink = false) {
    try {
      const path = unlink ? null : await api.chooseCheckout()
      if (path || unlink) {
        await api.setCheckout(repo.id, path)
        await refresh()
        setNotice({ message: unlink ? 'Checkout unlinked.' : 'Checkout linked.' })
      }
    } catch (error) { setNotice({ message: errorText(error), error: true }) }
  }

  const snoozeCurrent = () => {
    setPanelOpen(true)
    // Wait for the inspector to render its snooze button before opening the menu.
    window.setTimeout(() => setSnoozeOpen(true), 0)
  }
  const closeExpanded = () => { if (expanded) { setExpanded(false); setPanelOpen(false) } }
  /** Leaves Settings and an expanded preview for the inbox or the board. */
  const go = (next: Partial<Layout>) => {
    setSettingsPage(null)
    closeExpanded()
    if ((next.mode ?? mode) !== mode || (next.view ?? view) !== view) setHeld(null)
    setLayout(next)
  }
  /** Leaving a saved view takes the filters it set with it; filters the user set stay. */
  const showView = (next: InboxView) => {
    if (appliedSaved) { setQuery(''); setFilters(defaultFilters); setHeld(null) }
    go({ view: next, mode: 'list', ...(appliedSaved && { repositorySlugs: [] }) })
  }
  // The list or the board is behind an expanded preview, so a new filter or project closes it.
  useEffect(closeExpanded, [query, requestedFilters, layout.repositorySlugs, project.selection])
  const showBoard = (next: 'board' | 'timeline') => {
    go({ mode: 'board' })
    if (project.selection && project.selection.layout !== next) project.choose({ ...project.selection, layout: next })
  }
  const canSaveView = mode === 'list' && isFiltered
  const showSavedView = (saved: SavedView) => {
    if (saved !== shownSaved) setHeld(null)
    const next = savedViewState(saved, data.repositories)
    setQuery(next.query)
    setFilters(next.filters)
    const repositorySlugs = data.repositories.filter(repo => next.repositoryIds.has(repo.id)).map(repo => repo.slug)
    go({ view: next.view, mode: 'list', repositorySlugs })
  }
  const deleteSavedView = (saved: SavedView) => {
    const index = savedViews.findIndex(entry => entry.name === saved.name)
    updateSavedViews(current => current.filter(entry => entry.name !== saved.name))
    // Undo puts the view back in its place, unless its name was taken in the meantime.
    const undo = () => updateSavedViews(current => savedViewNameProblem(saved.name, current) ? current : [...current.slice(0, index), saved, ...current.slice(index)])
    setNotice({ message: `Deleted the view "${saved.name}".`, action: { label: 'Undo', run: undo } })
  }
  const viewKeys = Object.fromEntries(Object.entries(goKeys).map(([key, name]) => [name, `g ${key}`]))
  /** The commands that work right now, for the palette and the macOS menu bar. Keys are handled in handleKey. */
  const commands: Command[] = [
    { id: 'go-inbox', title: 'Go to Inbox', keys: keys('⌘', '1'), run: () => go({ mode: 'list' }) },
    { id: 'go-board', title: 'Go to Board', keys: keys('⌘', '2'), run: () => showBoard('board') },
    ...(project.selection ? [{ id: 'go-timeline', title: 'Go to Timeline', run: () => showBoard('timeline') }] : []),
    ...(Object.keys(inboxViews) as InboxView[]).map(name => ({ id: `view-${name}`, title: `Go to ${inboxViews[name].title}`, keys: viewKeys[name], run: () => showView(name) })),
    ...savedViews.map((saved, index) => ({ id: `saved-view-${index}`, title: `Go to ${saved.name}`, run: () => showSavedView(saved) })),
    ...(canSaveView && !settingsPage ? [{ id: 'save-view', title: 'Save current filters as view…', run: () => openModal({ type: 'save-view' }) }] : []),
    ...(shownSaved && !settingsPage ? [{ id: 'delete-saved-view', title: `Delete saved view ${shownSaved.name}`, run: () => deleteSavedView(shownSaved) }] : []),
    // The palette shows these first, and Enter runs the first one: it only shows or hides the panel.
    ...(preview && !settingsPage ? [
      { id: 'toggle-panel', title: panelOpen ? 'Hide detail panel' : 'Show detail panel', keys: keys('⌥', '⌘', 'I'), run: () => setPanelOpen(!panelOpen) },
      { id: 'open-github', title: 'Open on GitHub', keys: 'o', run: () => openLink(preview.subject.url) },
    ] : []),
    ...(current && !settingsPage ? [
      { id: 'archive', title: current.archived ? 'Unarchive' : 'Archive', keys: 'e', run: () => void triage(current, { type: 'archive', value: !current.archived }) },
      { id: 'snooze', title: 'Snooze…', keys: 's', run: snoozeCurrent },
      { id: 'pin', title: current.pinned ? 'Unpin' : 'Pin', keys: 'p', run: () => void triage(current, { type: 'pin', value: !current.pinned }) },
      { id: 'seen', title: current.unread ? 'Mark as read' : 'Mark as unread', keys: 'u', run: () => void triage(current, { type: 'seen', value: current.unread }) },
    ] : []),
    ...itemCommands,
    ...(undoLast.current ? [{ id: 'undo', title: 'Undo the last archive or snooze', keys: keys('⌘', 'Z'), run: undoLast.current }] : []),
    ...(data.repositories.length || mode === 'board' ? [{ id: 'sync', title: 'Sync now', keys: keys('⌘', 'R'), run: syncAll }] : []),
    ...(settingsPage ? [] : [{ id: 'toggle-sidebar', title: layout.sidebar ? 'Collapse sidebar' : 'Expand sidebar', keys: keys('⌘', 'B'), run: () => setLayout({ sidebar: !layout.sidebar }) }]),
    { id: 'palette', title: 'Command palette', keys: keys('⌘', 'K'), run: () => setPaletteOpen(true) },
    ...(Object.keys(settingsPages) as SettingsPage[]).map(name => ({
      id: name === 'appearance' ? 'settings' : `settings-${name}`, title: `Settings: ${settingsPages[name].title}`,
      keys: name === 'appearance' ? keys('⌘', ',') : undefined, run: () => openSettings(name),
    })),
  ]
  /** Runs a command by id; a command that does not work right now is not in the list and does nothing. */
  const runCommand = useRef<(id: string, source: 'key' | 'menu' | 'palette') => void>(() => {})
  runCommand.current = (id, source) => {
    const command = commands.find(entry => entry.id === id)
    const last = lastCommand.current
    // A shortcut that is also a menu item can reach both the key handler and the menu bar: the second one is dropped.
    if (!command || (last.id === id && last.source !== source && Date.now() - last.at < 250)) return
    lastCommand.current = { id, source, at: Date.now() }
    command.run()
  }
  useEffect(() => api.onMenu(id => { if (!document.querySelector(openDialog)) runCommand.current(id, 'menu') }), [])

  const badge = unreadNotifications.size
  useEffect(() => { if (desktop) void api.setBadge(badge).catch(() => {}) }, [badge])
  useEffect(() => api.onNotified(() => {
    // Older snapshots may contain events from before a settings or account change.
    dashboardVersion.current++
    void refresh().catch(() => {})
  }), [refresh])
  /** The activity a clicked notification or tray menu item asks for, until its item is loaded. */
  const [wanted, setWanted] = useState<NotifiedThread | null>(null)
  useEffect(() => api.onOpenActivity(setWanted), [])
  useEffect(() => {
    if (!wanted) return
    const id = itemIdsByUrl.get(wanted.url)
    if (id !== undefined) { setWanted(null); setSettingsPage(null); select(id, true, wanted); return }
    // Its repository may still be syncing. Give up after a while, so the panel does not open out of the blue later.
    const timer = window.setTimeout(() => setWanted(null), 30_000)
    return () => window.clearTimeout(timer)
  }, [wanted, itemIdsByUrl])

  const handleKey = useRef<(event: KeyboardEvent) => void>(() => {})
  handleKey.current = event => {
    if (event.defaultPrevented || event.isComposing) return
    if (document.querySelector(openDialog)) return
    const mod = isMac ? event.metaKey : event.ctrlKey
    const key = event.key.toLowerCase()
    const command = (id: string) => { event.preventDefault(); runCommand.current(id, 'key') }

    if (mod && !event.altKey && !event.shiftKey && key === 'k') { command('palette'); return }
    if (mod && !event.altKey && !event.shiftKey && key === ',') { command('settings'); return }
    if (mod && !event.altKey && key === 'r') { command('sync'); return }
    if (mod && !event.altKey && handleZoomKey(key)) { event.preventDefault(); return }
    if (mod && !event.altKey && !event.shiftKey && (key === '1' || key === '2')) { command(key === '1' ? 'go-inbox' : 'go-board'); return }
    if (settingsPage) {
      if (event.key === 'Escape' && !isTyping(event.target)) { event.preventDefault(); setSettingsPage(null) }
      return
    }
    if (mod && !event.altKey && !event.shiftKey && key === 'f') {
      event.preventDefault()
      // The filter of the board is behind an expanded preview too, where it cannot take the focus.
      if (mode === 'board') flushSync(closeExpanded)
      search.current?.focus()
      search.current?.select()
      return
    }
    if (mod && event.altKey && event.code === 'KeyI') { command('toggle-panel'); return }
    if (mod && !event.altKey && !event.shiftKey && key === 'b') { command('toggle-sidebar'); return }
    if (event.key === 'Escape') {
      // An open menu, such as a row's snooze menu, closes on its own Escape first.
      if (snoozeOpen || document.querySelector('[data-slot=popover-content]')) return
      if (expanded && preview) { event.preventDefault(); setExpanded(false); return }
      if (panelShown) { event.preventDefault(); setPanelOpen(false); return }
      if (checked.size && mode === 'list') { event.preventDefault(); setChecked(new Set()) }
      return
    }
    if (isTyping(event.target) || (event.target instanceof Element && event.target.closest('[data-slot=popover-content], [data-slot=work-filter-bar]'))) return
    // In a text field ⌘Z stays the field's own undo, so this comes after the typing check.
    if (mod && !event.altKey && !event.shiftKey && key === 'z') { command('undo'); return }
    if (event.metaKey || event.ctrlKey || event.altKey) return

    if (Date.now() - goPending.current < 1500 && goKeys[key]) {
      goPending.current = 0
      event.preventDefault()
      showView(goKeys[key])
      return
    }
    goPending.current = 0
    if (key === 'g') { goPending.current = Date.now(); return }

    if (key === 'j' || key === 'k' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!order.length) return
      event.preventDefault()
      const step = key === 'j' || event.key === 'ArrowDown' ? 1 : -1
      const index = selected === null ? -1 : order.indexOf(selected)
      select(order[index < 0 ? (step > 0 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, index + step))])
      return
    }
    if (key === 'o' && preview) { event.preventDefault(); openLink(preview.subject.url); return }
    if (!current) return
    // Enter on a focused button keeps clicking it; only a free Enter opens the selection.
    if (event.key === 'Enter' && event.target === document.body) {
      event.preventDefault()
      setPanelOpen(true)
      return
    }
    if (key === 'e') { event.preventDefault(); void triage(current, { type: 'archive', value: !current.archived }); return }
    if (key === 'p') { event.preventDefault(); void triage(current, { type: 'pin', value: !current.pinned }); return }
    if (key === 'u') { event.preventDefault(); void triage(current, { type: 'seen', value: current.unread }); return }
    if (key === 'x' && order.includes(current.item.id)) {
      event.preventDefault()
      const id = current.item.id
      setChecked(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next })
      return
    }
    if (key === 's') { event.preventDefault(); snoozeCurrent() }
  }
  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey.current(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  const form = {
    busy: saving,
    error: formError,
    onClose: () => setModal(null),
    onSave: (fields: FormData) => void saveModal(fields),
  }
  const connect = (repo?: Repository) => openModal({ type: 'connect', repo })
  const removeRepository = (repo: Repository) => openModal({ type: 'remove-repository', repo })
  const repoSlugs = data.repositories.filter(repo => repositoryIds.has(repo.id)).map(repo => repo.slug)
  const repoScope = repoSlugs.length > 1 ? `${repoSlugs.length} repositories` : repoSlugs[0] && repoName(repoSlugs[0], data.repositories.map(repo => repo.slug))
  const labels = useMemo(() => [...new Set(data.items.flatMap(item => item.labels))].sort(), [data.items])
  const assignees = useMemo(() => [...new Set(data.items.flatMap(item => item.assignees))].sort(), [data.items])
  const narrowed = !!appliedQuery.trim() || activeFilterCount(appliedFilters) > 0
  const changeFilters = (next: WorkFilters) => setFilters(current => {
    // What this view hides or overrides stays set for the other views.
    const { status } = filtersForView(next, view)
    return {
      ...next, ...(!assigneeApplies && { assignee: current.assignee, missingAssignee: current.missingAssignee }),
      status: status === filtersForView(current, view).status ? current.status : status,
    }
  })
  const clearRepositories = () => setLayout({ repositorySlugs: [] })
  const resetFilters = () => { setQuery(''); changeFilters(defaultFilters) }
  const toggleRepository = (slug: string) => {
    setLayout(current => {
      const selected = new Set(current.mode === 'list' ? current.repositorySlugs : [])
      if (!selected.delete(slug)) selected.add(slug)
      return { mode: 'list', repositorySlugs: [...selected] }
    })
  }
  const applyFilterQuery = (source: string) => {
    const parsed = parseFilterQuery(source, login)
    if ('error' in parsed) return parsed
    if (source.trim() && !usesStatus(view) && parsed.filters.status !== 'all') return { error: 'This view includes every item state.' }
    if (isOpenOnly(view) && ['closed', 'merged', 'unmerged'].includes(parsed.filters.status)) return { error: 'This view includes open pull requests only.' }
    if (!assigneeApplies && (parsed.filters.assignee || parsed.filters.missingAssignee)) return { error: 'Assignee filters are available in other Inbox views.' }
    const repositorySlugs: string[] = []
    for (const slug of parsed.repos) {
      const repository = data.repositories.find(repo => repo.slug.toLowerCase() === slug)
      if (!repository) return { error: `${slug} is not connected. Use Search on GitHub to search it.` }
      repositorySlugs.push(repository.slug)
    }
    setQuery(parsed.query)
    changeFilters(parsed.filters)
    setLayout({ repositorySlugs })
    return { value: filterQuery(parsed.query, filtersForView(parsed.filters, view), usesStatus(view), repositorySlugs) }
  }

  const listCount = listed.length
  const listUnread = useMemo(() => listed.reduce((total, info) => total + Number(info.unread), 0), [listed])
  const title = mode === 'board' ? project.selection?.title ?? 'Board' : shownSaved?.name ?? inboxViews[view].title
  const subtitle = mode === 'list' && filteringItems ? 'Filtering items…'
    : isSyncing || isBackgroundSyncing ? 'Syncing repositories…' : !isLoaded ? 'Loading…'
    : mode === 'board' ? (project.loading ? 'Loading project…' : project.board ? `${plural(project.board.cards.length, 'item')} · GitHub project` : 'GitHub project')
      : view === 'snoozed' ? `${listCount} snoozed` : view === 'archived' ? `${listCount} archived`
        : `${plural(listCount, usesStatus(view) && filters.status === 'open' ? 'open item' : 'item')} · ${listUnread} unread`

  const emptyView = inboxViews[view]
  const syncButton = <Button disabled={isSyncing || !data.repositories.length} onClick={() => void sync()}><RefreshCw size={13} /> Sync <kbd className="kbd">{keys('⌘', 'R')}</kbd></Button>
  const emptyList = narrowed || appliedRepositoryIds.size > 0
    ? <EmptyState icon={Search} title="No matching items" description="Nothing in this view matches the filter.">
      {narrowed && <Button onClick={resetFilters}>Reset filters</Button>}
      {appliedRepositoryIds.size > 0 && <Button onClick={clearRepositories}>Show all repositories</Button>}
    </EmptyState>
    : view === 'notifications'
      ? <EmptyState icon={emptyView.icon} title={emptyView.empty} description="Activity involving your GitHub account will appear here." />
    : view === 'snoozed'
    ? <EmptyState icon={emptyView.icon} title={emptyView.empty} description={<>Snooze an item with <kbd className="kbd">s</kbd> to hide it until later.</>} />
    : view === 'archived'
      ? <EmptyState icon={emptyView.icon} title={emptyView.empty} description={<>Archive an item with <kbd className="kbd">e</kbd>. It comes back when it changes.</>} />
      : (view === 'assigned' || view === 'created' || view === 'reviews') && !login
          ? <EmptyState icon={UserRound} title="Sign in to the GitHub CLI" description="This view uses your GitHub account to find your work."><Button onClick={() => openSettings('accounts')}>Account settings</Button></EmptyState>
          : view !== 'all' ? <EmptyState icon={emptyView.icon} title={emptyView.empty} description="New items appear here after a sync.">{syncButton}</EmptyState>
          : <EmptyState icon={CircleCheckBig} title={emptyView.empty} description={`Nothing needs you right now.${counts.snoozed.total ? ` ${counts.snoozed.total} snoozed ${counts.snoozed.total === 1 ? 'item comes' : 'items come'} back later.` : ''}`}>
            {counts.snoozed.total > 0 && <Button onClick={() => showView('snoozed')}>Show snoozed</Button>}
            {syncButton}
          </EmptyState>

  /** Board cards that are synced items select them; the rest preview straight from GitHub. */
  const previewCard = (card: ProjectCard) => {
    const id = card.url ? itemIdsByUrl.get(card.url) : undefined
    if (id !== undefined) { select(id, true); return }
    if (!card.url || card.kind === 'draft_issue' || card.number === null) return
    select(null)
    setExternal({ url: card.url, kind: card.kind, number: card.number, title: card.title, repo: card.repo ?? '', state: card.state })
    setPanelOpen(true)
  }
  return <>
    {/* Blurs what shows through the window, on top of the glass's own blur. */}
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 backdrop-blur-(--blur)" />
    {/* The gutters between the panes move the window, as the title bar does. `clip`, because scrolling something into view also
        scrolls a box that only hides its overflow. Collapsed, the sidebar stays wide enough for the traffic lights. */}
    <div data-tauri-drag-region className={cn('peer flex h-full min-h-0 gap-2 overflow-clip p-2', overlayTitleBar && '[--sidebar-rail:80px]')} data-sidebar-collapsed={!layout.sidebar} onClickCapture={event => {
      const panel = detailPanel.current
      const target = event.target
      // Portaled controls such as the panel's review menu live outside the workspace DOM. A drag that starts or ends in the
      // panel, such as selecting text, clicks what contains both ends.
      if (expanded || !panel || !(target instanceof Node) || !event.currentTarget.contains(target) || panel.contains(target) || target.contains(panel)) return
      // The first click of a double-click opened an item, and something else may lie under the pointer now.
      if (event.detail > 1 && panelOpen) { event.stopPropagation(); return }
      // React draws other updates before the clicked row gets its own click. As a transition this one waits for it, so a row
      // that opens an item keeps the panel where it is.
      startTransition(() => setPanelOpen(false))
    }}>
      {settingsPage ? <Settings page={settingsPage} onPage={setSettingsPage} onBack={() => setSettingsPage(null)}
        appearance={appearance} desktop={desktop} cli={cli} accountList={accountList} checkingCli={checkingCli} onCheckCli={checkCli}
        onSwitchAccount={account => void switchGitHubAccount(account)}
        repositories={{
          repositories: data.repositories, gitStatuses: git.statuses, gitChecking: git.checking, onRefreshGit: git.refresh,
          syncing: isSyncing, adding: addingFolder, onAddFolder: () => void addFolder(), onConnect: connect,
          onSync: repoId => void sync(repoId), onCheckout: (repo, unlink) => void checkout(repo, unlink), onRemove: removeRepository,
        }} />
        : <>
          <WorkspaceSidebar view={view} onView={showView} counts={counts}
            savedViews={savedRows} onSavedView={(saved, action) => action === 'select' ? showSavedView(saved) : action === 'delete' ? deleteSavedView(saved) : openModal({ type: 'save-view', rename: saved.name })}
            board={{ selected: mode === 'board', layout: project.selection?.layout ?? 'board', title: project.selection?.title ?? null }}
            onBoard={showBoard}
            repositories={data.repositories} repoCounts={repoCounts} gitStatuses={git.statuses}
            selectedRepositories={mode === 'list' ? repositoryIds : allRepositories}
            onToggleRepository={toggleRepository} onClearRepositories={clearRepositories} onAddFolder={() => void addFolder()}
            onRemoveRepository={removeRepository}
            login={login} syncing={isSyncing || isBackgroundSyncing} updated={updated} onSettings={() => openSettings()}
            onAccountSettings={() => openSettings('accounts')} accountList={accountList} accountBusy={checkingCli}
            onSwitchAccount={account => void switchGitHubAccount(account)}
            onAccountsChanged={checkCli}
            collapsed={!layout.sidebar} width={sidebarWidth} onResize={setSidebarWidth} />

          <div data-tauri-drag-region className="flex min-w-0 flex-1 flex-col gap-2">
            {/* Above the content, which the suggestions of the filter field lie over. */}
            <div className="relative z-10 flex shrink-0 flex-col gap-2">
            <WorkspaceToolbar title={repoScope && mode === 'list' ? `${title} · ${repoScope}` : title} subtitle={subtitle}
              actions={mode === 'board' ? <ProjectBoardControls key={login} state={project} /> : undefined}
              tools={mode === 'board' && project.board ? <OpenProject url={project.board.url} /> : undefined}
              syncing={isSyncing} canSync={data.repositories.length > 0 || mode === 'board'} updated={updated} onSync={syncAll}
              sidebarExpanded={layout.sidebar} onToggleSidebar={() => setLayout({ sidebar: !layout.sidebar })} />
            {failed.length > 0 && <SyncBanner failed={failed} syncing={isSyncing} onRetry={() => void sync()} onOpenRepositories={() => openSettings('repositories')} />}
            {mode === 'list' && !welcome && <FilterBar searchRef={search} query={query} onSearch={setQuery} busy={filteringItems}
              filters={filters} onChange={changeFilters} labels={labels} assignees={assignees} assigneeApplies={assigneeApplies} statusApplies={usesStatus(view)} openOnly={isOpenOnly(view)}
              items={data.items} repositories={data.repositories} login={login}
              repoSlugs={repoSlugs} onReset={resetFilters} onApplyQuery={applyFilterQuery}
              onSearchGitHub={custom => openLink(githubSearchUrl(custom, query, filters, view, repoSlugs))}
              onSaveView={canSaveView ? () => openModal({ type: 'save-view' }) : undefined} />}
            </div>

            {/* --panel-width is what the detail panel gets of its width here: a wide window leaves 320px of the list or board, and the panel's margin. */}
            <div className="@container relative isolate flex min-h-0 flex-1 [--project-bar:40px] [--panel-width:min(var(--detail-width),100cqw_-_16px)] min-[1000px]:[--panel-width:min(var(--detail-width),100cqw_-_328px)]">
              {/* Hidden, not removed, behind an expanded preview: it keeps its scroll position. */}
              <div className={cn('flex min-w-0 flex-1', expanded && panelShown && 'invisible')}>
                {mode === 'board' ? <ProjectBoardView state={project} filterRef={search} selectedUrl={preview?.subject.url ?? null} panelOpen={panelShown} onPreview={previewCard} />
                  : welcome ? <div className="plate rim flex min-w-0 flex-1 rounded-pane"><Welcome cli={cli} adding={addingFolder} onAddFolder={() => void addFolder()} onConnect={() => connect()} onOpenAccountSettings={() => openSettings('accounts')} /></div>
                    : <WorkList groups={groups} selected={selected} onSelect={selectListItem} collapsed={collapsed} onToggleGroup={toggleGroup}
                      checked={checked} onCheckedChange={setChecked} onTriage={listTriage}
                      showNotifications={view === 'notifications'}
                      loading={!isLoaded} filtering={filteringItems} empty={emptyList} className="min-w-0 flex-1" />}
              </div>
              <AnimatePresence initial={false}>
                {panelShown && <motion.aside key="panel" ref={detailPanel} aria-label="Detail panel"
                  className={cn('absolute z-30 flex flex-col', expanded ? 'inset-0 rounded-pane' : mode === 'board' ? 'top-(--project-bar) right-0 bottom-0 w-(--panel-width) rounded-pane' : 'inset-y-1.5 right-1.5 w-(--panel-width) rounded-[13px]')}
                  initial={reduceMotion ? false : { x: '106%' }} animate={{ x: 0 }}
                  exit={{ x: '106%', transition: reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeIn' } }}
                  transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
                  <div className="glass-float min-h-0 flex-1 rounded-[inherit]">
                    <Inspector key={`${login ?? ''}:${preview.subject.url}`} subject={preview.subject} info={preview.info} project={inProject(preview.subject.url)} activity={activity} login={login} compact={!expanded && detailWidth < 420}
                      repositoryId={preview.info?.item.repositoryId ?? data.repositories.find(repo => repo.slug === preview.subject.repo.toLowerCase())?.id}
                      expanded={expanded} onToggleExpand={() => setExpanded(!expanded)}
                      snoozeOpen={snoozeOpen} onSnoozeOpenChange={setSnoozeOpen}
                      onTriage={action => { if (preview.info) void triage(preview.info, action) }}
                      onOpenLink={openLink}
                      onClose={expanded ? () => setExpanded(false) : () => setPanelOpen(false)} onNotice={(message, error) => setNotice({ message, error })}
                      onCommands={setItemCommands} onProjectChange={project.update} onChanged={() => { if (preview.info) void sync(preview.info.item.repositoryId, true) }} />
                  </div>
                  {/* Beside the glass: a child that sticks out of it would widen the system's material. */}
                  {!expanded && <PaneResizer size={DETAIL} label="Resize detail panel" edge="left" width={detailWidth} onResize={setDetailWidth} />}
                </motion.aside>}
              </AnimatePresence>
            </div>
          </div>
        </>}

      <AnimatePresence>
        {modal?.type === 'save-view' && <SavedViewDialog key="save-view" {...form} rename={modal.rename} />}
        {modal?.type === 'connect' && <ConnectionDialog key="connect" {...form} repo={modal.repo} cli={cli}
          suggestions={cliRepositories.filter(slug => !data.repositories.some(repo => repo.slug === slug))} />}
        {modal?.type === 'remove-repository' && <FormDialog key="remove-repository" danger {...form}
          title="Remove repository?" submitLabel="Remove repository" busyLabel="Removing…">
          <p className="text-sm text-muted-foreground">
            Remove <strong className="font-medium text-foreground">{modal.repo.slug}</strong> and its synced data from GitDeck.
            Your local checkout and the repository on GitHub stay intact.
          </p>
        </FormDialog>}
      </AnimatePresence>

      {/* Not in AnimatePresence: it leaves at once, so the command it runs gets the focus. */}
      {paletteOpen && <CommandPalette commands={commands.filter(entry => entry.id !== 'palette')} onClose={() => setPaletteOpen(false)}
        onRun={id => window.setTimeout(() => runCommand.current(id, 'palette'), 0)} />}
    </div>

    {/* Outside the workspace, so clicking it keeps the panel open. It moves up while the workspace shows the comment bar or form,
        and stays under menus (z-40) and dialogs (z-50), which it would cover there. */}
    <AnimatePresence>
      {notice && <motion.div key={notice.message}
        className="fixed right-4 bottom-4 z-35 w-max max-w-[min(29rem,calc(100%-2rem))] peer-has-data-[comment=bar]:bottom-[76px] peer-has-data-[comment=form]:bottom-[200px]"
        initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
        transition={{ type: 'spring', stiffness: 460, damping: 34 }}>
        <Notice notice={notice} onDismiss={() => setNotice(null)} />
      </motion.div>}
    </AnimatePresence>
  </>
}
