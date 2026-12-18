import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemDetails } from '@/api'
import { emptyDashboard, fakeIssue, fakeLabels, fakePeople, fakePull, subjectOf } from '@/test/fixtures'
import { checksSummary, Inspector } from './inspector'

// Every GitHub call is a fake: no test reaches the network or a real issue or pull request.
const api = vi.hoisted(() => ({
  itemDetails: vi.fn(),
  repoLabels: vi.fn(),
  repoPeople: vi.fn(),
  markReady: vi.fn(),
  requestReviewer: vi.fn(),
  setLabel: vi.fn(),
  setAssignee: vi.fn(),
  addComment: vi.fn(),
}))
vi.mock('@/api', () => ({ desktop: true, api }))

beforeEach(() => {
  vi.clearAllMocks()
  api.itemDetails.mockImplementation(async (url: string) => url === fakeIssue.url ? fakeIssue : fakePull)
  api.repoLabels.mockResolvedValue(fakeLabels)
  api.repoPeople.mockResolvedValue(fakePeople)
  for (const write of [api.markReady, api.requestReviewer, api.setLabel, api.setAssignee, api.addComment]) write.mockResolvedValue(undefined)
})

function show(details: ItemDetails = fakePull) {
  const props = { onOpenLink: vi.fn(), onNotice: vi.fn(), onClose: vi.fn(), onToggleExpand: vi.fn() }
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

describe('checksSummary', () => {
  it('counts skipped as passing and reports the worst state', () => {
    expect(checksSummary(fakePull.pull!.checks)).toMatchObject({ passing: 2, failing: 1, state: 'failure', text: '2 of 4 passing' })
    expect(checksSummary([{ name: 'a', state: 'pending', url: null }]).state).toBe('pending')
    expect(checksSummary([{ name: 'a', state: 'skipped', url: null }]).state).toBe('success')
  })
})
