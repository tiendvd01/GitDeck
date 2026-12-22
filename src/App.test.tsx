import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiAction, Dashboard, ItemDetails, ItemTriage, NotifiedEvent, Repository, WorkItem } from '@/api'
import { fakeBoard, fakeIssue, fakePull } from '@/test/fixtures'
import { App } from './App'

// Every call is a fake: no test reaches GitHub or a real issue or pull request.
const api = vi.hoisted(() => ({
  dashboard: vi.fn(),
  removeRepository: vi.fn(),
  sync: vi.fn(),
  githubCli: vi.fn(),
  githubCliAccounts: vi.fn(),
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
  aiActions: vi.fn(),
  saveAiAction: vi.fn(),
  removeAiAction: vi.fn(),
  openT3Item: vi.fn(),
  itemDetails: vi.fn(),
  pullFiles: vi.fn(async () => []),
  repoLabels: vi.fn(),
  repoPeople: vi.fn(),
  setOpen: vi.fn(),
  openLink: vi.fn(),
  onMenu: vi.fn(),
  setBadge: vi.fn(async () => {}),
  notificationSettings: vi.fn(),
  saveNotificationSettings: vi.fn(),
  onNotified: vi.fn((_handler: () => void) => () => {}),
  onOpenItem: vi.fn((_handler: (url: string) => void) => () => {}),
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
  api.t3LinkPrefix.mockResolvedValue(null)
  api.aiActions.mockResolvedValue(defaultActions)
  api.gitStatusStamps.mockResolvedValue([])
  api.repoLabels.mockResolvedValue([])
  api.repoPeople.mockResolvedValue([])
  api.projects.mockResolvedValue([])
  api.projectBoard.mockResolvedValue(fakeBoard)
  api.itemDetails.mockImplementation(async (url: string) => url === fakePull.url ? fakePull
    : url === fakeIssue.url ? fakeIssue : { ...fakeIssue, number: 8, summary: { ...fakeIssue.summary, title: 'Picker loses focus' }, url })
  api.markSeen.mockImplementation(async (itemId: number, value: boolean) => value ? seen(itemId) : { ...seen(itemId), seenAt: null })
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
    const projects = within(screen.getByRole('navigation', { name: 'Projects' }))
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
    fireEvent.click(screen.getByRole('button', { name: /Back to Inbox/ }))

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
    fireEvent.click(screen.getByRole('button', { name: /Back to Inbox/ }))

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
    expect(await screen.findByText('Add your first project')).toBeInTheDocument()
    expect(api.removeRepository).toHaveBeenCalledTimes(2)
  })
})

describe('Row and batch actions', () => {
  const batch = () => screen.queryByRole('toolbar', { name: 'Selected items' })

  it('acts on one row from its hover actions', async () => {
    await renderApp()
    const actions = within(await screen.findByRole('group', { name: 'Actions for Widgets flicker' }))
    fireEvent.click(actions.getByRole('button', { name: 'Mark as read' }))
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith(1, true))
    expect(api.markSeen).toHaveBeenCalledTimes(1)
    expect(panel()).toBeNull()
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
    expect(open).toHaveClass('absolute', 'right-0')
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
    expect(api.projectBoard).toHaveBeenLastCalledWith('acme', 1, '')
  })

  it.each([{ wide: true }, { wide: false }])('dismisses the detail overlay on a backdrop click with wide=$wide', async options => {
    await renderApp(options)
    const open = await openItem('Widgets flicker')
    fireEvent.click(within(open).getByRole('heading', { name: 'Widgets flicker' }))
    expect(panel()).toBe(open)
    const backdrop = document.querySelector('.bg-scrim\\/15')!
    expect(backdrop).toBeInTheDocument()
    fireEvent.click(backdrop)
    await waitFor(() => expect(panel()).toBeNull())
    expect(row('Widgets flicker')).toHaveAttribute('aria-current', 'true')
  })

  it('dismisses the detail overlay when clicking the workspace search box', async () => {
    await renderApp()
    await openItem('Widgets flicker')
    fireEvent.click(screen.getByRole('searchbox'))
    await waitFor(() => expect(panel()).toBeNull())
  })

  it.each([[380, 'text-[15px]'], [600, 'text-[17px]']])('uses the compact title at %ipx', async (width, size) => {
    localStorage.setItem('gitdeck.detail-width', String(width))
    await renderApp()
    const open = await openItem('Widgets flicker')
    expect(await within(open).findByRole('heading', { name: 'Widgets flicker' })).toHaveClass(size)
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
    expect(within(selected).getByText('acme/widgets #7')).toHaveClass('group-aria-[current=true]:text-foreground')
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

  it('stays the text field\'s own undo while typing', async () => {
    await archiveFirst()
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'z', ctrlKey: true })
    await act(async () => {})
    expect(api.archive).toHaveBeenCalledTimes(1)
    expect(listed('Widgets flicker')).toBeNull()
  })
})

describe('Command palette', () => {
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
    expect(screen.getByRole('button', { name: 'Save as view…' })).toBeDisabled()

    filter('picker')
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
    expect(preview.queryByRole('button', { name: 'Merge' })).toBeNull()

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
    const metadata = within(pull.getByText('acme/widgets #42').parentElement!)
    expect(metadata.getByRole('time')).toHaveAttribute('datetime', asked.updatedAt)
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
    expect(await within(activity).findByLabelText('2 unread')).toBeVisible()
    fireEvent.click(activity)
    const issueActions = within(screen.getByRole('group', { name: 'Actions for Widgets flicker' }))
    fireEvent.click(issueActions.getByRole('button', { name: 'Mark as read' }))
    expect(await within(inbox).findByLabelText('1 unread')).toBeVisible()
    expect(within(activity).getByLabelText('1 unread')).toBeVisible()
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
    expect(await all().findByLabelText('2 unread')).toBeVisible()
    fireEvent.click(nav.getByRole('button', { name: /^widgets/ }))
    expect(await all().findByLabelText('1 unread')).toBeVisible()
    expect(pulls().queryByLabelText(/unread/)).toBeNull()
    fireEvent.click(nav.getByRole('button', { name: /^gadgets/ }))
    expect(await all().findByLabelText('2 unread')).toBeVisible()
    fireEvent.click(nav.getByRole('button', { name: /^widgets/ }))
    expect(await all().findByLabelText('1 unread')).toBeVisible()
    expect(pulls().getByLabelText('1 unread')).toBeVisible()

    await openItem(gadgetPull.title)
    await waitFor(() => expect(all().queryByLabelText(/unread/)).toBeNull())
    fireEvent.click(nav.getByRole('button', { name: 'Clear repository filter' }))
    expect(await all().findByLabelText('1 unread')).toBeVisible()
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

    // A click on an OS notification or a tray menu item sends the item's URL.
    const openUrl = api.onOpenItem.mock.calls[0][0]
    act(() => openUrl(fakePull.url))
    await waitFor(() => expect(row('Add the widget picker')).toHaveAttribute('aria-current', 'true'))
    expect(await within(panel()!).findByRole('heading', { name: 'Add the widget picker' })).toBeInTheDocument()

    // A poll that raised events asks for a reload.
    api.dashboard.mockResolvedValue(fakeDashboard)
    act(() => api.onNotified.mock.calls[0][0]())
    await waitFor(() => expect(api.setBadge).toHaveBeenLastCalledWith(0))
  })

  it('lists distinct actions and actors for merged and closed items in Notifications', async () => {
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
    for (const text of ['PR merged', 'Review requested', 'Changes requested', 'New comment', '@bob', '@dee', '@sam', '@lee']) {
      expect(pull.getByText(text)).toBeVisible()
    }
    expect(within(row(closed.title)!).getByText('Issue closed')).toBeVisible()
    expect(within(row(closed.title)!).getByText('@alice')).toBeVisible()
    expect(await within(notifications).findByLabelText('2 unread')).toBeVisible()
    await waitFor(() => expect(api.setBadge).toHaveBeenLastCalledWith(2))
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
