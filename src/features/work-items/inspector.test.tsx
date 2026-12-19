import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemDetails, PullDetails } from '@/api'
import type { Command } from '@/features/workspace/command-palette'
import { emptyDashboard, fakeIssue, fakeLabels, fakePeople, fakePull, subjectOf } from '@/test/fixtures'
import { checksSummary, Inspector } from './inspector'

// Every GitHub call is a fake: no test reaches the network or a real issue or pull request.
const api = vi.hoisted(() => ({
  itemDetails: vi.fn(),
  pullFiles: vi.fn(async () => []),
  repoLabels: vi.fn(),
  repoPeople: vi.fn(),
  markReady: vi.fn(),
  requestReviewer: vi.fn(),
  setLabel: vi.fn(),
  setAssignee: vi.fn(),
  addComment: vi.fn(),
  mergePull: vi.fn(),
  reviewPull: vi.fn(),
  setOpen: vi.fn(),
}))
vi.mock('@/api', () => ({ desktop: true, api }))

beforeEach(() => {
  vi.clearAllMocks()
  api.itemDetails.mockImplementation(async (url: string) => url === fakeIssue.url ? fakeIssue : fakePull)
  api.repoLabels.mockResolvedValue(fakeLabels)
  api.repoPeople.mockResolvedValue(fakePeople)
  for (const write of [api.markReady, api.requestReviewer, api.setLabel, api.setAssignee, api.addComment, api.mergePull, api.reviewPull, api.setOpen]) write.mockResolvedValue(undefined)
})

function show(details: ItemDetails = fakePull) {
  const props = { onOpenLink: vi.fn(), onNotice: vi.fn(), onClose: vi.fn(), onToggleExpand: vi.fn(), onChanged: vi.fn(), onCommands: vi.fn() }
  render(<Inspector subject={subjectOf(details)} data={emptyDashboard} pending={false} snoozeOpen={false} onSnoozeOpenChange={() => {}}
    onTriage={() => {}} onLaunch={() => {}} {...props} />)
  return { user: userEvent.setup(), ...props }
}

const loaded = () => screen.findByRole('button', { name: '2 comments' })

describe('pull request preview', () => {
  it('lays out the header, branches, files and checks, and links to GitHub', async () => {
    const { user, onOpenLink } = show()
    await loaded()
    expect(screen.getByRole('heading', { name: 'Add the widget picker' })).toBeInTheDocument()
    expect(screen.getByLabelText('Merging feature/picker into main')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /3 files/ })).toHaveTextContent('+120-8')
    expect(screen.getByRole('button', { name: /2 of 4 passing/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'cy: approved' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'bob: review requested' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /acme\/widgets/ }))
    expect(onOpenLink).toHaveBeenCalledWith(fakePull.url)
  })

  it('switches tabs from the tab bar, the comments count and the files count', async () => {
    const { user } = show()
    await loaded()
    await user.click(screen.getByRole('tab', { name: 'Timeline' }))
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true')
    expect(within(screen.getByRole('list', { name: 'Timeline' })).getByText('Nice work')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /3 files/ }))
    expect(within(screen.getByRole('list', { name: 'Changed files' })).getAllByRole('listitem')).toHaveLength(3)

    await user.click(screen.getByRole('tab', { name: 'Summary' }))
    await user.click(screen.getByRole('button', { name: '2 comments' }))
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true')
  })

  it('collapses the description', async () => {
    const { user } = show()
    await loaded()
    expect(screen.getByText('A picker for widgets.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Description/ }))
    expect(screen.queryByText('A picker for widgets.')).not.toBeInTheDocument()
  })

  it('lists checks with links', async () => {
    const { user, onOpenLink } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: /2 of 4 passing/ }))
    await user.click(screen.getByRole('button', { name: /^lint/ }))
    expect(onOpenLink).toHaveBeenCalledWith('https://github.com/acme/widgets/runs/2')
  })

  it('marks a draft ready for review, then reloads', async () => {
    const { user, onNotice } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: /Ready for review/ }))
    expect(api.markReady).toHaveBeenCalledWith('PR_fake42')
    await waitFor(() => expect(api.itemDetails).toHaveBeenCalledTimes(2))
    expect(onNotice).toHaveBeenCalledWith('Marked ready for review.')
  })

  it('adds and removes labels', async () => {
    const { user } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Edit labels' }))
    expect(api.repoLabels).toHaveBeenCalledWith('acme/widgets', '')
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'bug' }))
    expect(api.setLabel).toHaveBeenCalledWith('PR_fake42', 'LA_bug', true)
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'ui' }))
    expect(api.setLabel).toHaveBeenCalledWith('PR_fake42', 'LA_ui', false)
  })

  it('requests a review; requested reviewers stay checked', async () => {
    const { user } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Request a review' }))
    expect(await screen.findByRole('menuitemcheckbox', { name: 'bob' })).toBeDisabled()
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'dee' }))
    expect(api.requestReviewer).toHaveBeenCalledWith('PR_fake42', 'U_dee')
  })

  it('posts a comment with ⌘↩ and keeps the text when posting fails', async () => {
    const { user, onNotice } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    expect(screen.getByRole('button', { name: 'Comment' })).toBeDisabled()

    api.addComment.mockRejectedValueOnce(new Error('offline'))
    await user.type(screen.getByRole('textbox', { name: 'Comment' }), 'Looks good')
    await user.keyboard('{Meta>}{Enter}{/Meta}')
    expect(api.addComment).toHaveBeenCalledWith('PR_fake42', 'Looks good')
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('offline', true))
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('Looks good')

    await user.click(screen.getByRole('button', { name: 'Comment' }))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Comment' })).not.toBeInTheDocument())
    expect(onNotice).toHaveBeenCalledWith('Comment posted.')
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows a load error with a retry', async () => {
    api.itemDetails.mockRejectedValueOnce(new Error('Could not resolve to a Repository'))
    const { user } = show()
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    await loaded()
    expect(api.itemDetails).toHaveBeenCalledTimes(2)
  })
})

describe('issue preview', () => {
  it('drops the pull request parts and edits assignees', async () => {
    const { user } = show(fakeIssue)
    await loaded()
    expect(screen.queryByRole('tab', { name: 'Code' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Check out/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ready for review/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Assign people' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'ann' }))
    expect(api.setAssignee).toHaveBeenCalledWith('I_fake7', 'U_ann', false)
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'dee' }))
    expect(api.setAssignee).toHaveBeenCalledWith('I_fake7', 'U_dee', true)
  })
})

/** The fake pull request in another state: someone else's and ready to merge, unless told otherwise. */
const pullIn = (state: ItemDetails['state'], pull: Partial<PullDetails> = {}): ItemDetails =>
  ({ ...fakePull, state, pull: { ...fakePull.pull!, isDraft: state === 'draft', ...pull } })
/** Shows `details` as what GitHub answers for its URL. */
function showLoaded(details: ItemDetails) {
  api.itemDetails.mockResolvedValue(details)
  return show(details)
}
const dialog = (name: string) => screen.queryByRole('dialog', { name })
const moreActions = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'More actions' }))
  return within(screen.getByRole('dialog', { name: 'More actions' }))
}

describe('merge', () => {
  it('asks first, sends nothing when cancelled, and merges with the chosen method once confirmed', async () => {
    const { user, onNotice, onChanged } = showLoaded(pullIn('open'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    const confirm = within(dialog('Merge pull request')!)
    expect(confirm.getByText(/#42 Add the widget picker/)).toBeInTheDocument()
    expect(confirm.getByText('main')).toBeInTheDocument()
    // Only the methods the repository allows.
    expect(within(confirm.getByRole('combobox', { name: 'Merge method' })).getAllByRole('option').map(option => option.textContent))
      .toEqual(['Create a merge commit', 'Squash and merge'])
    await user.click(confirm.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(dialog('Merge pull request')).toBeNull())
    expect(api.mergePull).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Merge' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Merge method' }), 'Squash and merge')
    await user.click(within(dialog('Merge pull request')!).getByRole('button', { name: 'Merge' }))
    expect(api.mergePull).toHaveBeenCalledWith('PR_fake42', 'SQUASH')
    await waitFor(() => expect(dialog('Merge pull request')).toBeNull())
    expect(onNotice).toHaveBeenCalledWith('Pull request merged.')
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(api.itemDetails).toHaveBeenCalledTimes(2)
  })

  it('keeps the dialog open with the error when GitHub refuses', async () => {
    api.mergePull.mockRejectedValueOnce(new Error('GitHub: Required status check "test" is failing'))
    const { user, onNotice, onChanged } = showLoaded(pullIn('open'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    await user.click(within(dialog('Merge pull request')!).getByRole('button', { name: 'Merge' }))
    expect(await within(dialog('Merge pull request')!).findByRole('alert')).toHaveTextContent('Required status check "test" is failing')
    expect(onNotice).not.toHaveBeenCalled()
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('is disabled with a reason on conflicts and without write access', async () => {
    const first = showLoaded(pullIn('open', { mergeable: 'CONFLICTING' }))
    await loaded()
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Merge' })).toHaveAccessibleDescription(/conflicts with main\. Resolve the conflicts on feature\/picker/)
    expect(first.onCommands).not.toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'merge-pull' })]))
    cleanup()

    showLoaded(pullIn('open', { canMerge: false }))
    await loaded()
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled()
    expect(screen.getByText(/cannot merge in acme\/widgets\. Ask a maintainer for write access/)).toBeInTheDocument()
  })

  it('is not offered on a draft, a closed or a merged pull request', async () => {
    for (const state of ['draft', 'closed', 'merged'] as const) {
      showLoaded(pullIn(state))
      await loaded()
      expect(screen.queryByRole('button', { name: 'Merge' })).not.toBeInTheDocument()
      cleanup()
    }
  })
})

describe('review', () => {
  it('is absent on your own pull request', async () => {
    const { onCommands } = showLoaded(pullIn('open', { viewerDidAuthor: true }))
    await loaded()
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument()
    expect(onCommands).not.toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'approve-pull' })]))
  })

  it('approves someone else\'s pull request', async () => {
    const { user, onNotice } = showLoaded(pullIn('open'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(api.reviewPull).toHaveBeenCalledWith('PR_fake42', 'APPROVE')
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('Pull request approved.'))
  })

  it('requests changes only with a body', async () => {
    const { user, onNotice } = showLoaded(pullIn('open'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(screen.getByRole('button', { name: 'Request changes…' }))
    const form = within(dialog('Request changes')!)
    const body = form.getByRole('textbox', { name: /What needs to change/ })
    await waitFor(() => expect(body).toHaveFocus())
    await user.type(body, '  ')
    await user.click(form.getByRole('button', { name: 'Request changes' }))
    expect(form.getByRole('alert')).toHaveTextContent('Write what needs to change')
    expect(api.reviewPull).not.toHaveBeenCalled()

    await user.type(body, 'Fix the tests')
    await user.click(form.getByRole('button', { name: 'Request changes' }))
    expect(api.reviewPull).toHaveBeenCalledWith('PR_fake42', 'REQUEST_CHANGES', 'Fix the tests')
    await waitFor(() => expect(dialog('Request changes')).toBeNull())
    expect(onNotice).toHaveBeenCalledWith('Changes requested.')
  })
})

describe('close and reopen', () => {
  it('closes an open issue, and does not offer to reopen it', async () => {
    const { user, onNotice, onChanged } = show(fakeIssue)
    await loaded()
    const menu = await moreActions(user)
    expect(menu.queryByRole('button', { name: 'Reopen issue' })).not.toBeInTheDocument()
    await user.click(menu.getByRole('button', { name: 'Close issue' }))
    expect(api.setOpen).toHaveBeenCalledWith('I_fake7', 'issue', false)
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('Issue closed.'))
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('reopens a closed pull request, and does not offer to close it', async () => {
    const { user, onNotice } = showLoaded(pullIn('closed'))
    await loaded()
    const menu = await moreActions(user)
    expect(menu.queryByRole('button', { name: 'Close pull request' })).not.toBeInTheDocument()
    await user.click(menu.getByRole('button', { name: 'Reopen pull request' }))
    expect(api.setOpen).toHaveBeenCalledWith('PR_fake42', 'pull_request', true)
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('Pull request reopened.'))
  })

  it('offers to close a draft, and neither on a merged pull request', async () => {
    const draft = show()
    await loaded()
    expect((await moreActions(draft.user)).getByRole('button', { name: 'Close pull request' })).toBeInTheDocument()
    cleanup()

    const merged = showLoaded(pullIn('merged'))
    await loaded()
    const menu = await moreActions(merged.user)
    expect(menu.queryByRole('button', { name: /^(Close|Reopen) / })).not.toBeInTheDocument()
    expect(menu.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
  })

  it('shows GitHub\'s refusal and does not sync', async () => {
    api.setOpen.mockRejectedValueOnce(new Error('GitHub: ann does not have the correct permissions to execute `CloseIssue`'))
    const { user, onNotice, onChanged } = show(fakeIssue)
    await loaded()
    await user.click((await moreActions(user)).getByRole('button', { name: 'Close issue' }))
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith(expect.stringContaining('correct permissions'), true))
    expect(onChanged).not.toHaveBeenCalled()
    expect(api.itemDetails).toHaveBeenCalledTimes(1)
  })
})

describe('commands for the command palette', () => {
  /** The list the preview reported last; its cleanup reports a function instead. */
  const reported = (onCommands: ReturnType<typeof vi.fn>) => onCommands.mock.calls.map(([value]) => value).filter(Array.isArray).at(-1) as Command[]
  const titles = (onCommands: ReturnType<typeof vi.fn>) => reported(onCommands).map(command => command.title)

  it('lists what applies to the item right now', async () => {
    const open = showLoaded(pullIn('open'))
    expect(titles(open.onCommands)).toEqual([])
    await loaded()
    expect(titles(open.onCommands)).toEqual(['Merge pull request…', 'Approve pull request', 'Request changes…', 'Close pull request'])
    cleanup()

    const closed = showLoaded({ ...fakeIssue, state: 'closed' })
    await loaded()
    expect(titles(closed.onCommands)).toEqual(['Reopen issue'])
    cleanup()

    const merged = showLoaded(pullIn('merged'))
    await loaded()
    expect(titles(merged.onCommands)).toEqual([])
  })

  it('merges through the same confirmation, and clears its list when it leaves', async () => {
    const { onCommands } = showLoaded(pullIn('open'))
    await loaded()
    const list = reported(onCommands)
    act(() => list.find(command => command.id === 'merge-pull')!.run())
    expect(await screen.findByRole('dialog', { name: 'Merge pull request' })).toBeInTheDocument()
    expect(api.mergePull).not.toHaveBeenCalled()

    cleanup()
    const clear = onCommands.mock.calls.at(-1)![0] as (current: Command[]) => Command[]
    expect(clear(list)).toEqual([])
    const other: Command[] = []
    expect(clear(other)).toBe(other)
  })
})

/** jsdom has no layout: give the content and the header's folding rows their heights, then scroll. */
function scrollTo(top: number, { content = 2000, view = 500, rows = 120 } = {}) {
  const panel = screen.getByRole('tabpanel')
  Object.defineProperty(panel, 'scrollHeight', { configurable: true, value: content })
  Object.defineProperty(panel, 'clientHeight', { configurable: true, value: view })
  Object.defineProperty(screen.getByRole('heading', { name: fakePull.title }).parentElement!, 'offsetHeight', { configurable: true, value: rows })
  panel.scrollTop = top
  fireEvent.scroll(panel)
}
const collapsed = () => document.querySelector('[data-collapsed]') !== null

describe('header while scrolling', () => {
  it('collapses to one row once the content scrolls, and comes back at the top', async () => {
    show()
    await loaded()
    scrollTo(20)
    expect(collapsed()).toBe(false)
    scrollTo(200)
    expect(collapsed()).toBe(true)
    scrollTo(12)
    expect(collapsed()).toBe(true)
    scrollTo(0)
    expect(collapsed()).toBe(false)
  })

  it('stays full when the content would stop scrolling once the header folds', async () => {
    show()
    await loaded()
    scrollTo(60, { content: 600, view: 500, rows: 120 })
    expect(collapsed()).toBe(false)
  })

  it('stays full while the snooze menu is open', async () => {
    render(<Inspector subject={subjectOf(fakePull)} data={emptyDashboard} pending={false} snoozeOpen onSnoozeOpenChange={() => {}}
      onTriage={() => {}} onLaunch={() => {}} onOpenLink={() => {}} onNotice={() => {}} />)
    await loaded()
    scrollTo(200)
    expect(collapsed()).toBe(false)
  })
})

describe('checksSummary', () => {
  it('counts skipped as passing and reports the worst state', () => {
    expect(checksSummary(fakePull.pull!.checks)).toMatchObject({ passing: 2, failing: 1, state: 'failure', text: '2 of 4 passing' })
    expect(checksSummary([{ name: 'a', state: 'pending', url: null }]).state).toBe('pending')
    expect(checksSummary([{ name: 'a', state: 'skipped', url: null }]).state).toBe('success')
  })
})
