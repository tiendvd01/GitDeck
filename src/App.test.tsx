import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Dashboard, ItemTriage, Repository, WorkItem } from '@/api'
import { fakeBoard, fakeIssue, fakePull } from '@/test/fixtures'
import { App } from './App'

// Every call is a fake: no test reaches GitHub or a real issue or pull request.
const api = vi.hoisted(() => ({
  dashboard: vi.fn(),
  sync: vi.fn(),
  githubCli: vi.fn(),
  githubCliRepositories: vi.fn(),
  t3LinkPrefix: vi.fn(),
  gitStatus: vi.fn(),
  gitStatusStamps: vi.fn(),
  projects: vi.fn(),
  projectBoard: vi.fn(),
  pin: vi.fn(),
  archive: vi.fn(),
  snooze: vi.fn(),
  markSeen: vi.fn(),
  actions: vi.fn(),
  itemDetails: vi.fn(),
  repoLabels: vi.fn(),
  repoPeople: vi.fn(),
  openLink: vi.fn(),
}))
vi.mock('@/api', () => ({ desktop: true, api }))

const repo: Repository = {
  id: 1, provider: 'github', host: 'github.com', slug: 'acme/widgets', webUrl: 'https://github.com/acme/widgets', defaultBranch: 'main',
  checkoutPath: null, hasToken: false, lastSyncedAt: '2026-01-05T00:00:00Z', syncError: null,
}
const item = (id: number, kind: WorkItem['kind'], number: number, title: string, url: string): WorkItem => ({
  id, repositoryId: 1, kind, number, title, body: '', state: 'open', author: 'ann', labels: [], assignees: [], url,
  updatedAt: '2026-01-03T00:00:00Z', baseRef: null, baseSha: null, headSha: null,
})
const fakeItems = [
  item(1, 'issue', 7, 'Widgets flicker', fakeIssue.url),
  item(2, 'pull_request', 42, 'Add the widget picker', fakePull.url),
  item(3, 'issue', 8, 'Picker loses focus', 'https://github.com/acme/widgets/issues/8'),
]
const seen = (itemId: number): ItemTriage => ({ itemId, pinnedAt: null, archivedAt: null, snoozedUntil: null, seenAt: '2026-01-03T00:00:00Z' })
/** Item 1 is unread; the other two were opened before. */
const fakeDashboard: Dashboard = { repositories: [repo], items: fakeItems, runs: [], pendingRuns: [], triage: [seen(2), seen(3)] }

// matchMedia for jsdom: only the wide-window query matches, and only while `wide` is set.
let wide = true
window.matchMedia = (query: string) => ({
  matches: wide && query.includes('min-width: 1000px'), media: query, onchange: null, dispatchEvent: () => false,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
}) as MediaQueryList

async function renderApp(options: { wide?: boolean } = {}) {
  wide = options.wide ?? true
  render(<App />)
  await screen.findByText('Widgets flicker')
}

const panel = () => screen.queryByRole('complementary', { name: 'Detail panel' })
const list = () => screen.getByRole('region', { name: 'Work items' })
const row = (title: string) => within(list()).getByText(title).closest('button')!
const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key, ...init })
const togglePanel = () => press('i', { code: 'KeyI', altKey: true, metaKey: true, ctrlKey: true })

async function openItem(title: string) {
  fireEvent.click(row(title))
  await waitFor(() => expect(panel()).toBeInTheDocument())
  return panel()!
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  api.dashboard.mockResolvedValue(fakeDashboard)
  api.sync.mockResolvedValue(fakeDashboard)
  api.githubCli.mockResolvedValue({ installed: true, login: 'ann', error: null })
  api.githubCliRepositories.mockResolvedValue([])
  api.t3LinkPrefix.mockResolvedValue(null)
  api.gitStatusStamps.mockResolvedValue([])
  api.actions.mockResolvedValue([])
  api.repoLabels.mockResolvedValue([])
  api.repoPeople.mockResolvedValue([])
  api.projects.mockResolvedValue([])
  api.projectBoard.mockResolvedValue(fakeBoard)
  api.itemDetails.mockImplementation(async (url: string) => url === fakePull.url ? fakePull
    : url === fakeIssue.url ? fakeIssue : { ...fakeIssue, number: 8, title: 'Picker loses focus', url })
  api.markSeen.mockImplementation(async (itemId: number, value: boolean) => value ? seen(itemId) : { ...seen(itemId), seenAt: null })
  api.archive.mockImplementation(async (itemId: number) => ({ ...seen(itemId), archivedAt: '2026-01-03T00:00:00Z' }))
})

afterEach(() => vi.useRealTimers())

describe('App with fake data', () => {
  it('lists the fake items with the panel closed', async () => {
    await renderApp()
    expect(screen.getByText('Add the widget picker')).toBeInTheDocument()
    expect(screen.getByText('Picker loses focus')).toBeInTheDocument()
    expect(panel()).toBeNull()
    expect(screen.queryByText('No item selected')).toBeNull()
  })
})

describe('Opening and closing the detail panel', () => {
  it('opens when an item is clicked', async () => {
    await renderApp()
    const open = await openItem('Add the widget picker')
    expect(row('Add the widget picker')).toHaveAttribute('aria-current', 'true')
    expect(await within(open).findByRole('heading', { name: 'Add the widget picker' })).toBeInTheDocument()
  })

  it('moves the selection with j without opening the panel or marking the item read', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await renderApp()
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    await act(async () => { vi.advanceTimersByTime(1000) })
    expect(panel()).toBeNull()
    expect(api.markSeen).not.toHaveBeenCalled()
  })

  it('marks an unread item read after it has been shown in the panel for 600ms', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await renderApp()
    await openItem('Widgets flicker')
    await act(async () => { vi.advanceTimersByTime(700) })
    expect(api.markSeen).toHaveBeenCalledWith(1, true)
  })

  it('follows the selection with j while open', async () => {
    await renderApp()
    const open = await openItem('Widgets flicker')
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).not.toHaveAttribute('aria-current'))
    const next = fakeItems.find(entry => row(entry.title).getAttribute('aria-current') === 'true')!
    expect(await within(open).findByRole('heading', { name: next.title })).toBeInTheDocument()
  })

  it('closes on Esc and keeps the selection', async () => {
    await renderApp()
    await openItem('Widgets flicker')
    press('Escape')
    await waitFor(() => expect(panel()).toBeNull())
    expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true')
  })

  it('opens on Enter when an item is selected', async () => {
    await renderApp()
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    press('Enter')
    await waitFor(() => expect(panel()).toBeInTheDocument())
  })

  it('toggles with ⌥⌘I only when an item is selected, and has no toolbar button', async () => {
    await renderApp()
    expect(screen.queryByRole('button', { name: /inspector/i })).toBeNull()
    togglePanel()
    expect(panel()).toBeNull()

    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    togglePanel()
    await waitFor(() => expect(panel()).toBeInTheDocument())
    togglePanel()
    await waitFor(() => expect(panel()).toBeNull())
  })

  it('closes with its close button', async () => {
    await renderApp()
    const open = await openItem('Widgets flicker')
    fireEvent.click(within(open).getByRole('button', { name: 'Close preview' }))
    await waitFor(() => expect(panel()).toBeNull())
  })

  it('closes when the only listed item is archived', async () => {
    api.dashboard.mockResolvedValue({ ...fakeDashboard, items: [fakeItems[0]], triage: [] })
    api.sync.mockResolvedValue({ ...fakeDashboard, items: [fakeItems[0]], triage: [] })
    await renderApp()
    await openItem('Widgets flicker')
    press('e')
    await waitFor(() => expect(api.archive).toHaveBeenCalledWith(1, true))
    await waitFor(() => expect(panel()).toBeNull())
  })
})

describe('Detail panel layout', () => {
  it('sits beside the list in a wide window with its own resize edge, and leaves the DOM when closed', async () => {
    await renderApp()
    expect(screen.queryByRole('separator', { name: 'Resize list' })).toBeNull()
    const open = await openItem('Widgets flicker')
    const edge = within(open).getByRole('separator', { name: 'Resize detail panel' })
    expect(edge).toHaveAttribute('aria-valuenow', '440')
    expect(document.querySelector('.bg-scrim\\/15')).toBeNull()
    press('Escape')
    // The panel slides out before it leaves the DOM.
    expect(panel()).toBeInTheDocument()
    await waitFor(() => expect(panel()).toBeNull())
  })

  it('opens a board card in the same panel, and ignores draft issue cards', async () => {
    localStorage.setItem('gitdeck.layout', JSON.stringify({ mode: 'board' }))
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    wide = true
    render(<App />)
    const draft = await screen.findByRole('button', { name: /Think about themes/ })
    fireEvent.click(draft)
    expect(panel()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Widgets flicker/ }))
    const open = await waitFor(() => panel()!)
    expect(within(open).getByRole('separator', { name: 'Resize detail panel' })).toBeInTheDocument()
  })

  it('shows the project as a board or a timeline from the sidebar', async () => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    await renderApp()
    const sidebar = screen.getByRole('navigation', { name: 'Sidebar' })
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Timeline' }))
    expect(await screen.findByRole('group', { name: 'Widgets roadmap timeline' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: 'Timeline' })).toHaveAttribute('aria-current', 'page')
    expect(JSON.parse(localStorage.getItem('gitdeck.project')!).layout).toBe('timeline')
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Board' }))
    expect(await screen.findByRole('region', { name: 'In Progress' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: 'Board' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens over the list with a backdrop in a narrow window', async () => {
    await renderApp({ wide: false })
    const open = await openItem('Widgets flicker')
    expect(within(open).getByRole('separator', { name: 'Resize detail panel' })).toBeInTheDocument()
    const backdrop = document.querySelector('.bg-scrim\\/15')!
    expect(backdrop).toBeInTheDocument()
    fireEvent.click(backdrop)
    await waitFor(() => expect(panel()).toBeNull())
  })

  it.each([[380, 'text-[15px]'], [600, 'text-[17px]']])('uses the compact title at %ipx', async (width, size) => {
    localStorage.setItem('gitdeck.detail-width', String(width))
    await renderApp()
    const open = await openItem('Widgets flicker')
    expect(await within(open).findByRole('heading', { name: 'Widgets flicker' })).toHaveClass(size)
  })
})
