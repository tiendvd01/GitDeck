import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { flushSync } from 'react-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiAction, Dashboard, ItemDetails, ItemTriage, NotifiedEvent, NotifiedThread, ProjectCard, Repository, WorkItem } from '@/api'
import { fakeBoard, fakeIssue, fakePull } from '@/test/fixtures'
import { App } from './App'
import { inboxViews } from './features/work-items/triage'

// Every call is a fake: no test reaches GitHub or a real issue or pull request.
const api = vi.hoisted(() => ({
  dashboard: vi.fn(),
  removeRepository: vi.fn(),
  sync: vi.fn(),
  githubCli: vi.fn(),
  githubCliAccounts: vi.fn(),
  githubCliRepositories: vi.fn(),
  gitStatus: vi.fn(),
  gitStatusStamps: vi.fn(),
  projects: vi.fn(),
  projectBoard: vi.fn(),
  setProjectField: vi.fn(),
  pin: vi.fn(),
  archive: vi.fn(),
  snooze: vi.fn(),
  markSeen: vi.fn(),
  aiActions: vi.fn(),
  saveAiAction: vi.fn(),
  removeAiAction: vi.fn(),
  openT3Item: vi.fn(),
  itemDetails: vi.fn(),
  pullFiles: vi.fn(async () => []),
  repoLabels: vi.fn(),
  repoPeople: vi.fn(),
  setOpen: vi.fn(),
  addComment: vi.fn(),
  openLink: vi.fn(),
  onMenu: vi.fn(),
  setBadge: vi.fn(async () => {}),
  notificationSettings: vi.fn(),
  saveNotificationSettings: vi.fn(),
  onNotified: vi.fn((_handler: () => void) => () => {}),
  onOpenActivity: vi.fn((_handler: (activity: NotifiedThread) => void) => () => {}),
}))
vi.mock('@/api', () => ({ desktop: true, api }))

const repo: Repository = {
  id: 1, provider: 'github', host: 'github.com', slug: 'acme/widgets', webUrl: 'https://github.com/acme/widgets', defaultBranch: 'main',
  checkoutPath: null, hasToken: false, lastSyncedAt: '2026-01-05T00:00:00Z', syncError: null,
}
const item = (id: number, kind: WorkItem['kind'], number: number, title: string, url: string): WorkItem => ({
  id, repositoryId: 1, kind, number, title, body: '', state: 'open', author: 'ann', labels: [], assignees: [], url,
  updatedAt: '2026-01-03T00:00:00Z', baseRef: null, baseSha: null, headSha: null,
  requestedReviewers: [], reviewDecision: null, checks: null,
})
const fakeItems = [
  item(1, 'issue', 7, 'Widgets flicker', fakeIssue.url),
  item(2, 'pull_request', 42, 'Add the widget picker', fakePull.url),
  item(3, 'issue', 8, 'Picker loses focus', 'https://github.com/acme/widgets/issues/8'),
]
const seen = (itemId: number): ItemTriage => ({ itemId, pinnedAt: null, archivedAt: null, snoozedUntil: null, seenAt: '2026-01-03T00:00:00Z' })
/** Item 1 is unread; the other two were opened before. */
const fakeDashboard: Dashboard = { repositories: [repo], items: fakeItems, runs: [], pendingRuns: [], triage: [seen(2), seen(3)], notifications: [] }

// matchMedia for jsdom: only the wide-window query matches, and only while `wide` is set.
let wide = true
window.matchMedia = (query: string) => ({
  matches: wide && query.includes('min-width: 1000px'), media: query, onchange: null, dispatchEvent: () => false,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
}) as MediaQueryList

async function renderApp(options: { wide?: boolean } = {}) {
  wide = options.wide ?? true
  const app = render(<App />)
  await screen.findByText('Widgets flicker')
  return app
}

const panel = () => screen.queryByRole('complementary', { name: 'Detail panel' })
const list = () => screen.getByRole('region', { name: 'Work items' })
const row = (title: string) => within(list()).getByText(title).closest('button')!
const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key, ...init })
const togglePanel = () => press('i', { code: 'KeyI', altKey: true, metaKey: true, ctrlKey: true })
// jsdom is not a Mac, so the command key is Ctrl.
const mod = (key: string, init: KeyboardEventInit = {}) => press(key, { ctrlKey: true, ...init })
/** Stands in for the macOS menu bar: calls the app with the id of a menu item. */
let chooseMenu: (id: string) => void = () => {}
const sidebar = () => screen.queryByRole('navigation', { name: 'Sidebar' })
const palette = () => screen.queryByRole('combobox', { name: 'Search commands' })
const paletteTitles = () => screen.getAllByRole('option').map(option => option.firstChild?.textContent)

async function openItem(title: string) {
  fireEvent.click(row(title))
  await waitFor(() => expect(panel()).toBeInTheDocument())
  return panel()!
}

const defaultActions: AiAction[] = ([
  [1, 'pull_request', 'Summarize pull request', 'Summarize this PR.\n\nLink: {{pr_link}}'],
  [2, 'pull_request', 'Review changes', 'Review this PR.\n\nLink: {{pr_link}}'],
  [3, 'issue', 'Summarize issue', 'Summarize this issue.\n\nLink: {{issue_link}}'],
] as const).map(([id, kind, name, prompt]) => ({ id, repositoryId: null, kind, name, prompt, defaultPrompt: prompt }))

/** Keeps AI actions in memory the way the backend stores them. */
function storeAiActions() {
  let stored = defaultActions
  const available = (action: AiAction, repoId?: number) => action.repositoryId === null || action.repositoryId === repoId
  api.aiActions.mockImplementation(async (repoId?: number) => stored.filter(action => available(action, repoId)))
  api.saveAiAction.mockImplementation(async (repoId: number | undefined, input: Pick<AiAction, 'kind' | 'name' | 'prompt'>, id?: number) => {
    const previous = stored.find(action => action.id === id)
    const saved = { ...(previous ?? { id: 25, repositoryId: repoId ?? null, defaultPrompt: null }), ...input }
    stored = previous ? stored.map(action => action.id === id ? saved : action) : [...stored, saved]
    return saved
  })
  api.removeAiAction.mockImplementation(async (_repoId: number | undefined, id: number) => { stored = stored.filter(action => action.id !== id) })
}

/** What the first load and every sync answer with. */
function answerWith(dashboard: Partial<Dashboard>) {
  const value = { ...fakeDashboard, ...dashboard }
  api.dashboard.mockResolvedValue(value)
  api.sync.mockResolvedValue(value)
}

/** A click on an OS notification or a tray menu item sends its activity. */
async function openFromNotification(url: string, event: Partial<NotifiedThread> = {}) {
  act(() => api.onOpenActivity.mock.calls[0][0]({ eventId: 'assign', url, repo: 'acme/widgets', number: 42, title: '', event: 'assign',
    actor: 'bob', updatedAt: '2026-01-03T00:00:00Z', ...event }))
  await waitFor(() => expect(panel()).toBeInTheDocument())
  return panel()!
}

function openSettingsPage(name: string) {
  mod(',')
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', { name }))
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  api.dashboard.mockResolvedValue(fakeDashboard)
  api.sync.mockResolvedValue(fakeDashboard)
  api.githubCli.mockResolvedValue({ installed: true, login: 'ann', error: null })
  api.githubCliAccounts.mockResolvedValue(['ann'])
  api.githubCliRepositories.mockResolvedValue([])
  api.aiActions.mockResolvedValue(defaultActions)
  api.gitStatusStamps.mockResolvedValue([])
  api.repoLabels.mockResolvedValue([])
  api.repoPeople.mockResolvedValue([])
  api.projects.mockResolvedValue([])
  api.projectBoard.mockResolvedValue(fakeBoard)
  api.itemDetails.mockImplementation(async (url: string) => url === fakePull.url ? fakePull
    : url === fakeIssue.url ? fakeIssue : { ...fakeIssue, number: 8, summary: { ...fakeIssue.summary, title: 'Picker loses focus' }, url })
  api.markSeen.mockImplementation(async (itemId: number, value: boolean) => value ? seen(itemId) : { ...seen(itemId), seenAt: null })
  api.pin.mockImplementation(async (itemId: number, value: boolean) => ({ ...seen(itemId), pinnedAt: value ? '2026-01-03T00:00:00Z' : null }))
  api.archive.mockImplementation(async (itemId: number) => ({ ...seen(itemId), archivedAt: '2026-01-03T00:00:00Z' }))
  api.onMenu.mockImplementation((handler: (id: string) => void) => { chooseMenu = handler; return () => {} })
})

afterEach(() => vi.useRealTimers())

describe('App with fake data', () => {
  it.each([
    ['Summarize issue', 'Widgets flicker', fakeIssue.url, 'issue', 'Review changes'],
    ['Summarize pull request', 'Add the widget picker', fakePull.url, 'pull_request', 'Summarize issue'],
    ['Review changes', 'Add the widget picker', fakePull.url, 'pull_request', 'Summarize issue'],
  ] as const)('opens T3 directly when selecting %s', async (template, title, url, kind, otherTemplate) => {
    const customPrompt = 'Describe the impact.\nList questions for the author.'
    api.openT3Item.mockResolvedValue(undefined)
    api.aiActions.mockResolvedValue([
      ...defaultActions,
      { id: 11, repositoryId: repo.id, kind, name: 'Describe impact', prompt: customPrompt, defaultPrompt: null },
      { id: 12, repositoryId: repo.id, kind: kind === 'issue' ? 'pull_request' : 'issue', name: 'Other item type', prompt: 'Not relevant here.', defaultPrompt: null },
    ])
    await renderApp()
    const preview = await openItem(title)
    fireEvent.click(within(preview).getByRole('button', { name: 'Action with AI' }))
    const popover = within(screen.getByRole('dialog', { name: 'Action with AI' }))
    const menu = within(popover.getByRole('group', { name: 'T3 Code' }))
    expect(await menu.findByRole('button', { name: 'Describe impact' })).toBeVisible()
    expect(api.aiActions).toHaveBeenCalledWith(repo.id)
    expect(menu.queryByRole('button', { name: otherTemplate })).toBeNull()
    expect(menu.queryByRole('button', { name: 'Other item type' })).toBeNull()
    expect(popover.queryByRole('button', { name: /Open in T3/ })).toBeNull()

    fireEvent.click(menu.getByRole('button', { name: template }))
    const { prompt } = defaultActions.find(action => action.name === template)!
    await waitFor(() => expect(api.openT3Item).toHaveBeenCalledExactlyOnceWith(url, prompt))
    expect(screen.queryByRole('dialog', { name: template })).toBeNull()
  }, 10_000)

  it('dismisses the AI menu before the panel and leaves the old shortcut inactive', async () => {
    const user = userEvent.setup()
    await renderApp()
    const preview = await openItem('Widgets flicker')
    const button = within(preview).getByRole('button', { name: 'Action with AI' })
    await user.click(button)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Action with AI' })).toBeNull())
    await waitFor(() => expect(button).toHaveFocus())
    expect(panel()).toBeInTheDocument()
    mod('t')
    expect(api.openT3Item).not.toHaveBeenCalled()
  })

  it('reports a provider launch error and lets the action run again', async () => {
    api.openT3Item.mockRejectedValueOnce('Could not open T3 Code.').mockResolvedValueOnce(undefined)
    await renderApp()
    const preview = await openItem('Add the widget picker')
    const menu = within(preview).getByRole('button', { name: 'Action with AI' })
    const launchReview = async () => {
      await waitFor(() => expect(menu).toBeEnabled())
      fireEvent.click(menu)
      fireEvent.click(await screen.findByRole('button', { name: 'Review changes' }))
    }
    await launchReview()
    expect(await screen.findByText('Could not open T3 Code.')).toBeVisible()
    await launchReview()
    await waitFor(() => expect(api.openT3Item).toHaveBeenCalledTimes(2))
    expect(api.openT3Item).toHaveBeenLastCalledWith(fakePull.url, defaultActions[1].prompt)
  })

  it('edits a default action from one project and uses it on PRs in both', async () => {
    const other = { ...repo, id: 2, slug: 'acme/gadgets', webUrl: 'https://github.com/acme/gadgets' }
    const otherPull = { ...item(4, 'pull_request', 3, 'Add the gadget picker', `${other.webUrl}/pull/3`), repositoryId: other.id }
    const otherDetails = { ...fakePull, repo: other.slug, url: otherPull.url, number: otherPull.number, summary: { ...fakePull.summary, title: otherPull.title } }
    const dashboard = { ...fakeDashboard, repositories: [repo, other], items: [...fakeItems, otherPull] }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    api.itemDetails.mockImplementation(async (url: string) => url === otherPull.url ? otherDetails : fakePull)
    api.openT3Item.mockResolvedValue(undefined)
    storeAiActions()
    const prompt = 'Review this PR.\nLink: {{pr_link}}\nList missing tests.'
    await renderApp()
    openSettingsPage('Repositories')
    const projects = within(screen.getByRole('navigation', { name: 'Repositories' }))
    expect(projects.getByRole('button', { name: repo.slug })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(projects.getByRole('button', { name: other.slug }))
    expect(projects.getByRole('button', { name: other.slug })).toHaveAttribute('aria-current', 'true')
    expect(screen.queryByRole('region', { name: repo.slug })).toBeNull()
    const project = within(screen.getByRole('region', { name: other.slug }))
    expect(project.getByRole('heading', { name: 'Local checkout' })).toBeVisible()

    for (const { name } of defaultActions) expect(await project.findByRole('button', { name: `Edit ${name}` })).toBeVisible()
    fireEvent.click(project.getByRole('button', { name: 'Edit Review changes' }))
    const editor = within(screen.getByRole('dialog', { name: 'Edit AI action' }))
    expect(editor.getByText('Changes apply to every repository.')).toBeVisible()
    expect(editor.queryByRole('button', { name: 'Reset prompt' })).toBeNull()
    fireEvent.change(editor.getByRole('textbox', { name: 'Prompt' }), { target: { value: prompt } })
    fireEvent.click(editor.getByRole('button', { name: 'Save action' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit AI action' })).toBeNull())
    expect(api.saveAiAction).toHaveBeenLastCalledWith(other.id, { kind: 'pull_request', name: 'Review changes', prompt }, 2)
    fireEvent.click(screen.getByRole('button', { name: /^Back/ }))

    for (const pull of [fakeItems[1], otherPull]) {
      const preview = await openItem(pull.title)
      const menu = within(preview).getByRole('button', { name: 'Action with AI' })
      await waitFor(() => expect(menu).toBeEnabled())
      fireEvent.click(menu)
      fireEvent.click(await screen.findByRole('button', { name: 'Review changes' }))
      await waitFor(() => expect(api.openT3Item).toHaveBeenLastCalledWith(pull.url, prompt))
    }

    openSettingsPage('AI actions')
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Review changes' }))
    const reset = within(screen.getByRole('dialog', { name: 'Edit AI action' }))
    expect(reset.getByRole('textbox', { name: 'Prompt' })).toHaveValue(prompt)
    fireEvent.click(reset.getByRole('button', { name: 'Reset prompt' }))
    expect(reset.getByRole('textbox', { name: 'Prompt' })).toHaveValue(defaultActions[1].prompt)
    fireEvent.click(reset.getByRole('button', { name: 'Save action' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit AI action' })).toBeNull())
    expect(api.saveAiAction).toHaveBeenLastCalledWith(undefined, { kind: 'pull_request', name: 'Review changes', prompt: defaultActions[1].prompt }, 2)
  }, 15_000)

  it('creates, edits and removes a repository AI action from Settings', async () => {
    storeAiActions()
    api.openT3Item.mockResolvedValue(undefined)
    await renderApp()

    const projectSettings = () => within(screen.getByRole('region', { name: repo.slug }))
    openSettingsPage('Repositories')
    fireEvent.click(await projectSettings().findByRole('button', { name: 'New action' }))
    const settings = within(screen.getByRole('dialog', { name: 'New AI action' }))
    fireEvent.change(settings.getByRole('combobox', { name: 'Copy from' }), { target: { value: '2' } })
    expect(settings.getByRole('textbox', { name: 'Name' })).toHaveValue('Review changes')
    expect(settings.getByRole('combobox', { name: 'Available on' })).toHaveValue('pull_request')
    expect(settings.getByRole('textbox', { name: 'Prompt' })).toHaveValue(defaultActions[1].prompt)
    const prompt = 'Review handling of empty results.\nSuggest a test.'
    fireEvent.change(settings.getByRole('textbox', { name: 'Name' }), { target: { value: 'Check empty results' } })
    fireEvent.change(settings.getByRole('textbox', { name: 'Prompt' }), { target: { value: prompt } })
    api.saveAiAction.mockRejectedValueOnce('Could not save the AI action. Try again.')
    fireEvent.click(settings.getByRole('button', { name: 'Save action' }))
    expect(await settings.findByRole('alert')).toHaveTextContent('Try again.')
    expect(settings.getByRole('textbox', { name: 'Prompt' })).toHaveValue(prompt)
    fireEvent.click(settings.getByRole('button', { name: 'Save action' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New AI action' })).toBeNull())
    expect(projectSettings().getByRole('button', { name: 'Edit Check empty results' })).toBeVisible()
    expect(api.saveAiAction).toHaveBeenLastCalledWith(repo.id, { kind: 'pull_request', name: 'Check empty results', prompt }, undefined)
    fireEvent.click(screen.getByRole('button', { name: /^Back/ }))

    const preview = await openItem('Add the widget picker')
    fireEvent.click(within(preview).getByRole('button', { name: 'Action with AI' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Check empty results' }))
    await waitFor(() => expect(api.openT3Item).toHaveBeenCalledExactlyOnceWith(fakePull.url, prompt))
    expect(screen.queryByRole('dialog', { name: 'Check empty results' })).toBeNull()

    openSettingsPage('Repositories')
    fireEvent.click(await projectSettings().findByRole('button', { name: 'Edit Check empty results' }))
    const editor = within(screen.getByRole('dialog', { name: 'Edit AI action' }))
    expect(editor.getByRole('textbox', { name: 'Prompt' })).toHaveValue(prompt)
    fireEvent.change(editor.getByRole('combobox', { name: 'Available on' }), { target: { value: 'issue' } })
    fireEvent.change(editor.getByRole('textbox', { name: 'Prompt' }), { target: { value: 'Check issue details.' } })
    fireEvent.click(editor.getByRole('button', { name: 'Save action' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit AI action' })).toBeNull())
    fireEvent.click(projectSettings().getByRole('button', { name: 'Edit Check empty results' }))
    expect(api.saveAiAction).toHaveBeenLastCalledWith(repo.id, { kind: 'issue', name: 'Check empty results', prompt: 'Check issue details.' }, 25)
    const reopened = within(screen.getByRole('dialog', { name: 'Edit AI action' }))
    fireEvent.click(reopened.getByRole('button', { name: 'Remove…' }))
    fireEvent.click(reopened.getByRole('button', { name: 'Remove action' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit AI action' })).toBeNull())
    expect(projectSettings().queryByRole('button', { name: 'Edit Check empty results' })).toBeNull()
    expect(projectSettings().getByRole('button', { name: 'Edit Review changes' })).toBeVisible()
    expect(api.removeAiAction).toHaveBeenCalledWith(repo.id, 25)
  }, 10_000)

  it('lists the fake items with the panel closed', async () => {
    await renderApp()
    expect(screen.getByText('Add the widget picker')).toBeInTheDocument()
    expect(screen.getByText('Picker loses focus')).toBeInTheDocument()
    expect(panel()).toBeNull()
    expect(screen.queryByText('No item selected')).toBeNull()
  })

  it('searches the label and assignee filters and shows avatars for assignees', async () => {
    const dashboard = { ...fakeDashboard, items: [
      { ...fakeItems[0], labels: ['bug'], assignees: ['sora-tien'] },
      { ...fakeItems[1], labels: ['enhancement'], assignees: ['sora-tien'] },
      { ...fakeItems[2], labels: ['bug'], assignees: ['ann'] },
    ] }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    const user = userEvent.setup()
    await renderApp()

    const label = screen.getByRole('button', { name: 'Label All labels' })
    await user.click(label)
    const labelSearch = screen.getByRole('combobox', { name: 'Search labels' })
    expect(labelSearch).toHaveFocus()
    await user.type(labelSearch, 'BUG')
    expect(screen.getAllByRole('option')).toEqual([screen.getByRole('option', { name: 'bug' })])
    await user.keyboard('{ArrowDown}{Enter}')
    expect(label).toHaveAccessibleName('Label bug')
    await waitFor(() => expect(label).toHaveFocus())
    expect(within(list()).queryByText('Add the widget picker')).not.toBeInTheDocument()

    let assignee = screen.getByRole('button', { name: 'Assignee Anyone' })
    await user.click(assignee)
    const assigneeSearch = screen.getByRole('combobox', { name: 'Search assignees' })
    expect(assigneeSearch).toHaveFocus()
    await user.type(assigneeSearch, 'unknown')
    expect(within(screen.getByRole('dialog', { name: 'Assignee filter' })).getByRole('status')).toHaveTextContent('No matches')
    await user.clear(assigneeSearch)
    await user.type(assigneeSearch, 'tien')
    const person = screen.getByRole('option', { name: 'sora-tien' })
    expect(within(person).getByRole('img', { hidden: true })).toHaveAttribute('aria-label', 'sora-tien')
    await user.click(person)
    expect(assignee).toHaveAccessibleName('Assignee sora-tien')
    expect(within(assignee).getByRole('img', { hidden: true })).toHaveAttribute('aria-label', 'sora-tien')
    expect(within(list()).queryByText('Picker loses focus')).not.toBeInTheDocument()

    const nav = within(sidebar()!)
    await user.click(nav.getByRole('button', { name: /^Created by me/ }))
    expect(screen.queryByRole('button', { name: /^Assignee / })).not.toBeInTheDocument()
    expect(row('Picker loses focus')).toBeVisible()
    expect(row('Widgets flicker')).toBeVisible()
    await user.click(nav.getByRole('button', { name: /^Assigned to me/ }))
    expect(screen.queryByRole('button', { name: /^Assignee / })).not.toBeInTheDocument()
    expect(row('Picker loses focus')).toBeVisible()
    expect(within(list()).queryByText('Widgets flicker')).not.toBeInTheDocument()
    const more = screen.getByRole('button', { name: 'More filters' })
    await user.click(more)
    const advanced = within(screen.getByRole('group', { name: 'Advanced filters' }))
    const query = advanced.getByRole('combobox', { name: 'Filter query' })
    expect(query).toHaveValue('is:open label:bug sort:updated-desc')
    fireEvent.change(query, { target: { value: 'assignee:sora-tien' } })
    await user.click(advanced.getByRole('button', { name: 'Apply' }))
    expect(advanced.getByRole('alert')).toHaveTextContent('Assignee filters are available in other Inbox views.')
    expect(row('Picker loses focus')).toBeVisible()
    await user.click(more)
    await user.click(nav.getByRole('button', { name: /^All/ }))
    assignee = screen.getByRole('button', { name: 'Assignee sora-tien' })
    expect(within(list()).queryByText('Picker loses focus')).not.toBeInTheDocument()

    await user.click(assignee)
    expect(screen.getByRole('combobox', { name: 'Search assignees' })).toHaveValue('')
    expect(screen.getByRole('option', { name: 'sora-tien', selected: true })).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(assignee).toHaveFocus())
    await user.click(assignee)
    await user.click(screen.getByRole('option', { name: 'Anyone' }))
    expect(assignee).toHaveAccessibleName('Assignee Anyone')
    expect(within(list()).getByText('Picker loses focus')).toBeVisible()
  })

  it('ignores assignee filters in Review requests', async () => {
    const dashboard = { ...fakeDashboard, items: [
      { ...fakeItems[0], assignees: ['ann'] },
      { ...fakeItems[1], assignees: ['bob'], requestedReviewers: ['ann'] },
    ] }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    const user = userEvent.setup()
    await renderApp()

    await user.click(screen.getByRole('button', { name: 'Assignee Anyone' }))
    await user.click(screen.getByRole('option', { name: 'ann' }))
    expect(within(list()).queryByText('Add the widget picker')).not.toBeInTheDocument()

    await user.click(within(sidebar()!).getByRole('button', { name: /^Review requests/ }))
    expect(screen.queryByRole('button', { name: /^Assignee / })).not.toBeInTheDocument()
    expect(row('Add the widget picker')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'More filters' }))
    const advanced = within(screen.getByRole('group', { name: 'Advanced filters' }))
    const query = advanced.getByRole('combobox', { name: 'Filter query' })
    expect(query).toHaveValue('is:open sort:updated-desc')
    fireEvent.change(query, { target: { value: 'no:assignee' } })
    await user.click(advanced.getByRole('button', { name: 'Apply' }))
    expect(advanced.getByRole('alert')).toHaveTextContent('Assignee filters are available in other Inbox views.')
    expect(row('Add the widget picker')).toBeVisible()
  })

  it('always lists open pull requests in Review requests, without a status choice', async () => {
    const dashboard = { ...fakeDashboard, items: [fakeItems[0], { ...fakeItems[1], requestedReviewers: ['ann'], labels: ['ui'] }] }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    const user = userEvent.setup()
    await renderApp()
    const nav = within(sidebar()!)

    await user.click(screen.getByRole('radio', { name: 'Closed' }))
    expect(within(list()).queryByText('Add the widget picker')).not.toBeInTheDocument()

    await user.click(nav.getByRole('button', { name: /^Review requests/ }))
    expect(screen.queryByRole('radiogroup', { name: 'Status' })).not.toBeInTheDocument()
    expect(screen.queryByText('All statuses')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reset filter options' })).not.toBeInTheDocument()
    expect(row('Add the widget picker')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'More filters' }))
    const advanced = within(screen.getByRole('group', { name: 'Advanced filters' }))
    const query = advanced.getByRole('combobox', { name: 'Filter query' })
    const apply = async (value: string) => {
      fireEvent.change(query, { target: { value } })
      await user.click(advanced.getByRole('button', { name: 'Apply' }))
    }
    await apply('is:merged')
    expect(advanced.getByRole('alert')).toHaveTextContent('This view includes open pull requests only.')
    await apply('label:ui')
    expect(query).toHaveValue('is:open label:ui sort:updated-desc')
    expect(row('Add the widget picker')).toBeVisible()

    await user.click(nav.getByRole('button', { name: /^All/ }))
    expect(screen.getByRole('radio', { name: 'Closed' })).toBeChecked()

    await user.click(nav.getByRole('button', { name: /^Review requests/ }))
    await apply('is:draft')
    expect(within(list()).queryByText('Add the widget picker')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset filter options' }))
    expect(row('Add the widget picker')).toBeVisible()
  })
})

it('runs the toolbar sync after a background sync already in progress', async () => {
  const herdsmanDashboard = {
    ...fakeDashboard,
    repositories: [{ ...repo, slug: 'tiendvd01/herdsman' }],
    items: [],
  }
  api.dashboard.mockResolvedValue(herdsmanDashboard)
  api.sync.mockResolvedValue(herdsmanDashboard)
  let finishBackground!: (dashboard: Dashboard) => void
  api.sync.mockImplementationOnce(() => new Promise<Dashboard>(resolve => { finishBackground = resolve }))
  render(<App />)
  await waitFor(() => expect(api.sync).toHaveBeenCalledWith(null, true))

  const button = screen.getByRole('button', { name: 'Sync now' })
  expect(button).toBeEnabled()
  fireEvent.click(button)
  expect(button).toBeDisabled()
  expect(api.sync).toHaveBeenCalledTimes(1)

  await act(async () => finishBackground(herdsmanDashboard))
  await waitFor(() => expect(api.sync).toHaveBeenNthCalledWith(2, null, false))
  expect(await screen.findByText('Repositories synced.')).toBeVisible()
})

it('shares the loaded GitHub accounts between the sidebar and Settings until refreshed', async () => {
  await renderApp()
  const trigger = screen.getByRole('button', { name: 'Switch GitHub account, current account @ann' })
  await waitFor(() => expect(trigger).toBeEnabled())
  fireEvent.click(trigger)
  expect(screen.getByRole('button', { name: '@ann' })).toBeVisible()
  fireEvent.click(trigger)
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: 'Account settings' }))
  expect(screen.getByRole('heading', { name: 'Account settings' })).toBeVisible()
  expect(screen.getByRole('heading', { name: '1 GitHub account' })).toBeVisible()
  expect(api.githubCliAccounts).toHaveBeenCalledOnce()

  api.githubCliAccounts.mockResolvedValue(['ann', 'work'])
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(screen.getByRole('heading', { name: '1 GitHub account' })).toBeVisible()
  expect(await screen.findByRole('heading', { name: '2 GitHub accounts' })).toBeVisible()
  expect(api.githubCliAccounts).toHaveBeenCalledTimes(2)
})

describe('Repository removal', () => {
  it('removes a selected repository from the sidebar context menu after confirmation', async () => {
    api.removeRepository.mockResolvedValue({ ...fakeDashboard, repositories: [], items: [], triage: [] })
    await renderApp()
    const repository = within(sidebar()!).getByRole('button', { name: /^widgets/ })
    fireEvent.click(repository)
    fireEvent.contextMenu(repository)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove repository…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove repository?' })
    expect(within(dialog).getByText('acme/widgets')).toBeInTheDocument()
    expect(api.removeRepository).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove repository' }))
    expect(await screen.findByText('acme/widgets removed from GitDeck.')).toBeInTheDocument()
    expect(api.removeRepository).toHaveBeenCalledWith(repo.id)
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(within(sidebar()!).queryByRole('button', { name: /^widgets/ })).toBeNull()
    expect(screen.queryByText('Widgets flicker')).toBeNull()
  })

  it('asks for confirmation with a red button instead of the filled one', async () => {
    await renderApp()
    openSettingsPage('Repositories')
    fireEvent.click(screen.getByRole('button', { name: 'Remove repository…' }))
    const confirm = within(await screen.findByRole('dialog', { name: 'Remove repository?' })).getByRole('button', { name: 'Remove repository' })
    expect(confirm).toHaveClass('text-destructive')
    expect(confirm).not.toHaveClass('bg-primary-solid')
  })

  it('leaves the window clickable once the dialog opened from the context menu closes', async () => {
    await renderApp()
    fireEvent.contextMenu(within(sidebar()!).getByRole('button', { name: /^widgets/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove repository…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove repository?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(document.body).not.toHaveStyle({ pointerEvents: 'none' })
  })

  it('keeps the repository in Settings when removal fails and allows a retry', async () => {
    api.removeRepository.mockRejectedValueOnce('Could not remove the saved token.')
      .mockResolvedValueOnce({ ...fakeDashboard, repositories: [], items: [], triage: [] })
    await renderApp()
    expect(within(sidebar()!).queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument()
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /Switch GitHub account/ }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'GitHub accounts' })).getByRole('button', { name: 'Settings' }))
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeVisible()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', { name: 'Repositories' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove repository…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove repository?' })
    const confirm = within(dialog).getByRole('button', { name: 'Remove repository' })
    fireEvent.click(confirm)
    expect(await within(dialog).findByText('Could not remove the saved token.')).toBeInTheDocument()
    fireEvent.click(confirm)
    expect(await screen.findByText('Add your first repository')).toBeInTheDocument()
    expect(api.removeRepository).toHaveBeenCalledTimes(2)
  })
})

describe('Row and batch actions', () => {
  const batch = () => screen.queryByRole('toolbar', { name: 'Selected items' })
  const selectAll = () => screen.queryByRole<HTMLInputElement>('checkbox', { name: 'Select all items' })

  it('acts on one row from its hover actions', async () => {
    await renderApp()
    const actions = within(await screen.findByRole('group', { name: 'Actions for Widgets flicker' }))
    fireEvent.click(actions.getByRole('button', { name: 'Mark as read' }))
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith(1, true))
    expect(api.markSeen).toHaveBeenCalledTimes(1)
    expect(panel()).toBeNull()
  })

  it('reads an item on opening it that was marked unread from its row', async () => {
    await renderApp()
    const actions = within(await screen.findByRole('group', { name: 'Actions for Picker loses focus' }))
    fireEvent.click(actions.getByRole('button', { name: 'Mark as unread' }))
    await waitFor(() => expect(row('Picker loses focus')).toHaveTextContent('Unread:'))
    await openItem('Picker loses focus')
    await waitFor(() => expect(row('Picker loses focus')).not.toHaveTextContent('Unread:'))
  })

  it('shows batch actions only while items are checked', async () => {
    await renderApp()
    await screen.findByRole('checkbox', { name: 'Select Widgets flicker' })
    expect(batch()).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Widgets flicker' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Picker loses focus' }))
    const bar = within(batch()!)
    expect(bar.getByText('2 selected')).toBeInTheDocument()

    fireEvent.click(bar.getByRole('button', { name: /Mark as read/ }))
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledTimes(2))
    expect(api.markSeen).toHaveBeenCalledWith(1, true)
    expect(api.markSeen).toHaveBeenCalledWith(3, true)

    fireEvent.click(bar.getByRole('button', { name: /^Archive/ }))
    await waitFor(() => expect(api.archive).toHaveBeenCalledTimes(2))
    expect(api.archive).toHaveBeenCalledWith(1, true)
    expect(api.archive).toHaveBeenCalledWith(3, true)
    // The archived rows leave the list, and with them the selection.
    await waitFor(() => expect(batch()).toBeNull())
    expect(await screen.findByText('Archived 2 items. They come back when they change.')).toBeInTheDocument()
  })

  it('selects all of the rows on screen, not those in a collapsed group', async () => {
    const others = [4, 5].map(id => ({ ...item(id, 'issue', id + 6, `Old report ${id}`, `https://github.com/acme/widgets/issues/${id + 6}`), author: 'bob' }))
    const dashboard = { ...fakeDashboard, items: [...fakeItems, ...others], triage: [2, 3, 4, 5].map(seen) }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    await renderApp()
    fireEvent.click(screen.getByRole('button', { name: /^Everything else/ }))
    fireEvent.click(selectAll()!)
    expect(within(batch()!).getByText('3 selected')).toBeInTheDocument()
    expect(selectAll()).toBeChecked()

    fireEvent.click(within(batch()!).getByRole('button', { name: /^Archive/ }))
    await waitFor(() => expect(batch()).toBeNull())
    expect(api.archive.mock.calls.map(([id]) => id).sort()).toEqual([1, 2, 3])
  })

  it('selects every row when none is checked, and clears the selection when some or all are', async () => {
    await renderApp()
    const box = selectAll()!
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(within(batch()!).getByText('3 selected')).toBeInTheDocument()
    expect(box).toBeChecked()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Widgets flicker' }))
    expect(within(batch()!).getByText('2 selected')).toBeInTheDocument()
    expect(box).toBePartiallyChecked()
    fireEvent.click(box)
    expect(batch()).toBeNull()
    expect(box).not.toBeChecked()
    expect(box).not.toBePartiallyChecked()

    fireEvent.click(box)
    fireEvent.click(box)
    expect(batch()).toBeNull()
  })

  it('has nothing to select while every group is collapsed or the list is empty', async () => {
    await renderApp()
    for (const group of [/^Needs you/, /^Yours/]) fireEvent.click(screen.getByRole('button', { name: group }))
    expect(selectAll()).toBeDisabled()
    expect(selectAll()).not.toBeChecked()
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Archived/ }))
    expect(selectAll()).toBeNull()
  })

  it('unchecks the rows of a group that collapses', async () => {
    await renderApp()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Add the widget picker' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Picker loses focus' }))
    expect(within(batch()!).getByText('2 selected')).toBeInTheDocument()
    const group = screen.getByRole('button', { name: /^Yours/ })
    fireEvent.click(group)
    expect(batch()).toBeNull()
    fireEvent.click(group)
    expect(screen.getByRole('checkbox', { name: 'Select Picker loses focus' })).not.toBeChecked()
  })

  it('checks the selected row with x and clears with Escape', async () => {
    await renderApp()
    await screen.findByRole('checkbox', { name: 'Select Widgets flicker' })
    press('j')
    press('x')
    expect(within(batch()!).getByText('1 selected')).toBeInTheDocument()
    press('Escape')
    expect(batch()).toBeNull()
  })
})

describe('Keys and commands act on the item in sight', () => {
  const selectWith = async (key: string, title: string) => {
    press(key)
    await waitFor(() => expect(row(title)).toHaveAttribute('aria-current', 'true'))
  }

  it('leaves the selection alone once another view hides it', async () => {
    await renderApp()
    const nav = within(sidebar()!)
    fireEvent.click(nav.getByRole('button', { name: /^Issues/ }))
    await selectWith('j', 'Widgets flicker')
    fireEvent.click(nav.getByRole('button', { name: /^Pull requests/ }))
    for (const key of ['e', 'p', 'u', 's', 'x']) press(key)
    press('Enter')
    await act(async () => {})
    for (const call of [api.archive, api.pin, api.markSeen]) expect(call).not.toHaveBeenCalled()
    expect(panel()).toBeNull()
    // It is still the selection of the view that lists it.
    fireEvent.click(nav.getByRole('button', { name: /^Issues/ }))
    expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true')
  })

  it('leaves the selection alone once its group is collapsed', async () => {
    await renderApp()
    await selectWith('j', 'Widgets flicker')
    fireEvent.click(screen.getByRole('button', { name: /^Needs you/ }))
    press('p')
    await act(async () => {})
    expect(api.pin).not.toHaveBeenCalled()
  })

  it.each([
    { title: 'Picker loses focus', moves: 2, onBoard: false },
    { title: 'Widgets flicker', moves: 1, onBoard: true },
  ])('offers item commands on a board only for a selection with a card: $title', async ({ title, moves, onBoard }) => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    await renderApp()
    for (let move = 0; move < moves; move++) press('j')
    await waitFor(() => expect(row(title)).toHaveAttribute('aria-current', 'true'))
    mod('2')
    await screen.findByRole('region', { name: 'In Progress' })
    mod('k')
    for (const command of ['Archive', 'Snooze…', 'Pin', 'Open on GitHub', 'Show detail panel']) {
      expect(paletteTitles().includes(command), command).toBe(onBoard)
    }
  })

  it('acts on an item opened from a notification, whatever view is behind it', async () => {
    await renderApp()
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Issues/ }))
    const open = await openFromNotification(fakePull.url)
    press('p')
    await waitFor(() => expect(api.pin).toHaveBeenCalledExactlyOnceWith(2, true))
    expect(panel()).toBe(open)
    expect(within(open).getByRole('heading', { name: 'Add the widget picker' })).toBeVisible()
  })
})

describe('Archiving the item in the panel', () => {
  const current = () => list().querySelector('[aria-current=true]')

  it('closes the panel when the item has no row, and opens no other item', async () => {
    await renderApp()
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Issues/ }))
    await openFromNotification(fakePull.url)
    press('e')
    await waitFor(() => expect(panel()).toBeNull())
    expect(api.archive).toHaveBeenCalledExactlyOnceWith(2, true)
    expect(current()).toBeNull()
    expect(api.markSeen).not.toHaveBeenCalled()
  })

  it('moves on to the next item of the list, and names the archived one', async () => {
    await renderApp()
    const open = await openItem('Picker loses focus')
    press('e')
    expect(await within(open).findByRole('heading', { name: 'Add the widget picker' })).toBeVisible()
    expect(current()).toBe(row('Add the widget picker'))
    expect(screen.getByText('Archived acme/widgets #8. It comes back when it changes.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible()
  })

  it('stays on the item opened before the answer comes', async () => {
    let answer = () => {}
    api.archive.mockImplementationOnce((id: number) => new Promise(resolve => { answer = () => resolve({ ...seen(id), archivedAt: '2026-01-03T00:00:00Z' }) }))
    await renderApp()
    const open = await openItem('Picker loses focus')
    press('e')
    fireEvent.click(row('Widgets flicker'))
    await act(async () => answer())
    expect(within(list()).queryByText('Picker loses focus')).toBeNull()
    expect(current()).toBe(row('Widgets flicker'))
    expect(within(open).getByRole('heading', { name: 'Widgets flicker' })).toBeVisible()
  })

  it('keeps the item of a board card in the panel, ready to be unarchived', async () => {
    localStorage.setItem('gitdeck.layout', JSON.stringify({ mode: 'board' }))
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Widgets flicker/ }))
    await waitFor(() => expect(panel()).toBeInTheDocument())
    press('e')
    await waitFor(() => expect(api.archive).toHaveBeenCalledExactlyOnceWith(1, true))
    const open = within(panel()!)
    expect(open.getByRole('heading', { name: 'Widgets flicker' })).toBeVisible()
    fireEvent.click(open.getByRole('button', { name: 'More actions' }))
    expect(await screen.findByRole('button', { name: /^Unarchive/ })).toBeVisible()
  })
})

describe('Reading an item in the list', () => {
  const inGroup = (group: string, title: string) => within(within(list()).getByRole('group', { name: group })).queryByText(title)
  // Two unread issues of someone else open the list as New activity; one unread issue of yours comes before them.
  const report = (id: number, title: string) => ({ ...item(id, 'issue', id + 6, title, `https://github.com/acme/widgets/issues/${id + 6}`), author: 'bob' })
  const reports = [...fakeItems, report(4, 'First report'), report(5, 'Second report')]
  beforeEach(() => {
    answerWith({ items: reports })
  })
  const isRead = (title: string) => waitFor(() => expect(row(title)).not.toHaveTextContent('Unread:'))
  async function read(title: string) {
    await openItem(title)
    await isRead(title)
  }
  async function selectReport() {
    await renderApp()
    press('j')
    while (row('Second report').getAttribute('aria-current') !== 'true') press('j')
  }

  it('keeps the row in its group until another item is selected', async () => {
    await renderApp()
    await read('Second report')
    expect(inGroup('New activity', 'Second report')).toBeVisible()
    press('j')
    await waitFor(() => expect(row('First report')).toHaveAttribute('aria-current', 'true'))
    expect(inGroup('New activity', 'First report')).toBeVisible()
    expect(inGroup('Everything else', 'Second report')).toBeVisible()
  })

  it.each(['Enter', 'u'])('keeps the row in its group when %s reads it without selecting it again', async way => {
    await selectReport()
    for (const key of ['g', 'p', 'g', 'a']) press(key)
    press(way)
    await isRead('Second report')
    expect(inGroup('New activity', 'Second report')).toBeVisible()
  })

  it.each(['p', 'u'] as const)('keeps the row opened next in its group when the answer to %s comes after it', async key => {
    await renderApp()
    await read('Second report')
    let answer = () => {}
    const late = (id: number) => new Promise<ItemTriage>(resolve => { answer = () => resolve({ ...seen(id), seenAt: null }) })
    ;({ p: api.pin, u: api.markSeen })[key].mockImplementationOnce(late)
    press(key)
    press('j')
    await isRead('First report')
    await act(async () => answer())
    expect(inGroup('New activity', 'First report')).toBeVisible()
  })

  it('keeps a row that Undo puts back in its group', async () => {
    api.archive.mockImplementation(async (id: number, archived: boolean) => ({ ...seen(id), seenAt: null, archivedAt: archived ? '2026-01-03T00:00:00Z' : null }))
    api.snooze.mockImplementation(async (id: number) => ({ ...seen(id), seenAt: null }))
    await selectReport()
    press('e')
    await waitFor(() => expect(within(list()).queryByText('Second report')).toBeNull())
    // The panel shows the next item, and then the one that is back.
    press('Enter')
    await waitFor(() => expect(panel()).toBeInTheDocument())
    mod('z')
    await waitFor(() => expect(row('Second report')).toHaveAttribute('aria-current', 'true'))
    await isRead('Second report')
    expect(inGroup('New activity', 'Second report')).toBeVisible()
  })

  it('leaves the open item unread once u marked it unread', async () => {
    await renderApp()
    await read('Second report')
    press('u')
    await waitFor(() => expect(row('Second report')).toHaveTextContent('Unread:'))
    expect(api.markSeen.mock.calls).toEqual([[5, true], [5, false]])
  })

  it('puts the row back in its group when the open item changes and is read again', async () => {
    await renderApp()
    await openItem('Picker loses focus')
    const updatedAt = '2026-01-04T00:00:00Z'
    api.markSeen.mockResolvedValueOnce({ ...seen(3), seenAt: updatedAt })
    answerWith({ items: reports.map(entry => entry.id === 3 ? { ...entry, updatedAt } : entry) })
    mod('r')
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith(3, true))
    await isRead('Picker loses focus')
    expect(inGroup('Yours', 'Picker loses focus')).toBeVisible()
  })

  it('follows a selected row that a sync makes unread, and keeps it there once it is opened', async () => {
    answerWith({ items: reports, triage: [...fakeDashboard.triage, seen(5)] })
    await selectReport()
    expect(inGroup('Everything else', 'Second report')).toBeVisible()
    const updatedAt = '2026-01-04T00:00:00Z'
    answerWith({ items: reports.map(entry => entry.id === 5 ? { ...entry, updatedAt } : entry), triage: [...fakeDashboard.triage, seen(5)] })
    mod('r')
    await waitFor(() => expect(inGroup('New activity', 'Second report')).toBeVisible())
    api.markSeen.mockResolvedValueOnce({ ...seen(5), seenAt: updatedAt })
    press('Enter')
    await isRead('Second report')
    expect(inGroup('New activity', 'Second report')).toBeVisible()
  })

  it('keeps the row in its group when the view on screen is asked for again', async () => {
    await renderApp()
    await read('Second report')
    for (const key of ['g', 'a']) press(key)
    mod('1')
    expect(inGroup('New activity', 'Second report')).toBeVisible()
  })

  it('puts the row where it belongs once another view was shown', async () => {
    await renderApp()
    await read('Second report')
    for (const key of ['g', 'p', 'g', 'a']) press(key)
    await waitFor(() => expect(inGroup('Everything else', 'Second report')).toBeVisible())
    expect(inGroup('New activity', 'Second report')).toBeNull()
  })

  it('puts the row where it belongs in a saved view, and after leaving one', async () => {
    localStorage.setItem('gitdeck.saved-views', JSON.stringify([{ name: 'Reports', view: 'all', query: 'report', filters: {}, repositories: [] }]))
    await renderApp()
    await read('Second report')
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Reports/ }))
    await waitFor(() => expect(inGroup('Everything else', 'Second report')).toBeVisible())
    await read('First report')
    expect(inGroup('New activity', 'First report')).toBeVisible()
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^All/ }))
    await waitFor(() => expect(inGroup('Everything else', 'First report')).toBeVisible())
  })

  it('puts a row where it belongs when its item was read on the board', async () => {
    localStorage.setItem('gitdeck.layout', JSON.stringify({ mode: 'board' }))
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Widgets flicker/ }))
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith(1, true))
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^widgets/ }))
    await waitFor(() => expect(inGroup('Yours', 'Widgets flicker')).toBeVisible())
  })
})

describe('Opening and closing the detail panel', () => {
  it('opens when an item is clicked', async () => {
    await renderApp()
    const open = await openItem('Add the widget picker')
    expect(row('Add the widget picker')).toHaveAttribute('aria-current', 'true')
    expect(await within(open).findByRole('heading', { name: 'Add the widget picker' })).toBeInTheDocument()
  })

  it('keeps the synced issue summary as details load and updates it after a new sync', async () => {
    const synced = { ...fakeItems[0], body: 'Synced issue description.', labels: ['triage'], assignees: ['alice'] }
    const data = { ...fakeDashboard, items: [synced, ...fakeItems.slice(1)] }
    api.dashboard.mockResolvedValue(data)
    api.sync.mockResolvedValue(data)
    let finishDetails!: (details: ItemDetails) => void
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(resolve => { finishDetails = resolve }))
    await renderApp()
    const preview = within(await openItem(synced.title))

    expect(api.itemDetails).toHaveBeenCalledWith(synced.url, synced.updatedAt)
    expect(preview.getByText('Synced issue description.')).toBeVisible()
    expect(preview.getByText('triage')).toBeVisible()
    expect(preview.getByText('alice')).toBeVisible()
    expect(preview.queryByRole('button', { name: 'Edit labels' })).toBeNull()

    await act(async () => finishDetails({ ...fakeIssue, summary: null, updatedAt: synced.updatedAt }))
    expect(preview.getByText('Synced issue description.')).toBeVisible()
    expect(preview.getByText('triage')).toBeVisible()
    expect(preview.getByText('alice')).toBeVisible()
    expect(preview.getByRole('button', { name: '2 comments' })).toBeEnabled()

    const updated = { ...synced, updatedAt: '2026-01-04T00:00:00Z', body: 'Updated issue description.', labels: [], assignees: [] }
    api.sync.mockResolvedValue({ ...data, items: [updated, ...fakeItems.slice(1)] })
    api.itemDetails.mockResolvedValueOnce({ ...fakeIssue, summary: null, updatedAt: updated.updatedAt, comments: 3 })
    mod('r')
    expect(await preview.findByText('Updated issue description.')).toBeVisible()
    expect(preview.queryByText('triage')).toBeNull()
    expect(preview.queryByText('alice')).toBeNull()
    expect(api.itemDetails).toHaveBeenLastCalledWith(updated.url, updated.updatedAt)
    expect(await preview.findByRole('button', { name: '3 comments' })).toBeEnabled()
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

  it('marks an unread item read immediately when shown in the panel', async () => {
    await renderApp()
    fireEvent.click(row('Widgets flicker'))
    expect(api.markSeen).toHaveBeenCalledWith(1, true)
    await waitFor(() => expect(row('Widgets flicker')).not.toHaveTextContent('Unread:'))
  })

  it('follows the selection with j while open', async () => {
    const newest = { ...fakeItems[0], updatedAt: '2026-01-04T00:00:00Z' }
    const dashboard = { ...fakeDashboard, items: [newest, ...fakeItems.slice(1)] }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    api.markSeen.mockResolvedValueOnce({ ...seen(newest.id), seenAt: newest.updatedAt })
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
  it('overlays the list in a wide window and slides out when closed', async () => {
    await renderApp()
    expect(screen.queryByRole('separator', { name: 'Resize list' })).toBeNull()
    const open = await openItem('Widgets flicker')
    expect(open).toHaveClass('absolute', 'right-1.5')
    const edge = within(open).getByRole('separator', { name: 'Resize detail panel' })
    expect(edge).toHaveAttribute('aria-valuenow', '440')
    press('Escape')
    // The panel slides out before it leaves the DOM.
    expect(panel()).toBeInTheDocument()
    await waitFor(() => expect(panel()).toBeNull())
  })

  it('opens a board card in the same panel, and ignores draft issue cards', async () => {
    localStorage.setItem('gitdeck.layout', JSON.stringify({ mode: 'board' }))
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    api.dashboard.mockResolvedValue({ ...fakeDashboard, items: fakeItems.slice(1) })
    api.aiActions.mockResolvedValue([{ id: 3, repositoryId: repo.id, kind: 'issue', name: 'Draft a response', prompt: 'Draft a response to this issue.', defaultPrompt: null }])
    wide = true
    render(<App />)
    const draft = await screen.findByRole('button', { name: /Think about themes/ })
    fireEvent.click(draft)
    expect(panel()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Widgets flicker/ }))
    const open = await waitFor(() => panel()!)
    // Below the project's own bar, which stays in use.
    expect(open).toHaveClass('top-(--project-bar)')
    expect(within(open).getByRole('separator', { name: 'Resize detail panel' })).toBeInTheDocument()
    fireEvent.click(within(open).getByRole('button', { name: 'Action with AI' }))
    expect(await screen.findByRole('button', { name: 'Draft a response' })).toBeVisible()
    expect(api.aiActions).toHaveBeenCalledWith(repo.id)
  })

  it('shows the project as a board or a timeline from the sidebar, keeping the filter', async () => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '-status:Done' }))
    await renderApp()
    const sidebar = screen.getByRole('navigation', { name: 'Sidebar' })
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Timeline' }))
    expect(await screen.findByRole('group', { name: 'Widgets roadmap timeline' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: 'Timeline' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('combobox', { name: 'Filter project items' })).toHaveValue('-status:Done')
    expect(JSON.parse(localStorage.getItem('gitdeck.project')!)).toMatchObject({ layout: 'timeline', filterOverride: '-status:Done' })
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Board' }))
    expect(await screen.findByRole('region', { name: 'In Progress' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: 'Board' })).toHaveAttribute('aria-current', 'page')
  })

  it('defaults an existing unfiltered project on Board and Timeline and remembers an explicit clear', async () => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    wide = true
    const app = render(<App />)
    await screen.findByText('Widgets flicker')
    const navigation = within(screen.getByRole('navigation', { name: 'Sidebar' }))
    const filter = () => screen.getByRole('combobox', { name: 'Filter project items' })

    fireEvent.click(navigation.getByRole('button', { name: 'Board' }))
    expect(await screen.findByRole('combobox', { name: 'Filter project items' })).toHaveValue('assignee:@me sprint:@current')
    expect(api.projectBoard).toHaveBeenLastCalledWith('acme', 1, null)

    fireEvent.click(navigation.getByRole('button', { name: 'Timeline' }))
    expect(await screen.findByRole('group', { name: 'Widgets roadmap timeline' })).toBeInTheDocument()
    expect(filter()).toHaveValue('assignee:@me sprint:@current')
    fireEvent.click(screen.getByRole('button', { name: 'Clear project filter' }))
    await waitFor(() => expect(api.projectBoard).toHaveBeenLastCalledWith('acme', 1, ''))
    expect(filter()).toHaveValue('')
    app.unmount()
    api.projectBoard.mockClear()
    render(<App />)
    expect(await screen.findByRole('group', { name: 'Widgets roadmap timeline' })).toBeInTheDocument()
    expect(filter()).toHaveValue('')
    expect(api.projectBoard).toHaveBeenCalledWith('acme', 1, '')
    expect(api.projectBoard).not.toHaveBeenCalledWith('acme', 1, null)
  })

  it.each([{ wide: true }, { wide: false }])('dismisses the detail panel on a click beside it with wide=$wide', async options => {
    await renderApp(options)
    const open = await openItem('Widgets flicker')
    fireEvent.click(within(open).getByRole('heading', { name: 'Widgets flicker' }))
    expect(panel()).toBe(open)
    fireEvent.click(list())
    await waitFor(() => expect(panel()).toBeNull())
    expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true')
  })

  it('dismisses the detail overlay when clicking the workspace search box', async () => {
    await renderApp()
    await openItem('Widgets flicker')
    fireEvent.click(screen.getByRole('searchbox'))
    await waitFor(() => expect(panel()).toBeNull())
  })

  describe('over the board', () => {
    /** The board keeps room for the open panel, so this says at once whether the panel is open. */
    const isOver = () => screen.getByRole('region', { name: 'Widgets roadmap' }).className.includes('--panel-width')
    const card = (name: RegExp) => screen.getByRole('button', { name })
    async function openCard() {
      localStorage.setItem('gitdeck.layout', JSON.stringify({ mode: 'board' }))
      localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
      render(<App />)
      fireEvent.click(await screen.findByRole('button', { name: /Widgets flicker/ }))
      expect(isOver()).toBe(true)
    }

    it('stays where it is when another card is clicked', async () => {
      await openCard()
      const next = card(/Add the widget picker/)
      // A browser lets React draw what a click changed so far before the card gets it.
      let stayed = false
      next.addEventListener('click', () => { flushSync(() => {}); stayed = isOver() })
      fireEvent.click(next)
      expect(stayed).toBe(true)
      expect(isOver()).toBe(true)
      expect(await within(panel()!).findByRole('heading', { name: 'Add the widget picker' })).toBeVisible()
    })

    it('shows the item a double-click starts on, not what has moved under the pointer since', async () => {
      await openCard()
      fireEvent.click(card(/Add the widget picker/), { detail: 1 })
      fireEvent.click(card(/Widgets flicker/), { detail: 2 })
      expect(isOver()).toBe(true)
      expect(await within(panel()!).findByRole('heading', { name: 'Add the widget picker' })).toBeVisible()
      fireEvent.click(screen.getByRole('region', { name: 'Widgets roadmap' }), { detail: 2 })
      expect(isOver()).toBe(true)
      fireEvent.click(card(/Widgets flicker/), { detail: 1 })
      expect(await within(panel()!).findByRole('heading', { name: 'Widgets flicker' })).toBeVisible()
    })

    it('stays when text is selected from the panel into the board, and closes on a click there', async () => {
      await openCard()
      // The click after a drag goes to what contains both ends.
      fireEvent.click(panel()!.parentElement!)
      expect(isOver()).toBe(true)
      fireEvent.click(screen.getByRole('region', { name: 'Widgets roadmap' }))
      expect(isOver()).toBe(false)
    })
  })

  it('reports a comment that fails while the panel slides out in a notice', async () => {
    let refuse!: (error: Error) => void
    api.addComment.mockImplementationOnce(() => new Promise<void>((_, reject) => { refuse = reject }))
    const user = userEvent.setup()
    await renderApp()
    const preview = within(await openItem('Widgets flicker'))
    await user.click(await preview.findByRole('button', { name: 'Write a comment' }))
    await user.type(preview.getByRole('textbox', { name: 'Comment' }), 'Ship it')
    await user.click(preview.getByRole('button', { name: 'Comment' }))
    fireEvent.click(preview.getByRole('button', { name: 'Close preview' }))
    expect(panel()).toBeInTheDocument()
    await act(async () => refuse(new Error('offline')))
    expect(screen.getByRole('alert')).toHaveTextContent('offline')
    await waitFor(() => expect(panel()).toBeNull())
    expect(screen.getByRole('alert')).toHaveTextContent('offline')

    // The draft is kept for the item; this one is not for the next test.
    const again = within(await openItem('Widgets flicker'))
    await user.click(await again.findByRole('button', { name: 'Draft: Ship it' }))
    await user.clear(again.getByRole('textbox', { name: 'Comment' }))
  })

  it.each([[380, 'text-[15px]'], [600, 'text-[17px]']])('uses the compact title at %ipx', async (width, size) => {
    localStorage.setItem('gitdeck.detail-width', String(width))
    await renderApp()
    const open = await openItem('Widgets flicker')
    expect(await within(open).findByRole('heading', { name: 'Widgets flicker' })).toHaveClass(size)
  })
})

describe('Expanded preview', () => {
  async function expand(title: string) {
    const open = await openItem(title)
    fireEvent.click(within(open).getByRole('button', { name: 'Expand preview' }))
    expect(open).toHaveClass('inset-0')
    return open
  }
  const isCovered = () => list().parentElement!.classList.contains('invisible')

  it('keeps the tab, the comment being written with its focus, and the list behind it', async () => {
    const user = userEvent.setup()
    await renderApp()
    const rows = list()
    const open = await openItem('Widgets flicker')
    const preview = within(open)
    await preview.findByRole('button', { name: '2 comments' })
    await user.click(preview.getByRole('tab', { name: 'Timeline' }))
    await user.click(preview.getByRole('button', { name: 'Write a comment' }))
    expect(preview.getByText('Posts on GitHub as @ann')).toBeVisible()
    const comment = preview.getByRole('textbox', { name: 'Comment' })
    await user.type(comment, 'Looks good, but')

    const isKept = () => {
      expect(panel()).toBe(open)
      expect(list()).toBe(rows)
      expect(preview.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true')
      expect(preview.getByRole('textbox', { name: 'Comment' })).toBe(comment)
      expect(comment).toHaveValue('Looks good, but')
      expect(comment).toHaveFocus()
    }
    await user.click(preview.getByRole('button', { name: 'Expand preview' }))
    expect(open).toHaveClass('inset-0')
    expect(isCovered()).toBe(true)
    isKept()
    await user.click(preview.getByRole('button', { name: 'Collapse preview' }))
    expect(open).toHaveClass('right-1.5')
    expect(isCovered()).toBe(false)
    isKept()
    await user.clear(comment)
  })

  it.each(['Escape', 'Close preview'])('goes back to the panel with %s', async way => {
    await renderApp()
    const open = await expand('Widgets flicker')
    if (way === 'Escape') press(way)
    else fireEvent.click(within(open).getByRole('button', { name: way }))
    expect(panel()).toBe(open)
    expect(open).toHaveClass('right-1.5')
    expect(isCovered()).toBe(false)
  })

  it('closes for a view chosen in the sidebar', async () => {
    await renderApp()
    await expand('Add the widget picker')
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Issues/ }))
    await waitFor(() => expect(panel()).toBeNull())
    expect(isCovered()).toBe(false)
    expect(screen.getByRole('heading', { name: 'Issues' })).toBeVisible()
    expect(within(list()).queryByText('Add the widget picker')).toBeNull()
  })

  it('closes once text is typed in the filter', async () => {
    await renderApp()
    const open = await expand('Widgets flicker')
    mod('f')
    expect(screen.getByRole('searchbox')).toHaveFocus()
    expect(open).toHaveClass('inset-0')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'picker' } })
    await waitFor(() => expect(panel()).toBeNull())
    expect(row('Picker loses focus')).toBeVisible()
    expect(within(list()).queryByText('Widgets flicker')).toBeNull()
  })

  describe('over the board', () => {
    const filter = () => screen.getByRole('combobox', { name: 'Filter project items' })
    async function expandCard(repositorySlugs: string[] = []) {
      localStorage.setItem('gitdeck.layout', JSON.stringify({ mode: 'board', repositorySlugs }))
      localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
      render(<App />)
      fireEvent.click(await screen.findByRole('button', { name: /Widgets flicker/ }))
      fireEvent.click(await screen.findByRole('button', { name: 'Expand preview' }))
      expect(filter().closest('.invisible')).not.toBeNull()
    }

    it('closes for the filter of the project, which is behind it', async () => {
      await expandCard()
      mod('f')
      expect(filter()).toHaveFocus()
      expect(filter().closest('.invisible')).toBeNull()
      await waitFor(() => expect(panel()).toBeNull())
    })

    it.each([[1, 'Widgets roadmap'], [2, 'Gadgets roadmap']])('closes for a project chosen in the toolbar, also the one it is over: %i', async (_, title) => {
      api.projects.mockResolvedValue([[1, 'Widgets roadmap'], [2, 'Gadgets roadmap']].map(([number, title]) => ({ owner: 'acme', number, title, url: `https://github.com/orgs/acme/projects/${number}` })))
      await expandCard()
      fireEvent.click(screen.getByRole('button', { name: 'Widgets roadmap' }))
      fireEvent.click(await screen.findByRole('option', { name: new RegExp(title) }))
      await waitFor(() => expect(panel()).toBeNull())
      expect(screen.getByRole('heading', { name: title })).toBeVisible()
      expect(filter().closest('.invisible')).toBeNull()
    })

    it('closes for a repository in the sidebar, also one that already filters the list', async () => {
      await expandCard([repo.slug])
      fireEvent.click(within(sidebar()!).getByRole('button', { name: /^widgets/ }))
      await waitFor(() => expect(panel()).toBeNull())
      expect(isCovered()).toBe(false)
    })
  })

  it('stays through a sync, the sidebar toggle and j', async () => {
    await renderApp()
    const open = await expand('Widgets flicker')
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith(null, false))
    mod('b')
    press('j')
    expect(await within(open).findByRole('heading', { name: 'Picker loses focus' })).toBeVisible()
    expect(panel()).toBe(open)
    expect(open).toHaveClass('inset-0')
  })

  it.each([
    ['stays', 'does not filter', []],
    ['closes', 'filters', ['acme/widgets', 'acme/api']],
  ])('%s when a repository that %s the list is removed', async (outcome, _, repositorySlugs) => {
    const stays = outcome === 'stays'
    localStorage.setItem('gitdeck.layout', JSON.stringify({ repositorySlugs }))
    answerWith({ repositories: [repo, { ...repo, id: 2, slug: 'acme/api' }] })
    api.removeRepository.mockResolvedValue(fakeDashboard)
    await renderApp()
    const open = await expand('Widgets flicker')
    fireEvent.contextMenu(within(sidebar()!).getByRole('button', { name: /^api/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove repository…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove repository?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove repository' }))
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(within(sidebar()!).queryByRole('button', { name: /^api/ })).toBeNull()
    expect(isCovered()).toBe(stays)
    if (stays) expect(panel()).toBe(open)
    else await waitFor(() => expect(panel()).toBeNull())
  })
})

describe('Without a repository', () => {
  beforeEach(() => {
    const nothing = { ...fakeDashboard, repositories: [], items: [], triage: [] }
    api.dashboard.mockResolvedValue(nothing)
    api.sync.mockResolvedValue(nothing)
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filterOverride: '' }))
  })
  const welcome = () => screen.queryByRole('heading', { name: 'Welcome to GitDeck' })

  it('welcomes you in the inbox, without a filter bar', async () => {
    render(<App />)
    await waitFor(() => expect(welcome()).toBeVisible())
    expect(screen.queryByRole('group', { name: 'Filters' })).toBeNull()
  })

  it('shows the board, and a card opens in the panel', async () => {
    render(<App />)
    await waitFor(() => expect(welcome()).toBeVisible())
    mod('2')
    fireEvent.click(await screen.findByRole('button', { name: /Widgets flicker/ }))
    expect(welcome()).toBeNull()
    expect(await within(panel()!).findByRole('heading', { name: 'Widgets flicker' })).toBeVisible()
  })
})

describe('Selected row', () => {
  it('draws its time and repository in the foreground color', async () => {
    await renderApp()
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    const selected = row('Widgets flicker')
    expect(selected).toHaveClass('group')
    expect(selected.querySelector('time')).toHaveClass('group-aria-[current=true]:text-foreground')
    for (const text of ['acme/widgets', '#7']) expect(within(selected).getByText(text)).toHaveClass('group-aria-[current=true]:text-foreground')
  })
})

describe('A group header', () => {
  it('blurs what is behind it only while rows pass under it', async () => {
    const watching = new Map<Element, (entries: object[]) => void>()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private report: (entries: object[]) => void) {}
      observe(element: Element) { watching.set(element, this.report) }
      disconnect() {}
    })
    try {
      await renderApp()
      const header = screen.getByRole('button', { name: /^Needs you/ })
      /** The top of the header at each change, against the top of the list. */
      const report = (...tops: number[]) => act(() => watching.get(header)!(tops.map(top => ({ boundingClientRect: { top }, rootBounds: { top: 1 } }))))
      report(1)
      expect(header).not.toHaveClass('veil')
      report(0)
      expect(header).toHaveClass('veil')
      report(0, 1)
      expect(header).not.toHaveClass('veil')
      report(0)
      fireEvent.click(header)
      expect(header).toHaveAttribute('aria-expanded', 'false')
      expect(header).not.toHaveClass('veil')
    } finally { vi.unstubAllGlobals() }
  })
})

describe('Text of a row', () => {
  it('gives way in the repository, never in the number, and has the whole title as tooltip', async () => {
    await renderApp()
    const shown = within(row('Widgets flicker'))
    expect(shown.getByText('acme/widgets')).toHaveClass('min-w-0', 'truncate')
    expect(shown.getByText('#7')).toHaveClass('shrink-0')
    expect(shown.getByText('#7')).not.toHaveClass('truncate')
    // Chips that still do not fit are cut at the end of the line, short of the actions.
    expect(shown.getByText('#7').parentElement).toHaveClass('overflow-hidden')
    expect(shown.getByTitle('Widgets flicker')).toHaveTextContent('Widgets flicker')
  })

  it('counts one open item as one', async () => {
    answerWith({ items: [fakeItems[0]] })
    await renderApp()
    expect(screen.getByText('1 open item · 1 unread')).toBeVisible()
    fireEvent.click(screen.getByRole('radio', { name: 'All' }))
    expect(screen.getByText('1 item · 1 unread')).toBeVisible()
  })
})

describe('Undo with ⌘Z', () => {
  const listed = (title: string) => within(list()).queryByText(title)
  beforeEach(() => {
    api.archive.mockImplementation(async (itemId: number, archived: boolean) => ({ ...seen(itemId), archivedAt: archived ? '2026-01-03T00:00:00Z' : null }))
    api.snooze.mockImplementation(async (itemId: number, until: string | null) => ({ ...seen(itemId), snoozedUntil: until }))
  })
  async function archiveFirst() {
    await renderApp()
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    press('e')
    await waitFor(() => expect(listed('Widgets flicker')).toBeNull())
  }

  it('puts an archived item back and selects it, after the notice has gone', async () => {
    await archiveFirst()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull())
    mod('z')
    await waitFor(() => expect(listed('Widgets flicker')).toBeInTheDocument())
    expect(api.archive).toHaveBeenLastCalledWith(1, false)
    expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true')
  })

  it('does nothing with nothing to undo, and undoes an action only once', async () => {
    await renderApp()
    mod('z')
    expect(api.archive).not.toHaveBeenCalled()
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    press('e')
    await waitFor(() => expect(listed('Widgets flicker')).toBeNull())
    mod('z')
    await waitFor(() => expect(listed('Widgets flicker')).toBeInTheDocument())
    const calls = api.archive.mock.calls.length
    mod('z')
    await act(async () => {})
    expect(api.archive).toHaveBeenCalledTimes(calls)
    expect(listed('Widgets flicker')).toBeInTheDocument()
  })

  it('is spent by the Undo button on the notice', async () => {
    await archiveFirst()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(listed('Widgets flicker')).toBeInTheDocument())
    const calls = api.archive.mock.calls.length
    mod('z')
    await act(async () => {})
    expect(api.archive).toHaveBeenCalledTimes(calls)
  })

  it('keeps the detail panel open when Undo is clicked, and shows the item again', async () => {
    await renderApp()
    const open = await openItem('Picker loses focus')
    press('e')
    await waitFor(() => expect(listed('Picker loses focus')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(row('Picker loses focus')).toHaveAttribute('aria-current', 'true'))
    expect(panel()).toBe(open)
    expect(within(open).getByRole('heading', { name: 'Picker loses focus' })).toBeVisible()
  })

  it('stays the text field\'s own undo while typing', async () => {
    await archiveFirst()
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'z', ctrlKey: true })
    await act(async () => {})
    expect(api.archive).toHaveBeenCalledTimes(1)
    expect(listed('Widgets flicker')).toBeNull()
  })
})

describe('Command palette', () => {
  it('lies over a notice, as the menus of the panel do', async () => {
    const level = (element: Element | null) => Number(/\bz-(\d+)/.exec(element!.className)![1])
    await renderApp()
    const open = await openItem('Widgets flicker')
    mod('r')
    const notice = level((await screen.findByText('Repositories synced.')).closest('.fixed'))
    expect(notice).toBeGreaterThan(level(open))
    fireEvent.click(within(open).getByRole('button', { name: 'More actions' }))
    expect(level(document.querySelector('[data-slot=popover-content]'))).toBeGreaterThan(notice)
    mod('k')
    expect(level(palette()!.closest('[data-slot=dialog-content]'))).toBeGreaterThan(notice)
  })

  it('opens on ⌘K with the search focused, and closes on Esc without running a command', async () => {
    await renderApp()
    mod('k')
    expect(palette()).toHaveFocus()
    expect(screen.getByRole('listbox', { name: 'Commands' })).toBeInTheDocument()
    fireEvent.keyDown(palette()!, { key: 'Escape' })
    await waitFor(() => expect(palette()).toBeNull())
    expect(screen.getByText('Widgets flicker')).toBeInTheDocument()
    expect(api.sync).toHaveBeenCalledTimes(1) // the sync at startup only
  })

  it('opens from a text field and from Settings', async () => {
    await renderApp()
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'k', ctrlKey: true })
    expect(palette()).toBeInTheDocument()
    fireEvent.keyDown(palette()!, { key: 'Escape' })
    await waitFor(() => expect(palette()).toBeNull())
    mod(',')
    await screen.findByRole('heading', { name: 'Appearance' })
    mod('k')
    expect(palette()).toBeInTheDocument()
  })

  it('runs the command that is typed and entered', async () => {
    await renderApp()
    mod('k')
    fireEvent.change(palette()!, { target: { value: 'snoozed' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    expect(await screen.findByText('Nothing snoozed')).toBeInTheDocument()
    expect(palette()).toBeNull()
  })

  it('opens a Settings page, and leaves Settings for a view', async () => {
    await renderApp()
    mod('k')
    fireEvent.change(palette()!, { target: { value: 'settings shortcuts' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    expect(await screen.findByRole('heading', { name: 'Shortcuts' })).toBeInTheDocument()
    expect(screen.getByText('Command palette')).toBeInTheDocument()
    expect(screen.getByText('Undo the last archive or snooze')).toBeInTheDocument()
    expect(screen.queryByText('Open in T3')).toBeNull()
    mod('k')
    fireEvent.change(palette()!, { target: { value: 'archived' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    expect(await screen.findByText('Nothing archived')).toBeInTheDocument()
  })

  it('has no item commands without a selection, and shows each command\'s keys', async () => {
    await renderApp()
    mod('k')
    const titles = paletteTitles()
    for (const title of ['Archive', 'Unarchive', 'Snooze…', 'Pin', 'Mark as read', 'Open on GitHub', 'Undo the last archive or snooze']) expect(titles).not.toContain(title)
    for (const title of ['Go to Inbox', 'Go to Board', 'Go to Snoozed', 'Sync now', 'Collapse sidebar', 'Settings: Appearance', 'Settings: Repositories']) expect(titles).toContain(title)
    expect(screen.getByText('Sync now').closest('[role=option]')).toHaveTextContent('Ctrl+R')
    expect(screen.getByText('Collapse sidebar').closest('[role=option]')).toHaveTextContent('Ctrl+B')
  })

  it('offers the commands for the selected item, and Unarchive once it is archived', async () => {
    const archived = { ...fakeDashboard, triage: [{ ...seen(1), archivedAt: '2026-01-03T00:00:00Z' }, seen(2), seen(3)] }
    api.dashboard.mockResolvedValue(archived)
    api.sync.mockResolvedValue(archived)
    render(<App />)
    await screen.findByText('Add the widget picker')
    press('j')
    await waitFor(() => expect(list().querySelector('[aria-current=true]')).toBeInTheDocument())
    mod('k')
    for (const title of ['Archive', 'Snooze…', 'Pin', 'Open on GitHub', 'Show detail panel']) expect(paletteTitles()).toContain(title)
    expect(paletteTitles()).not.toContain('Open in T3')
    expect(paletteTitles().some(title => /^Mark as (un)?read$/.test(title ?? ''))).toBe(true)
    fireEvent.keyDown(palette()!, { key: 'Escape' })
    await waitFor(() => expect(palette()).toBeNull())

    press('g')
    press('e')
    press('j')
    await waitFor(() => expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true'))
    mod('k')
    expect(paletteTitles()).toContain('Unarchive')
    expect(paletteTitles()).not.toContain('Archive')
  })

  it('offers the GitHub actions of the item shown in the panel, and syncs its repository after one', async () => {
    await renderApp()
    await within(await openItem('Widgets flicker')).findByRole('button', { name: '2 comments' })
    mod('k')
    expect(paletteTitles()).toContain('Close issue')
    for (const title of ['Reopen issue', 'Merge pull request…', 'Approve pull request']) expect(paletteTitles()).not.toContain(title)
    fireEvent.change(palette()!, { target: { value: 'close issue' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    await waitFor(() => expect(api.setOpen).toHaveBeenCalledWith('I_fake7', 'issue', false))
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith(1, false))

    press('Escape')
    await waitFor(() => expect(panel()).toBeNull())
    mod('k')
    expect(paletteTitles()).not.toContain('Close issue')
  })
})

it('collapses the sidebar to usable icons and keeps focus on the toggle', async () => {
  await renderApp()
  const nav = sidebar()!
  const toggle = screen.getByRole('button', { name: 'Collapse sidebar', expanded: true })
  toggle.focus()
  fireEvent.click(toggle)
  expect(sidebar()).toBe(nav)
  expect(within(nav).queryByText('Repositories')).toBeNull()
  expect(within(nav).getByRole('button', { name: 'widgets' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Expand sidebar', expanded: false })).toHaveFocus()
  const issues = within(nav).getByRole('button', { name: 'Issues' })
  fireEvent.click(issues)
  expect(issues).toHaveAttribute('aria-current', 'page')

  toggle.focus()
  fireEvent.click(toggle)
  expect(within(nav).getByText('Repositories')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Collapse sidebar', expanded: true })).toHaveFocus()
})

describe('Assigned to me with a project chosen', () => {
  const day = (offset: number) => new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + offset)).toISOString().slice(0, 10)
  const sprint = (id: string, title: string, start: number) => ({ id, title, startDate: day(start), duration: 14 })
  const [now, next] = [sprint('it8', 'Sprint 8', -3), sprint('it9', 'Sprint 9', 11)]
  const card = (item: WorkItem, patch: Partial<ProjectCard>): ProjectCard => ({ ...fakeBoard.cards[1], id: `PI_${item.id}`, kind: item.kind, number: item.number, title: item.title,
    url: item.url, dates: {}, iterations: {}, options: { Status: 'todo' }, column: 'todo', ...patch })
  const mine = fakeItems.map(item => ({ ...item, assignees: ['ann'] }))
  const board = { ...fakeBoard, fields: { ...fakeBoard.fields, iterations: [{ name: 'Sprint', iterations: [now, next] }] }, cards: [
    card(mine[0], { iterations: { Sprint: next } }),
    card(mine[1], { iterations: { Sprint: now }, dates: { Deadline: day(1) }, options: { Status: 'doing', Priority: 'high' } }),
    card(mine[2], { iterations: { Sprint: now }, dates: { Deadline: day(-1) } }),
  ] }
  const groups = () => within(list()).getAllByRole('group').filter(group => within(group).queryAllByRole('checkbox').length)
    .map(group => [group.getAttribute('aria-label'), ...within(group).getAllByRole('checkbox').map(box => box.getAttribute('aria-label')!.replace('Select ', ''))])
  const planned = [['Overdue', 'Picker loses focus'], ['This sprint', 'Add the widget picker'], ['Next sprint', 'Widgets flicker']]
  const openReads = () => api.projectBoard.mock.calls.filter(([, , filter]) => filter === 'is:open').length

  beforeEach(() => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap' }))
    localStorage.setItem('gitdeck.layout', JSON.stringify({ view: 'assigned' }))
    answerWith({ items: mine, triage: [seen(1), seen(2), seen(3)] })
    api.projectBoard.mockResolvedValue(board)
    api.setProjectField.mockResolvedValue(undefined)
    api.itemDetails.mockImplementation(async (url: string) => ({ ...fakeIssue, url }))
  })

  it('groups by when items are due, and says on each row where it stands', async () => {
    await renderApp()
    await waitFor(() => expect(groups()).toEqual(planned))
    expect(within(list()).getByRole('button', { name: /This sprint/ })).toHaveTextContent(/Sprint 8 · until/)
    expect(row('Add the widget picker')).toHaveTextContent(/In ProgressPriority: HighDue: Tomorrow$/)
    // The project says it in every view, which keeps its own groups.
    press('g'); press('a')
    expect(groups().map(([title]) => title)).toEqual(['Yours'])
    expect(row('Add the widget picker')).toHaveTextContent('Due: Tomorrow')
  })

  it('moves the row at once when its sprint changes in the panel, also when GitHub still answers with the old one', async () => {
    await renderApp()
    await waitFor(() => expect(groups()).toEqual(planned))
    const open = await openItem('Widgets flicker')
    const field = await within(open).findByRole('button', { name: 'Sprint: Sprint 9' })
    await waitFor(() => expect(field).toBeEnabled())
    fireEvent.click(field)
    fireEvent.click(await screen.findByRole('button', { name: /^Sprint 8/ }))
    const moved = [['Overdue', 'Picker loses focus'], ['This sprint', 'Add the widget picker', 'Widgets flicker']]
    await waitFor(() => expect(groups()).toEqual(moved))
    expect(api.setProjectField).toHaveBeenCalledExactlyOnceWith('PVT_1', 'PI_1', 'F_sprint', { iterationId: 'it8' })
    await waitFor(() => expect(api.sync).toHaveBeenLastCalledWith(1, false))

    const before = openReads()
    mod('r')
    await waitFor(() => expect(openReads()).toBe(before + 1))
    await screen.findByText('Repositories synced.')
    expect(groups()).toEqual(moved)
  })

  it('reads the open items of the project with each sync of every repository, not after a change of one item', async () => {
    await renderApp()
    await waitFor(() => expect(groups()).toEqual(planned))
    const before = openReads()
    const open = await openItem('Widgets flicker')
    const status = await within(open).findByRole('button', { name: 'Status: Todo' })
    await waitFor(() => expect(status).toBeEnabled())
    fireEvent.click(status)
    fireEvent.click(await screen.findByRole('button', { name: 'In Progress' }))
    await waitFor(() => expect(row('Widgets flicker')).toHaveTextContent('In Progress'))
    await waitFor(() => expect(api.sync).toHaveBeenLastCalledWith(1, false))
    expect(openReads()).toBe(before)
  })

  it('starts with the groups of the last run while the project is read again, and not with those of another project', async () => {
    const app = await renderApp()
    await waitFor(() => expect(groups()).toEqual(planned))
    app.unmount()
    let answer: (value: typeof board) => void = () => {}
    api.projectBoard.mockImplementation(() => new Promise(resolve => { answer = resolve }))
    await renderApp()
    expect(groups()).toEqual(planned)
    act(() => answer({ ...board, cards: [] }))
    await waitFor(() => expect(groups().map(([title]) => title)).toEqual(['Yours']))

    api.projects.mockResolvedValue([{ owner: 'acme', number: 2, title: 'Other roadmap', url: 'https://github.com/orgs/acme/projects/2' }])
    mod('2')
    fireEvent.click(await screen.findByRole('button', { name: 'Widgets roadmap' }))
    fireEvent.click(await screen.findByRole('option', { name: /Other roadmap/ }))
    expect(localStorage.getItem('gitdeck.project-open-items')).toBeNull()
  })

  it('stays grouped by what needs you when the project cannot be read, without a notice', async () => {
    api.projectBoard.mockRejectedValue(new Error('The GitHub CLI login cannot read projects.'))
    await renderApp()
    await waitFor(() => expect(openReads()).toBeGreaterThan(0))
    expect(groups()).toEqual([['Yours', 'Picker loses focus', 'Add the widget picker', 'Widgets flicker']])
    expect(screen.queryByText(/cannot read projects/)).toBeNull()
  })

  it('goes by the deadline that was chosen on the timeline', async () => {
    const cards = board.cards.map(entry => ({ ...entry, dates: { ...entry.dates, 'Start date': day(-9) } }))
    api.projectBoard.mockResolvedValue({ ...board, cards })
    await renderApp()
    await waitFor(() => expect(groups()).toEqual(planned))
    fireEvent.click(within(sidebar()!).getByRole('button', { name: 'Timeline' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Fields' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Start' }), { target: { value: '' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'End' }), { target: { value: 'Start date' } })
    mod('1')
    await waitFor(() => expect(groups().map(([title]) => title)).toEqual(['Overdue']))
  })

  it('shows the fields of a card opened on the board, and moves the card with its status', async () => {
    api.projectBoard.mockImplementation(async (_owner: string, _number: number, filter: string | null) =>
      filter === 'is:open' ? { ...board, cards: [] } : board)
    await renderApp()
    mod('2')
    fireEvent.click(await screen.findByRole('button', { name: /Widgets flicker/ }))
    const status = await screen.findByRole('button', { name: 'Status: Todo' })
    await waitFor(() => expect(status).toBeEnabled())
    fireEvent.click(status)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Status' })).getByRole('button', { name: 'In Progress' }))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'In Progress' })).getByText('Widgets flicker')).toBeInTheDocument())
    expect(within(screen.getByRole('region', { name: 'Todo' })).queryByText('Widgets flicker')).toBeNull()
  })
})

describe('Sidebar', () => {
  it('keeps the height of the project name when the sidebar is full', async () => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    await renderApp()
    expect(within(sidebar()!).getByText('Widgets roadmap')).toHaveClass('shrink-0')
  })

  it('shows the items of a view and, apart from them, its unread notifications', async () => {
    answerWith({ notifications: [{ eventId: 'mention', url: fakeIssue.url, repo: repo.slug, number: 7, title: 'Widgets flicker', event: 'mention', actor: 'bob', updatedAt: '2026-01-04T00:00:00Z' }] })
    await renderApp()
    const nav = within(sidebar()!)
    const issues = nav.getByRole('button', { name: /^Issues/ })
    expect(await within(issues).findByLabelText('1 unread notification')).toHaveTextContent('1')
    expect(within(issues).getByText('2')).toBeVisible()
    expect(nav.getByRole('button', { name: /^Pull requests/ })).toHaveTextContent(/^Pull requests1$/)

    mod('b')
    expect(within(issues).getByRole('img', { name: '1 unread notification' })).toBeVisible()
    expect(issues).toHaveAttribute('title', 'Open issues · 1 unread notification')
    expect(nav.getByRole('button', { name: 'Pull requests' })).toHaveAttribute('title', 'Open pull requests')
  })

  it('names one uncommitted change in the singular', async () => {
    answerWith({ repositories: [{ ...repo, checkoutPath: '/src/widgets' }] })
    api.gitStatus.mockResolvedValue({ branch: 'main', ahead: 1, behind: 0, staged: 0, unstaged: 1, untracked: 0, conflicted: 0 })
    await renderApp()
    expect(await within(sidebar()!).findByRole('img', { name: 'main · 1 uncommitted change · 1 ahead' })).toBeVisible()
  })

  it('tells repositories with the same name apart, also in the toolbar and once collapsed', async () => {
    answerWith({ repositories: ['acme/widgets', 'acme/gitdeck-web', 'acme/api', 'globex/api', 'acme/.github'].map((slug, index) => ({ ...repo, id: index + 1, slug })) })
    await renderApp()
    const nav = within(sidebar()!)
    const other = nav.getByRole('button', { name: 'globex/api' })
    expect(nav.getByRole('button', { name: 'acme/api' })).toBeVisible()
    fireEvent.click(other)
    expect(screen.getByRole('heading', { name: 'All · globex/api' })).toBeVisible()
    fireEvent.click(other)
    fireEvent.click(nav.getByRole('button', { name: /^widgets/ }))
    expect(screen.getByRole('heading', { name: 'All · widgets' })).toBeVisible()

    mod('b')
    for (const [letters, slug] of [['WI', 'acme/widgets'], ['GW', 'acme/gitdeck-web'], ['AA', 'acme/api'], ['GA', 'globex/api'], ['GI', 'acme/.github']]) {
      expect(nav.getByText(letters).closest('button')).toHaveAttribute('title', slug)
    }
    expect(nav.getByText('WI')).toHaveClass('text-foreground')
    expect(nav.getByText('GW')).toHaveClass('text-subtle-foreground')
  })
})

describe('An empty list', () => {
  it('says which view is empty; Inbox zero and the snoozed items belong to All', async () => {
    const snoozed = (id: number) => ({ ...seen(id), snoozedUntil: '2099-01-01T00:00:00Z' })
    answerWith({ items: fakeItems.slice(0, 2), triage: [snoozed(1), snoozed(2)] })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Inbox zero' })).toBeVisible()
    expect(screen.getByText('Nothing needs you right now. 2 snoozed items come back later.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Show snoozed' })).toBeVisible()
    for (const [view, title] of [['Assigned to me', 'Nothing assigned to you'], ['Created by me', 'Nothing opened by you'],
      ['Review requests', 'No review requests'], ['Pull requests', 'No open pull requests'], ['Issues', 'No open issues']]) {
      fireEvent.click(within(sidebar()!).getByRole('button', { name: view }))
      expect(await screen.findByRole('heading', { name: title })).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Show snoozed' })).toBeNull()
    }
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^All/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Show snoozed' }))
    expect(screen.getByRole('heading', { name: 'Snoozed' })).toBeVisible()
    expect(row('Widgets flicker')).toBeVisible()
  })

  it('has no key hints, which act on rows', async () => {
    await renderApp()
    expect(within(list()).getByText('Move')).toBeVisible()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'no such item' } })
    expect(await screen.findByRole('heading', { name: 'No matching items' })).toBeVisible()
    expect(within(list()).queryByText('Move')).toBeNull()
  })
})

describe('A status chosen in another view', () => {
  it('neither filters Snoozed, which has no status, nor gets lost there', async () => {
    answerWith({ items: [{ ...fakeItems[0], labels: ['bug'] }] })
    await renderApp()
    fireEvent.click(screen.getByRole('radio', { name: 'Closed' }))
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Snoozed/ }))
    expect(await screen.findByRole('heading', { name: 'Nothing snoozed' })).toBeVisible()
    expect(screen.queryByRole('radiogroup', { name: 'Status' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reset filter options' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Label All labels' }))
    fireEvent.click(screen.getByRole('option', { name: 'bug' }))
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^All/ }))
    expect(screen.getByRole('radio', { name: 'Closed' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Label bug' })).toBeVisible()
  })
})

describe('Clearing what narrows the list', () => {
  const search = () => screen.getByRole('searchbox', { name: 'Filter issues and pull requests' })
  const reset = () => screen.queryByRole('button', { name: 'Reset filter options' })
  const repository = (name: string) => within(sidebar()!).getByRole('button', { name: new RegExp(`^${name}`) })
  beforeEach(() => answerWith({
    repositories: [repo, { ...repo, id: 2, slug: 'acme/gadgets' }],
    items: [...fakeItems.slice(0, 2), { ...fakeItems[2], labels: ['bug'] }],
  }))

  it('clears the text with a button in the field, which keeps the focus', async () => {
    await renderApp()
    expect(screen.queryByRole('button', { name: 'Clear text' })).toBeNull()
    fireEvent.change(search(), { target: { value: 'picker' } })
    expect(reset()).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Clear text' }))
    expect(search()).toHaveValue('')
    expect(search()).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Clear text' })).toBeNull()
    expect(reset()).toBeNull()
  })

  it('resets the text and the options, and keeps the repository', async () => {
    await renderApp()
    fireEvent.click(repository('widgets'))
    fireEvent.change(search(), { target: { value: 'picker' } })
    fireEvent.click(screen.getByRole('button', { name: 'Label All labels' }))
    fireEvent.click(screen.getByRole('option', { name: 'bug' }))
    await waitFor(() => expect(within(list()).queryByText('Add the widget picker')).toBeNull())
    fireEvent.click(reset()!)
    expect(search()).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Label All labels' })).toBeVisible()
    expect(row('Widgets flicker')).toBeVisible()
    expect(repository('widgets')).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers a button for each thing that empties the list', async () => {
    await renderApp()
    fireEvent.change(search(), { target: { value: 'no such item' } })
    expect(await screen.findByRole('heading', { name: 'No matching items' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Show all repositories' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    fireEvent.click(repository('gadgets'))
    expect(screen.getByRole('heading', { name: 'No matching items' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Reset filters' })).toBeNull()
    fireEvent.change(search(), { target: { value: 'picker' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Reset filters' }))
    expect(search()).toHaveValue('')
    fireEvent.change(search(), { target: { value: 'picker' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show all repositories' }))
    expect(row('Picker loses focus')).toBeVisible()
    expect(within(list()).queryByText('Widgets flicker')).toBeNull()
  })
})

describe('A repository that does not sync', () => {
  const failing = { ...fakeDashboard, repositories: [{ ...repo, syncError: 'Could not reach GitHub.' }] }
  const alerts = () => screen.queryAllByRole('alert').map(alert => alert.textContent)
  /** Waits longer than a notice needs to fade out. */
  const stays = (text: string | RegExp) => expect(waitFor(() => expect(screen.queryByText(text)).toBeNull(), { timeout: 500 })).rejects.toThrow()
  /** Every sync after the first, automatic one answers with the error. */
  async function renderThenFail() {
    await renderApp()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled())
    api.sync.mockResolvedValue(failing)
  }

  it('is named once in the list, by the banner', async () => {
    await renderThenFail()
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    await screen.findByRole('alert')
    expect(alerts()).toEqual([expect.stringContaining('acme/widgets did not sync. Could not reach GitHub.')])
    expect(screen.queryByText('Repositories synced.')).toBeNull()
  })

  it('is named once on its own page in Settings', async () => {
    await renderThenFail()
    openSettingsPage('Repositories')
    fireEvent.click(screen.getByRole('button', { name: 'Sync' }))
    await screen.findByRole('alert')
    expect(alerts()).toEqual(['Could not reach GitHub.'])
  })

  it.each([
    ['the list', () => mod('1'), 'acme/widgets did not sync. Could not reach GitHub.'],
    ['its own page', () => fireEvent.click(screen.getByRole('button', { name: /^Repositories/ })), 'Could not reach GitHub.'],
  ])('is named by a notice on another page of Settings, until %s names it', async (_place, go, named) => {
    await renderThenFail()
    openSettingsPage('Shortcuts')
    mod('r')
    expect(await screen.findByRole('alert')).toHaveTextContent('acme/widgets: Could not reach GitHub.')
    go()
    await waitFor(() => expect(alerts()).toEqual([expect.stringContaining(named)]))
  })

  it.each([
    ['Repositories synced.', () => { api.sync.mockResolvedValueOnce(fakeDashboard) }],
    ['The database is locked.', () => { api.sync.mockRejectedValueOnce('The database is locked.') }],
    ['acme/widgets: Could not reach GitHub.', () => openSettingsPage('Shortcuts')],
  ])('takes back what the sync before it said: %s', async (message, arrange) => {
    await renderThenFail()
    arrange()
    mod('r')
    expect(await screen.findByText(message)).toBeVisible()
    mod('1')
    mod('r')
    expect(await screen.findByText('acme/widgets did not sync.')).toBeVisible()
    await waitFor(() => expect(screen.queryByText(message)).toBeNull())
  })

  it('leaves the notice of something else', async () => {
    await renderThenFail()
    press('j')
    press('e')
    await screen.findByText(/^Archived acme/)
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    expect(await screen.findByText('acme/widgets did not sync.')).toBeVisible()
    await stays(/^Archived acme/)
  })

  it('is not the same as a sync that did not run, which always gets a notice', async () => {
    await renderThenFail()
    api.sync.mockRejectedValue('The database is locked.')
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The database is locked.')
    openSettingsPage('Shortcuts')
    mod('1')
    await stays('The database is locked.')
  })
})

describe('macOS menu bar', () => {
  it('runs the command of the chosen menu item', async () => {
    localStorage.setItem('gitdeck.project', JSON.stringify({ owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' }))
    await renderApp()
    act(() => chooseMenu('go-board'))
    expect(await screen.findByRole('region', { name: 'In Progress' })).toBeInTheDocument()
    act(() => chooseMenu('go-inbox'))
    expect(await screen.findByText('Widgets flicker')).toBeInTheDocument()
    act(() => chooseMenu('palette'))
    expect(palette()).toBeInTheDocument()
  })

  it('toggles the sidebar once when a shortcut reaches both the key handler and the menu', async () => {
    await renderApp()
    expect(sidebar()).toBeInTheDocument()
    mod('b')
    act(() => chooseMenu('toggle-sidebar'))
    expect(screen.getByRole('button', { name: 'Expand sidebar', expanded: false })).toBeInTheDocument()
    mod('b')
    expect(screen.getByRole('button', { name: 'Collapse sidebar', expanded: true })).toBeInTheDocument()
  })

  it('ignores the menu while a dialog is open, and ids it does not know', async () => {
    await renderApp()
    mod('k')
    act(() => chooseMenu('toggle-sidebar'))
    act(() => chooseMenu('quit'))
    // The open dialog hides the rest of the window from role queries.
    expect(document.querySelector('nav[aria-label=Sidebar]')).toBeInTheDocument()
  })
})

it('shows working filters as soon as the Pull requests view opens', async () => {
  const closedPull = { ...item(4, 'pull_request', 43, 'Remove the legacy picker', 'https://github.com/acme/widgets/pull/43'), state: 'closed', labels: ['cleanup'], assignees: ['ann'] }
  const dashboard = { ...fakeDashboard, items: [...fakeItems, closedPull] }
  api.dashboard.mockResolvedValue(dashboard)
  api.sync.mockResolvedValue(dashboard)
  await renderApp()
  fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Pull requests/ }))

  const filters = within(screen.getByRole('group', { name: 'Filters' }))
  const search = filters.getByRole('searchbox', { name: 'Filter issues and pull requests' })
  const status = within(filters.getByRole('radiogroup', { name: 'Status' }))
  const label = filters.getByRole('button', { name: 'Label All labels' })
  const assignee = filters.getByRole('button', { name: 'Assignee Anyone' })
  expect(status.getByRole('radio', { name: 'Open', checked: true })).toBeVisible()
  expect(label).toBeVisible()
  expect(assignee).toBeVisible()
  expect(row('Add the widget picker')).toBeVisible()

  fireEvent.click(status.getByRole('radio', { name: 'All' }))
  expect(row('Remove the legacy picker')).toBeVisible()
  fireEvent.click(label)
  fireEvent.click(screen.getByRole('option', { name: 'cleanup' }))
  expect(row('Remove the legacy picker')).toBeVisible()
  expect(within(list()).queryByText('Add the widget picker')).toBeNull()
  fireEvent.click(label)
  fireEvent.click(screen.getByRole('option', { name: 'All labels' }))
  fireEvent.click(assignee)
  fireEvent.click(screen.getByRole('option', { name: 'ann' }))
  expect(row('Remove the legacy picker')).toBeVisible()
  expect(within(list()).queryByText('Add the widget picker')).toBeNull()

  fireEvent.click(filters.getByRole('button', { name: 'Reset filter options' }))
  expect(label).toHaveAccessibleName('Label All labels')
  expect(assignee).toHaveAccessibleName('Assignee Anyone')
  expect(row('Add the widget picker')).toBeVisible()
  expect(within(list()).queryByText('Remove the legacy picker')).toBeNull()

  fireEvent.click(status.getByRole('radio', { name: 'All' }))
  mod('f')
  expect(search).toHaveFocus()
  const listUpdates = new MutationObserver(() => {})
  listUpdates.observe(list(), { attributeFilter: ['aria-busy'], attributeOldValue: true })
  try {
    fireEvent.change(search, { target: { value: 'legacy picker' } })
    expect(listUpdates.takeRecords().map(update => update.oldValue)).toEqual(['false', 'true'])
    expect(list()).toHaveAttribute('aria-busy', 'false')
    expect(row('Remove the legacy picker')).toBeVisible()
    expect(within(list()).queryByText('Add the widget picker')).toBeNull()
  } finally {
    listUpdates.disconnect()
  }
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(search).toHaveValue('')
  expect(search).toHaveFocus()
  expect(row('Add the widget picker')).toBeVisible()
})

it('remembers the repository selection across restarts and keeps it cleared when reset', async () => {
  const dashboard: Dashboard = {
    ...fakeDashboard,
    repositories: [repo, { ...repo, id: 2, slug: 'acme/gadgets' }, { ...repo, id: 3, slug: 'acme/tools' }],
    items: [
      ...fakeItems,
      { ...item(4, 'issue', 9, 'Fix gadgets', 'https://github.com/acme/gadgets/issues/9'), repositoryId: 2 },
      { ...item(5, 'issue', 10, 'Fix tools', 'https://github.com/acme/tools/issues/10'), repositoryId: 3 },
    ],
  }
  api.dashboard.mockResolvedValue(dashboard)
  api.sync.mockResolvedValue(dashboard)
  const app = await renderApp()
  fireEvent.click(within(sidebar()!).getByRole('button', { name: /^widgets/ }))
  fireEvent.click(within(sidebar()!).getByRole('button', { name: /^gadgets/ }))
  app.unmount()

  // Reconnecting a repository can give it a different local ID.
  const reconnected = {
    ...dashboard,
    repositories: dashboard.repositories.map(entry => ({ ...entry, id: entry.id + 10 })),
    items: dashboard.items.map(entry => ({ ...entry, repositoryId: entry.repositoryId + 10 })),
  }
  api.dashboard.mockResolvedValue(reconnected)
  api.sync.mockResolvedValue(reconnected)
  const reopened = await renderApp()
  expect(within(sidebar()!).getByRole('button', { name: /^widgets/, pressed: true })).toBeVisible()
  expect(within(sidebar()!).getByRole('button', { name: /^gadgets/, pressed: true })).toBeVisible()
  expect(row('Fix gadgets')).toBeVisible()
  expect(within(list()).queryByText('Fix tools')).not.toBeInTheDocument()
  fireEvent.click(within(sidebar()!).getByRole('button', { name: 'Clear repository filter' }))
  reopened.unmount()

  await renderApp()
  expect(within(sidebar()!).getByRole('button', { name: /^widgets/, pressed: false })).toBeVisible()
  expect(within(sidebar()!).getByRole('button', { name: /^gadgets/, pressed: false })).toBeVisible()
  expect(row('Fix tools')).toBeVisible()
})

it('applies the expanded filter query locally and sends unsupported qualifiers to GitHub', async () => {
  const issue: WorkItem = {
    ...fakeItems[0], labels: ['bug', 'needs triage'],
    filterMetadata: {
      createdAt: '2026-01-01T00:00:00Z', closedAt: null, mergedAt: null,
      milestone: 'Release 1', issueType: 'Bug', headRef: null, locked: false, stateReason: null,
    },
  }
  const dashboard = { ...fakeDashboard, items: [issue, ...fakeItems.slice(1)] }
  api.dashboard.mockResolvedValue(dashboard)
  api.sync.mockResolvedValue(dashboard)
  api.openLink.mockResolvedValue(undefined)
  await renderApp()

  const more = screen.getByRole('button', { name: 'More filters', expanded: false })
  expect(screen.queryByLabelText('Filter query')).not.toBeInTheDocument()
  fireEvent.click(more)
  const advanced = within(screen.getByRole('group', { name: 'Advanced filters' }))
  const input = advanced.getByRole<HTMLInputElement>('combobox', { name: 'Filter query' })
  expect(advanced.queryByRole('checkbox')).not.toBeInTheDocument()
  expect(input).toHaveValue('is:open sort:updated-desc')

  const user = userEvent.setup()
  await user.clear(input)
  await user.keyboard('mil')
  expect(advanced.getByRole('option', { name: 'Milestone' })).toBeVisible()
  await user.keyboard('{ArrowDown}{Enter}')
  expect(input).toHaveValue('milestone:')
  expect(advanced.getByRole('option', { name: 'Release 1' })).toBeVisible()
  await user.keyboard('{ArrowDown}{Enter}')
  expect(input).toHaveValue('milestone:"Release 1" ')
  expect(row('Add the widget picker')).toBeVisible()
  await user.keyboard('{Enter}')
  expect(within(list()).queryByText('Add the widget picker')).toBeNull()
  fireEvent.click(advanced.getByRole('button', { name: 'Clear filter query' }))
  expect(input).toHaveValue('is:open sort:updated-desc')
  expect(row('Add the widget picker')).toBeVisible()

  fireEvent.change(input, { target: { value: 'sort:created-asc is:issue state:open type:Bug label:bug label:"needs triage" milestone:"Release 1" created:2026-01-01..2026-01-01' } })
  fireEvent.click(advanced.getByRole('button', { name: 'Apply' }))
  expect(input.value).toContain('milestone:"Release 1"')
  expect(row('Widgets flicker')).toBeVisible()
  expect(within(list()).queryByText('Add the widget picker')).toBeNull()
  expect(within(list()).queryByText('Picker loses focus')).toBeNull()

  fireEvent.change(input, { target: { value: 'is:issue linked:pr OR mentions:@me' } })
  fireEvent.click(advanced.getByRole('button', { name: 'Apply' }))
  expect(advanced.getByRole('alert')).toHaveTextContent('linked:pr')
  expect(row('Widgets flicker')).toBeVisible()
  fireEvent.click(advanced.getByRole('button', { name: 'Search on GitHub' }))
  const searchUrl = new URL(api.openLink.mock.calls[0][0])
  expect(searchUrl.origin).toBe('https://github.com')
  expect(searchUrl.searchParams.get('q')).toBe('is:issue linked:pr OR mentions:@me')
  fireEvent.click(more)
  expect(row('Widgets flicker')).toBeVisible()
  expect(within(list()).queryByText('Add the widget picker')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Reset filter options' }))
  expect(row('Add the widget picker')).toBeVisible()
})

describe('Saved views', () => {
  const listed = (title: string) => within(list()).queryByText(title)
  const saveButton = () => screen.queryByRole('button', { name: 'Save as view…' })
  const savedRow = (name: string) => within(sidebar()!).queryByRole('button', { name: new RegExp(`^${name}`) })
  const filter = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })
  async function saveAs(name: string) {
    fireEvent.click(await screen.findByRole('button', { name: 'Save as view…' }))
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: name } })
    fireEvent.click(screen.getByRole('button', { name: 'Save view' }))
  }

  it('toggles multiple repositories and restores them together from a saved view', async () => {
    const dashboard = {
      ...fakeDashboard,
      repositories: [repo, { ...repo, id: 2, slug: 'acme/gadgets' }, { ...repo, id: 3, slug: 'acme/tools' }],
      items: [
        ...fakeItems,
        { ...item(4, 'issue', 9, 'Fix gadgets', 'https://github.com/acme/gadgets/issues/9'), repositoryId: 2 },
        { ...item(5, 'pull_request', 10, 'Update gadgets', 'https://github.com/acme/gadgets/pull/10'), repositoryId: 2 },
        { ...item(6, 'issue', 11, 'Fix tools', 'https://github.com/acme/tools/issues/11'), repositoryId: 3 },
      ],
    }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    await renderApp()
    const nav = within(sidebar()!)
    const widgets = nav.getByRole('button', { name: /^widgets/, pressed: false })
    const gadgets = nav.getByRole('button', { name: /^gadgets/, pressed: false })

    fireEvent.click(widgets)
    expect(listed('Widgets flicker')).toBeVisible()
    expect(listed('Fix gadgets')).not.toBeInTheDocument()
    fireEvent.click(gadgets)
    expect(widgets).toHaveAttribute('aria-pressed', 'true')
    expect(gadgets).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'All · 2 repositories' })).toBeVisible()
    expect(listed('Add the widget picker')).toBeVisible()
    expect(listed('Fix gadgets')).toBeVisible()
    expect(listed('Update gadgets')).toBeVisible()
    expect(listed('Fix tools')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'More filters' }))
    const query = screen.getByRole<HTMLInputElement>('combobox', { name: 'Filter query' })
    expect(query.value).toContain('repo:acme/widgets')
    expect(query.value).toContain('repo:acme/gadgets')
    await saveAs('My active repositories')
    await waitFor(() => expect(savedRow('My active repositories')).toHaveAttribute('aria-current', 'page'))
    expect(JSON.parse(localStorage.getItem('gitdeck.saved-views')!)[0].repositories).toEqual(['acme/gadgets', 'acme/widgets'])

    fireEvent.click(gadgets)
    expect(widgets).toHaveAttribute('aria-pressed', 'true')
    expect(listed('Fix gadgets')).not.toBeInTheDocument()
    fireEvent.click(nav.getByRole('button', { name: 'Clear repository filter' }))
    expect(listed('Fix tools')).toBeVisible()
    fireEvent.click(savedRow('My active repositories')!)
    expect(listed('Update gadgets')).toBeVisible()
    expect(listed('Fix tools')).not.toBeInTheDocument()

    fireEvent.change(query, { target: { value: 'repo:ACME/tools repo:acme/gadgets is:open' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(listed('Fix tools')).toBeVisible()
    expect(listed('Update gadgets')).toBeVisible()
    expect(listed('Widgets flicker')).not.toBeInTheDocument()
    expect(nav.getByRole('button', { name: /^tools/, pressed: true })).toBeVisible()
  })

  it('saves the filters as a view in the sidebar, and selecting it applies them', async () => {
    await renderApp()
    expect(within(sidebar()!).queryByText('Saved')).toBeNull()
    expect(saveButton()).toBeNull()

    filter('picker')
    expect(saveButton()).toBeEnabled()
    await waitFor(() => expect(listed('Widgets flicker')).toBeNull())
    await saveAs('Picker work')
    await waitFor(() => expect(savedRow('Picker work')).toHaveAttribute('aria-current', 'page'))
    expect(savedRow('Picker work')).toHaveTextContent('2')
    expect(within(sidebar()!).getByRole('button', { name: /^All/ })).not.toHaveAttribute('aria-current')
    expect(JSON.parse(localStorage.getItem('gitdeck.saved-views')!)).toEqual([
      { name: 'Picker work', view: 'all', query: 'picker', filters: expect.objectContaining({ status: 'open', label: '', assignee: '' }), repositories: [] },
    ])

    // Changing the filter leaves the saved view; selecting it puts the filter back.
    filter('')
    await waitFor(() => expect(listed('Widgets flicker')).toBeInTheDocument())
    expect(savedRow('Picker work')).not.toHaveAttribute('aria-current')
    expect(saveButton()).toBeNull()
    fireEvent.click(savedRow('Picker work')!)
    await waitFor(() => expect(listed('Widgets flicker')).toBeNull())
    expect(screen.getByRole('searchbox')).toHaveValue('picker')
    expect(savedRow('Picker work')).toHaveAttribute('aria-current', 'page')

    // The same name again, in another case, is refused and the dialog stays open.
    await saveAs('picker WORK')
    expect(await screen.findByRole('alert')).toHaveTextContent('A view named "picker WORK" already exists. Enter a different name.')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull())
    expect(JSON.parse(localStorage.getItem('gitdeck.saved-views')!)).toHaveLength(1)
  })

  it('renames and deletes a saved view from its row and the command palette, with Undo', async () => {
    localStorage.setItem('gitdeck.saved-views', JSON.stringify([{ name: 'Pickers', view: 'pulls', query: 'picker', filters: {}, repository: 'acme/gone' }]))
    await renderApp()
    mod('k')
    expect(paletteTitles()).toContain('Go to Pickers')
    expect(paletteTitles()).not.toContain('Save current filters as view…')
    expect(paletteTitles().some(title => title?.startsWith('Delete saved view'))).toBe(false)
    fireEvent.change(palette()!, { target: { value: 'go to pickers' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    // Its repository is no longer connected: the view and the text filter still apply.
    await waitFor(() => expect(listed('Picker loses focus')).toBeNull())
    expect(listed('Add the widget picker')).toBeInTheDocument()
    expect(savedRow('Pickers')).toHaveAttribute('aria-current', 'page')

    fireEvent.click(within(sidebar()!).getByRole('button', { name: 'Rename Pickers' }))
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Picker PRs' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    await waitFor(() => expect(savedRow('Picker PRs')).toHaveAttribute('aria-current', 'page'))

    mod('k')
    expect(paletteTitles()).toContain('Save current filters as view…')
    fireEvent.change(palette()!, { target: { value: 'delete saved view picker prs' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    await waitFor(() => expect(savedRow('Picker PRs')).toBeNull())
    expect(localStorage.getItem('gitdeck.saved-views')).toBe('[]')
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(savedRow('Picker PRs')).toBeInTheDocument())

    fireEvent.click(within(sidebar()!).getByRole('button', { name: 'Delete Picker PRs' }))
    await waitFor(() => expect(within(sidebar()!).queryByText('Saved')).toBeNull())
  })

  it('names the view in the toolbar, and takes its filters along when you leave it', async () => {
    localStorage.setItem('gitdeck.saved-views', JSON.stringify([{ name: 'Picker work', view: 'issues', query: 'picker', filters: { status: 'all' }, repositories: ['acme/widgets'] }]))
    await renderApp()
    const issues = within(sidebar()!).getByRole('button', { name: /^Issues/ })
    const leaves = async () => {
      fireEvent.click(issues)
      expect(screen.getByRole('searchbox')).toHaveValue('')
      expect(screen.getByRole('radio', { name: 'Open' })).toBeChecked()
      expect(screen.getByRole('heading', { name: 'Issues' })).toBeVisible()
      expect(await within(list()).findByText('Widgets flicker')).toBeVisible()
      expect(within(sidebar()!).getByRole('button', { name: /^widgets/ })).toHaveAttribute('aria-pressed', 'false')
    }
    fireEvent.click(savedRow('Picker work')!)
    expect(screen.getByRole('heading', { name: 'Picker work · widgets' })).toBeVisible()
    await waitFor(() => expect(listed('Widgets flicker')).toBeNull())
    await leaves()

    // The filters wait behind the board: ⌘1 shows them again, choosing a view leaves them.
    fireEvent.click(savedRow('Picker work')!)
    mod('2')
    expect(savedRow('Picker work')).not.toHaveAttribute('aria-current')
    mod('k')
    expect(paletteTitles()).not.toContain('Delete saved view Picker work')
    fireEvent.keyDown(palette()!, { key: 'Escape' })
    mod('1')
    expect(screen.getByRole('heading', { name: 'Picker work · widgets' })).toBeVisible()
    mod('2')
    await leaves()
  })

  it('gives way to the plain view when its repository is gone and it has no other filter', async () => {
    localStorage.setItem('gitdeck.saved-views', JSON.stringify([{ name: 'Gadgets', view: 'all', query: '', filters: {}, repositories: ['acme/gadgets'] }]))
    await renderApp()
    expect(screen.getByRole('heading', { name: 'All' })).toBeVisible()
    expect(savedRow('Gadgets')).not.toHaveAttribute('aria-current')
    expect(within(sidebar()!).getByRole('button', { name: /^All/ })).toHaveAttribute('aria-current')
  })

  it('keeps the filters you set yourself when the view changes', async () => {
    await renderApp()
    filter('picker')
    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Issues/ }))
    expect(screen.getByRole('searchbox')).toHaveValue('picker')
    await waitFor(() => expect(listed('Widgets flicker')).toBeNull())
    expect(listed('Picker loses focus')).toBeVisible()
  })
})

describe('Pull request status', () => {
  it('shows synced PR metadata before the detail request returns and replaces it with live data', async () => {
    const synced: WorkItem = {
      ...fakeItems[1], reviewDecision: 'APPROVED', checks: 'success',
      requestedReviewers: ['alice'], labels: ['synced label'], body: 'Synced description.',
    }
    const data = { ...fakeDashboard, items: [fakeItems[0], synced, fakeItems[2]] }
    api.dashboard.mockResolvedValue(data)
    api.sync.mockResolvedValue(data)
    let finishDetails!: (details: ItemDetails) => void
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(resolve => { finishDetails = resolve }))
    await renderApp()
    const preview = within(await openItem(synced.title))

    expect(api.itemDetails).toHaveBeenCalledWith(synced.url, synced.updatedAt)
    expect(preview.getByText('Approved')).toBeVisible()
    expect(preview.getByText('Checks passed')).toBeVisible()
    expect(preview.getByText('Synced description.')).toBeVisible()
    expect(preview.getByText('synced label')).toBeVisible()
    expect(preview.getByRole('img', { name: 'alice: review requested' })).toBeVisible()
    expect(preview.getByRole('button', { name: 'Merge' })).toBeDisabled()

    await act(async () => finishDetails({ ...fakePull, updatedAt: '2026-01-04T00:00:00Z', state: 'open', pull: { ...fakePull.pull!, isDraft: false } }))
    expect(preview.getByRole('button', { name: 'Review' })).toBeEnabled()
    expect(preview.getByRole('button', { name: '2 of 4 passing' })).toBeVisible()
    expect(preview.getByText('A picker for widgets.')).toBeVisible()
    expect(preview.queryByText('Approved')).toBeNull()
    expect(preview.queryByText('Checks passed')).toBeNull()
    expect(preview.queryByText('synced label')).toBeNull()
    expect(preview.queryByRole('img', { name: 'alice: review requested' })).toBeNull()
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith(synced.repositoryId, false))
  })

  it('groups PR metadata together, and g r lists the review requests', async () => {
    const asked: WorkItem = { ...fakeItems[1], author: 'bob', requestedReviewers: ['ann'], reviewDecision: 'REVIEW_REQUIRED', checks: 'failure' }
    const data = { ...fakeDashboard, items: [fakeItems[0], asked, fakeItems[2]] }
    api.dashboard.mockResolvedValue(data)
    api.sync.mockResolvedValue(data)
    await renderApp()
    const pull = within(row('Add the widget picker'))
    const titleLine = within(pull.getByText('Add the widget picker').parentElement!)
    expect(titleLine.getByRole('time')).toHaveAttribute('datetime', asked.updatedAt)
    const metadata = within(pull.getByText('#42').parentElement!)
    expect(metadata.getByTitle('Checks failed')).toHaveTextContent('Checks failed')
    expect(metadata.getByTitle('Review required')).toHaveTextContent('Review required')
    expect(within(row('Widgets flicker')).queryByText(/Checks|Review|Approved/)).toBeNull()
    press('g')
    press('r')
    await waitFor(() => expect(within(list()).queryByText('Widgets flicker')).toBeNull())
    expect(row('Add the widget picker')).toBeInTheDocument()
  })
})

describe('Notifications', () => {
  it('marks an item read once across Inbox tabs and updates the notification badges', async () => {
    const updatedAt = '2026-01-04T00:00:00Z'
    const notifications = fakeItems.slice(0, 2).map((work): Dashboard['notifications'][number] => ({
      eventId: `mention-${work.id}`, url: work.url, repo: repo.slug, number: work.number, title: work.title,
      event: 'mention', actor: 'bob', updatedAt,
    }))
    const dashboard = { ...fakeDashboard, notifications }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    api.markSeen.mockImplementation(async (id: number) => ({ ...seen(id), seenAt: updatedAt }))
    await renderApp()

    const nav = within(sidebar()!)
    const inbox = nav.getByRole('button', { name: /^All/ })
    const activity = nav.getByRole('button', { name: /^Notifications/ })
    expect(await within(activity).findByLabelText('2 unread notifications')).toBeVisible()
    fireEvent.click(activity)
    const issueActions = within(screen.getByRole('group', { name: 'Actions for Widgets flicker' }))
    fireEvent.click(issueActions.getByRole('button', { name: 'Mark as read' }))
    expect(await within(inbox).findByLabelText('1 unread notification')).toBeVisible()
    expect(within(activity).getByLabelText('1 unread notification')).toBeVisible()
    expect(api.setBadge).toHaveBeenLastCalledWith(1)
    expect(row(fakeItems[0].title)).not.toHaveTextContent('Unread:')

    fireEvent.click(inbox)
    expect(row(fakeItems[0].title)).not.toHaveTextContent('Unread:')
    await openItem(fakeItems[0].title)
    expect(api.markSeen).toHaveBeenCalledTimes(1)

    await openItem(fakeItems[1].title)
    await waitFor(() => expect(api.setBadge).toHaveBeenLastCalledWith(0))
    fireEvent.click(activity)
    expect(row(fakeItems[1].title)).not.toHaveTextContent('Unread:')
    expect(activity).toHaveTextContent(/^Notifications$/)
    expect(api.markSeen.mock.calls).toEqual([[1, true], [2, true]])
  })

  it('counts only unread notifications for the repositories selected in the sidebar', async () => {
    const gadgets = { ...repo, id: 2, slug: 'acme/gadgets', webUrl: 'https://github.com/acme/gadgets' }
    const gadgetPull = {
      ...item(4, 'pull_request', 9, 'Fix gadgets', `${gadgets.webUrl}/pull/9`), repositoryId: gadgets.id,
      requestedReviewers: ['ann'],
    }
    const event = (work: WorkItem, repo: Repository, event: NotifiedEvent, updatedAt = '2026-01-03T00:00:00Z') => ({
      eventId: `${work.id}:${event}`, event, actor: 'bob', updatedAt,
      url: work.url, title: work.title, repo: repo.slug, number: work.number,
    })
    const dashboard: Dashboard = {
      ...fakeDashboard, repositories: [repo, gadgets], items: [...fakeItems, gadgetPull],
      notifications: [
        event(fakeItems[0], repo, 'mention'),
        event(fakeItems[1], repo, 'comment'),
        event(gadgetPull, gadgets, 'review_requested'),
        event(gadgetPull, gadgets, 'review_commented'),
      ],
    }
    api.dashboard.mockResolvedValue(dashboard)
    api.sync.mockResolvedValue(dashboard)
    await renderApp()
    const nav = within(sidebar()!)
    const all = () => within(nav.getByRole('button', { name: /^All/ }))
    const pulls = () => within(nav.getByRole('button', { name: /^Pull requests/ }))
    expect(await all().findByLabelText('2 unread notifications')).toBeVisible()
    fireEvent.click(nav.getByRole('button', { name: /^widgets/ }))
    expect(await all().findByLabelText('1 unread notification')).toBeVisible()
    expect(pulls().queryByLabelText(/unread/)).toBeNull()
    fireEvent.click(nav.getByRole('button', { name: /^gadgets/ }))
    expect(await all().findByLabelText('2 unread notifications')).toBeVisible()
    fireEvent.click(nav.getByRole('button', { name: /^widgets/ }))
    expect(await all().findByLabelText('1 unread notification')).toBeVisible()
    expect(pulls().getByLabelText('1 unread notification')).toBeVisible()

    await openItem(gadgetPull.title)
    await waitFor(() => expect(all().queryByLabelText(/unread/)).toBeNull())
    fireEvent.click(nav.getByRole('button', { name: 'Clear repository filter' }))
    expect(await all().findByLabelText('1 unread notification')).toBeVisible()
  })

  it('names the event on the row, counts it on the app icon and opens the item a notification asks for', async () => {
    const mention = { eventId: 'mention', url: fakeIssue.url, repo: 'acme/widgets', number: 7, title: 'Widgets flicker',
      event: 'mention' as const, actor: 'bob', updatedAt: '2026-01-03T00:00:00Z' }
    const notified = { ...fakeDashboard, notifications: [mention] }
    api.dashboard.mockResolvedValue(notified)
    api.sync.mockResolvedValue(notified)
    await renderApp()
    expect(await within(list()).findByText('Mentioned')).toBeInTheDocument()
    await waitFor(() => expect(api.setBadge).toHaveBeenLastCalledWith(1))
    expect(panel()).toBeNull()

    const open = await openFromNotification(fakePull.url)
    expect(row('Add the widget picker')).toHaveAttribute('aria-current', 'true')
    expect(await within(open).findByRole('heading', { name: 'Add the widget picker' })).toBeInTheDocument()

    // A poll that raised events asks for a reload.
    api.dashboard.mockResolvedValue(fakeDashboard)
    act(() => api.onNotified.mock.calls[0][0]())
    await waitFor(() => expect(api.setBadge).toHaveBeenLastCalledWith(0))
  })

  it('shows only the latest action and its actor for merged and closed items in Notifications', async () => {
    const merged: WorkItem = { ...fakeItems[1], state: 'merged' }
    const closed: WorkItem = { ...fakeItems[0], state: 'closed' }
    const updatedAt = '2026-01-04T00:00:00Z'
    const linked = (item: WorkItem) => ({ url: item.url, title: item.title, repo: 'acme/widgets', number: item.number, updatedAt })
    const notified: Dashboard = { ...fakeDashboard, items: [merged, closed], notifications: [
      { ...linked(merged), eventId: 'merged', event: 'merged', actor: 'bob' },
      { ...linked(closed), eventId: 'closed', event: 'closed', actor: 'alice' },
      { ...linked(merged), eventId: 'reviewer', event: 'review_requested', actor: 'dee' },
      { ...linked(merged), eventId: 'changes', event: 'changes_requested', actor: 'sam' },
      { ...linked(merged), eventId: 'comment', event: 'comment', actor: 'lee' },
    ] }
    api.dashboard.mockResolvedValue(notified)
    api.sync.mockResolvedValue(notified)
    wide = true
    render(<App />)
    const notifications = within(sidebar()!).getByRole('button', { name: /^Notifications/ })
    fireEvent.click(notifications)
    expect(await within(list()).findByText(merged.title)).toBeVisible()
    const pull = within(row(merged.title)!)
    for (const text of ['PR merged', '@bob']) expect(pull.getByText(text)).toBeVisible()
    for (const text of ['Review requested', 'Changes requested', 'New comment', '@dee', '@sam', '@lee']) {
      expect(pull.queryByText(text)).toBeNull()
    }
    expect(within(row(closed.title)!).getByText('Issue closed')).toBeVisible()
    expect(within(row(closed.title)!).getByText('@alice')).toBeVisible()
    expect(await within(notifications).findByLabelText('2 unread notifications')).toBeVisible()
    await waitFor(() => expect(api.setBadge).toHaveBeenLastCalledWith(2))
  })

  it('opens a new comment in the timeline from Notifications, an alert or the tray, and the summary for the rest', async () => {
    const comment: NotifiedThread = { eventId: 'E2', url: fakePull.url, repo: 'acme/widgets', number: 42, title: 'Add the widget picker',
      event: 'comment', actor: 'bob', updatedAt: '2026-01-03T00:00:00Z' }
    answerWith({ notifications: [comment, { ...comment, eventId: 'E0', url: fakeIssue.url, number: 7, event: 'assign' }] })
    await renderApp()
    const tab = () => within(panel()!).getByRole('tab', { selected: true })
    await openItem('Add the widget picker')
    expect(tab()).toHaveTextContent('Summary')

    fireEvent.click(within(sidebar()!).getByRole('button', { name: /^Notifications/ }))
    await openItem('Add the widget picker')
    expect(tab()).toHaveTextContent('Timeline')
    fireEvent.click(within(panel()!).getByRole('tab', { name: 'Summary' }))
    await openItem('Add the widget picker')
    expect(tab()).toHaveTextContent('Timeline')
    await openItem('Widgets flicker')
    expect(tab()).toHaveTextContent('Summary')

    await openFromNotification(fakePull.url, comment)
    expect(tab()).toHaveTextContent('Timeline')
  })

  it('saves a switch in Settings and puts it back when saving fails', async () => {
    const saved = {
      enabled: true, mention: true, assign: true, reviewRequested: true, comment: true, issueComment: false,
      changesRequested: false, approved: false, merged: true, statusChanges: false, requestRemovals: false, pullMention: false,
      keepRunning: true,
    }
    api.notificationSettings.mockResolvedValue(saved)
    api.saveNotificationSettings.mockResolvedValueOnce(undefined).mockRejectedValueOnce('Could not save the notification settings. Try again.')
    await renderApp()
    mod('k')
    fireEvent.change(palette()!, { target: { value: 'settings notifications' } })
    fireEvent.keyDown(palette()!, { key: 'Enter' })
    const mentions = await screen.findByRole('switch', { name: 'Mentions' })
    await waitFor(() => expect(mentions).toBeChecked())
    fireEvent.click(mentions)
    expect(api.saveNotificationSettings).toHaveBeenLastCalledWith({ ...saved, mention: false })
    expect(mentions).not.toBeChecked()

    const all = screen.getByRole('switch', { name: 'Notify me' })
    await waitFor(() => expect(all).toBeEnabled())
    fireEvent.click(all)
    expect(mentions).toBeDisabled()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the notification settings')
    expect(all).toBeChecked()
    expect(mentions).toBeEnabled()
  })
})

describe('Settings', () => {
  it('fills the width of the window on every page', async () => {
    await renderApp()
    openSettingsPage('Shortcuts')
    expect(screen.getByRole('navigation', { name: 'Settings sections' }).parentElement).toHaveClass('flex-1')
  })

  it('has no page for T3 Code, which nothing reads any more', async () => {
    await renderApp()
    mod('k')
    expect(paletteTitles()).toContain('Settings: AI actions')
    expect(paletteTitles().filter(title => title?.includes('T3'))).toEqual([])
    fireEvent.keyDown(palette()!, { key: 'Escape' })
    openSettingsPage('AI actions')
    expect(within(screen.getByRole('navigation', { name: 'Settings sections' })).queryByText('T3 Code')).toBeNull()
  })

  it('goes back to the board it was opened from', async () => {
    await renderApp()
    mod('2')
    expect(await screen.findByText('Choose a GitHub project')).toBeVisible()
    openSettingsPage('Shortcuts')
    expect(screen.queryByText('Choose a GitHub project')).toBeNull()
    fireEvent.click(screen.getByText('Back'))
    expect(screen.getByText('Choose a GitHub project')).toBeVisible()
  })

  it('lists the key of every inbox view, as g and that key work', async () => {
    await renderApp()
    openSettingsPage('Shortcuts')
    const views = within(screen.getByRole('heading', { name: 'Go to a view' }).closest('section')!).getAllByRole('listitem')
      .map(view => ({ name: view.firstChild!.textContent!, keys: [...view.querySelectorAll('kbd')].map(key => key.textContent!) }))
    expect(views).toHaveLength(Object.keys(inboxViews).length)
    fireEvent.click(screen.getByText('Back'))
    for (const { name, keys } of views) {
      expect(keys).toHaveLength(2)
      for (const key of keys) press(key)
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(new RegExp(`^${name}`)))
    }
  })

  describe('notification switches', () => {
    const stored = {
      enabled: true, mention: true, assign: true, reviewRequested: true, comment: true, issueComment: false,
      changesRequested: false, approved: false, merged: true, statusChanges: false, requestRemovals: false, pullMention: false,
      keepRunning: true,
    }
    /** Turns off Mentions, then Assignments while the first save is still running. */
    async function flipTwo() {
      let answer = { resolve: () => {}, reject: (_reason: string) => {} }
      api.notificationSettings.mockResolvedValue(stored)
      api.saveNotificationSettings.mockImplementationOnce(() => new Promise<void>((resolve, reject) => { answer = { resolve, reject } })).mockResolvedValue(undefined)
      await renderApp()
      openSettingsPage('Notifications')
      const mentions = await screen.findByRole('switch', { name: 'Mentions' })
      const assignments = screen.getByRole('switch', { name: 'Assignments' })
      await waitFor(() => expect(mentions).toBeChecked())
      fireEvent.click(mentions)
      expect(assignments).toBeEnabled()
      fireEvent.click(assignments)
      expect(mentions).not.toBeChecked()
      expect(assignments).not.toBeChecked()
      expect(api.saveNotificationSettings).toHaveBeenCalledOnce()
      return { answer, mentions, assignments }
    }

    it('saves each change after the one before it', async () => {
      const { answer, mentions, assignments } = await flipTwo()
      await act(async () => answer.resolve())
      expect(api.saveNotificationSettings).toHaveBeenCalledTimes(2)
      expect(api.saveNotificationSettings).toHaveBeenLastCalledWith({ ...stored, mention: false, assign: false })
      expect(mentions).not.toBeChecked()
      expect(assignments).not.toBeChecked()
    })

    it('puts back only the change that could not be saved', async () => {
      const { answer, mentions, assignments } = await flipTwo()
      await act(async () => answer.reject('Could not save the notification settings.'))
      expect(api.saveNotificationSettings).toHaveBeenLastCalledWith({ ...stored, assign: false })
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save the notification settings.')
      expect(mentions).toBeChecked()
      expect(assignments).not.toBeChecked()
      fireEvent.click(mentions)
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('puts a switch back together with its error while another change still waits', async () => {
      const { answer, mentions, assignments } = await flipTwo()
      let finish = () => {}
      api.saveNotificationSettings.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
      await act(async () => answer.reject('Could not save the notification settings.'))
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save the notification settings.')
      expect(mentions).toBeChecked()
      expect(assignments).not.toBeChecked()
      // Turned off again it takes its turn, and the old error is over.
      fireEvent.click(mentions)
      expect(mentions).not.toBeChecked()
      expect(screen.queryByRole('alert')).toBeNull()
      await act(async () => finish())
      expect(api.saveNotificationSettings).toHaveBeenLastCalledWith({ ...stored, mention: false, assign: false })
      for (const off of [mentions, assignments]) expect(off).not.toBeChecked()
    })

    it('shows the changes that were still being saved when the page was left', async () => {
      const { answer } = await flipTwo()
      api.notificationSettings.mockImplementation(async () => api.saveNotificationSettings.mock.lastCall![0])
      const pages = within(screen.getByRole('navigation', { name: 'Settings sections' }))
      fireEvent.click(pages.getByRole('button', { name: 'Shortcuts' }))
      fireEvent.click(pages.getByRole('button', { name: 'Notifications' }))
      await act(async () => answer.resolve())
      for (const name of ['Mentions', 'Assignments']) expect(screen.getByRole('switch', { name })).not.toBeChecked()
      expect(screen.getByRole('switch', { name: 'Review requests' })).toBeChecked()
    })
  })
})
