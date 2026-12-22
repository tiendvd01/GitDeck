import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemDetails, PlanningStatus, PullDetails } from '@/api'
import type { Command } from '@/features/workspace/command-palette'
import { fakeIssue, fakeLabels, fakePeople, fakePull, subjectOf } from '@/test/fixtures'
import { checksSummary, Inspector } from './inspector'

// Every GitHub call is a fake: no test reaches the network or a real issue or pull request.
const api = vi.hoisted(() => ({
  itemDetails: vi.fn(),
  attachmentImage: vi.fn(),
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
  setIssueStatus: vi.fn(),
}))
vi.mock('@/api', () => ({ desktop: true, api }))
// Shiki leaves the rest of a line uncolored after 500 ms, which a busy machine can take. This clock stands still.
vi.useFakeTimers({ toFake: ['Date'] })

beforeEach(() => {
  vi.clearAllMocks()
  api.itemDetails.mockImplementation(async (url: string) => url === fakeIssue.url ? fakeIssue : fakePull)
  api.repoLabels.mockResolvedValue(fakeLabels)
  api.repoPeople.mockResolvedValue(fakePeople)
  for (const write of [api.markReady, api.requestReviewer, api.setLabel, api.setAssignee, api.addComment, api.mergePull, api.reviewPull, api.setOpen]) write.mockResolvedValue(undefined)
})

function show(details: ItemDetails = fakePull) {
  const props = { onOpenLink: vi.fn(), onNotice: vi.fn(), onClose: vi.fn(), onToggleExpand: vi.fn(), onChanged: vi.fn(), onCommands: vi.fn() }
  render(<Inspector subject={subjectOf(details)} pending={false} snoozeOpen={false} onSnoozeOpenChange={() => {}}
    onTriage={() => {}} onLaunch={() => {}} {...props} />)
  return { user: userEvent.setup(), ...props }
}

const loaded = () => screen.findByRole('button', { name: '2 comments' })

it.each([fakeIssue, fakePull])('renders attachments, mentions and fenced code in a $kind Timeline comment', async details => {
  const image = 'https://github.com/user-attachments/assets/f0000000-0000-0000-0000-000000000001'
  const resolvedImage = 'https://private-user-images.githubusercontent.com/1/screenshot.png?jwt=fixture'
  api.attachmentImage.mockResolvedValueOnce(resolvedImage)
  const code = 'const answer = 42\n  console.log(answer)\n'
  const body = [
    'See @sora-tien and #12. `@literal` stays in code.',
    '',
    `![Screenshot](${image})`,
    '',
    '<img alt="Raw image" src="https://user-images.githubusercontent.com/1/screenshot.png" width="420" />',
    '',
    '![External image](https://example.com/external.png)',
    '',
    '```TS', code.trimEnd(), '```',
    '',
    '```unknown-language', 'still readable', '```',
  ].join('\n')
  const { user, onOpenLink } = showLoaded({ ...details, timeline: [
    { id: 'C1', kind: 'comment', actor: 'bob', at: details.updatedAt, body, detail: null, url: null },
  ] })
  await loaded()
  await user.click(screen.getByRole('tab', { name: 'Timeline' }))
  const timeline = within(screen.getByRole('list', { name: 'Timeline' }))
  const attachment = timeline.getByRole('img', { name: 'Screenshot' })
  expect(attachment).toHaveAttribute('src', image)
  expect(attachment).toHaveAttribute('referrerpolicy', 'no-referrer')
  expect(timeline.getByRole('img', { name: 'Raw image' })).toHaveAttribute('width', '420')
  expect(timeline.queryByRole('img', { name: 'External image' })).toBeNull()
  fireEvent.error(attachment)
  const resolved = await timeline.findByRole('img', { name: 'Screenshot' })
  expect(resolved).toHaveAttribute('src', resolvedImage)
  expect(api.attachmentImage).toHaveBeenCalledExactlyOnceWith(image)
  fireEvent.error(resolved)
  expect(timeline.getByText('Screenshot (view on GitHub)')).toBeVisible()

  await user.click(timeline.getByRole('link', { name: '@sora-tien' }))
  expect(onOpenLink).toHaveBeenLastCalledWith('https://github.com/sora-tien')
  expect(timeline.getByRole('link', { name: '#12' })).toHaveAttribute('href', 'https://github.com/acme/widgets/issues/12')
  expect(timeline.getByText('@literal', { selector: 'code' })).toBeVisible()
  expect(timeline.queryByRole('link', { name: '@literal' })).toBeNull()

  const keyword = await timeline.findByText('const', { selector: 'pre code span' })
  expect(keyword.style.color).toBe('var(--token-keyword)')
  expect(keyword.closest('code')?.textContent).toBe(code)
  expect(timeline.getByText('still readable', { selector: 'pre code' })).toBeVisible()
})

describe('pull request preview', () => {
  it('lays out the header, branches, files and checks, and links to GitHub', async () => {
    const { user, onOpenLink } = show()
    await loaded()
    expect(screen.getByRole('heading', { name: 'Add the widget picker' })).toBeInTheDocument()
    expect(screen.getByLabelText('Merging feature/picker into main')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check out' })).not.toBeInTheDocument()
    expect(screen.queryByText(/gh pr checkout/)).not.toBeInTheDocument()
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

  it('shows Description, Checks and Comments in order and collapses each independently', async () => {
    const { user } = show()
    await loaded()
    const description = screen.getByRole('button', { name: 'Description' })
    const checks = screen.getByRole('button', { name: 'Checks' })
    const comments = screen.getByRole('button', { name: 'Comments (2)' })
    const sections = within(screen.getByRole('tabpanel')).getAllByRole('heading', { level: 2 })
    expect(sections.filter(heading => heading.querySelector('button')).map(heading => heading.textContent))
      .toEqual(['Description', 'Checks', 'Comments (2)'])

    for (const [toggle, content] of [[description, 'A picker for widgets.'], [checks, 'Skipped'], [comments, 'Nice work']] as const) {
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await user.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText(content)).not.toBeInTheDocument()
    }

    await user.click(screen.getByRole('tab', { name: 'Timeline' }))
    await user.click(screen.getByRole('tab', { name: 'Summary' }))
    await user.click(screen.getByRole('button', { name: 'Comments (2)' }))
    expect(screen.getByText('Nice work').tagName).toBe('STRONG')
    expect(screen.queryByText('Skipped')).not.toBeInTheDocument()
    expect(screen.queryByText('A picker for widgets.')).not.toBeInTheDocument()
    const [review, comment] = within(screen.getByRole('list', { name: 'Comments and reviews' })).getAllByRole('listitem')
    expect(review).toHaveTextContent(/cy.*approved/)
    expect(comment).toHaveTextContent(/bob.*Nice work/)
  })

  it('renders collapsible HTML release notes alongside Markdown in the PR description', async () => {
    const releaseUrl = 'https://github.com/astral-sh/uv/releases'
    const body = [
      'Bumps **uv** to 0.13.15. See #12.',
      '',
      [
        `<details> <summary>Release notes</summary> <p><a href="${releaseUrl}">uv releases</a></p>`,
        '<blockquote> <h2>0.13.15</h2> <ul><li>Update Python builds</li></ul> <pre lang="sh"><code>uv --version</code></pre>',
        '<table><thead><tr><th>Platform</th></tr></thead><tbody><tr><td>macOS</td></tr></tbody></table>',
        '<!-- raw HTML omitted --> </blockquote> </details>',
        '<details> <summary>Commits</summary> <ul><li>Bump version</li></ul> </details> <br />',
      ].join(' '),
    ].join('\n')
    const { user, onOpenLink } = showLoaded({ ...fakePull, summary: { ...fakePull.summary, body } })
    await loaded()

    const notes = screen.getByText('Release notes', { selector: 'summary' })
    const commits = screen.getByText('Commits', { selector: 'summary' })
    expect(notes.closest('details')).not.toHaveAttribute('open')
    expect(commits.closest('details')).not.toHaveAttribute('open')
    await user.click(notes)
    expect(notes.closest('details')).toHaveAttribute('open')
    expect(commits.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('heading', { name: '0.13.15' })).toBeVisible()
    expect(screen.getByText('Update Python builds', { selector: 'li' })).toBeVisible()
    expect(screen.getByText('uv --version', { selector: 'pre code' })).toBeVisible()
    expect(within(screen.getByRole('table')).getByRole('cell', { name: 'macOS' })).toBeVisible()
    expect(screen.getByText('uv', { selector: 'strong' })).toBeVisible()
    expect(screen.getByRole('link', { name: '#12' })).toHaveAttribute('href', 'https://github.com/acme/widgets/issues/12')
    await user.click(screen.getByRole('link', { name: 'uv releases' }))
    expect(onOpenLink).toHaveBeenCalledWith(releaseUrl)
  })

  it('filters active HTML and third-party images out of PR descriptions', async () => {
    const body = [
      '<details open> <summary>Release notes</summary>',
      '<p onclick="return false" style="display:none">Visible notes</p>',
      '<script type="text/plain">Hidden script content</script>',
      '<picture><source srcset="https://example.com/image.webp"><img src="https://example.com/image.png" alt="External image"></picture>',
      '</details>',
    ].join(' ')
    showLoaded({ ...fakePull, summary: { ...fakePull.summary, body } })
    await loaded()

    const details = screen.getByText('Release notes', { selector: 'summary' }).closest('details')!
    expect(details).toHaveAttribute('open')
    const notes = within(details).getByText('Visible notes')
    expect(notes).toBeVisible()
    expect(notes).not.toHaveAttribute('onclick')
    expect(notes).not.toHaveAttribute('style')
    expect(details.querySelector('script, picture, source, img')).toBeNull()
    expect(details).not.toHaveTextContent('Hidden script content')
  })

  it('lists checks with links', async () => {
    const { user, onOpenLink } = show()
    await loaded()
    const checks = within(screen.getByRole('list', { name: 'Checks' }))
    expect(checks.getAllByRole('listitem').map(item => item.textContent)).toEqual(['testPassed', 'lintFailed', 'deploySkipped', 'e2ePending'])
    await user.click(checks.getByRole('button', { name: /lint Failed/ }))
    expect(onOpenLink).toHaveBeenCalledWith('https://github.com/acme/widgets/runs/2')

    await user.click(screen.getByRole('button', { name: /2 of 4 passing/ }))
    await user.click(within(screen.getByRole('dialog', { name: 'Checks' })).getByRole('button', { name: /test Passed/ }))
    expect(onOpenLink).toHaveBeenCalledWith('https://github.com/acme/widgets/runs/1')
  })

  it('shows empty states when a pull request has no checks or discussion', async () => {
    showLoaded(pullIn('open', { checks: [], discussion: { events: [], hasOlder: false } }))
    await loaded()
    expect(screen.getByText('No checks reported.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Comments (0)' })).toBeVisible()
    expect(screen.getByText('No comments yet.')).toBeVisible()
  })

  it('links to GitHub when older comments remain', async () => {
    const { user, onOpenLink } = showLoaded(pullIn('open', { discussion: { ...fakePull.pull!.discussion, hasOlder: true } }))
    await loaded()
    expect(screen.getByRole('button', { name: 'Comments (2+)' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'View older comments on GitHub' }))
    expect(onOpenLink).toHaveBeenCalledWith(fakePull.url)
  })

  it('shows outdated inline review threads with replies and their original diffs', async () => {
    const commentUrl = `${fakePull.url}#discussion_r42`
    const { user, onOpenLink } = showLoaded(pullIn('open', {
      discussion: { events: [], hasOlder: false },
      reviewThreads: {
        hasOlder: true,
        threads: [{
          id: 'RT_42', path: 'Dockerfile', line: 40, startLine: null, isOutdated: true, isResolved: true,
          diffHunk: '@@ -39,1 +40,1 @@\n-FROM old AS uv\n+FROM new AS uv',
          commentCount: 3,
          comments: [
            { id: 'C_1', actor: 'cy', at: '2026-01-01T04:00:00Z', url: commentUrl, body: 'Sync `setup-uv` with the Dockerfile.' },
            { id: 'C_2', actor: 'ann', at: '2026-01-01T05:00:00Z', url: `${fakePull.url}#discussion_r43`, body: '**Updated** in CI.' },
          ],
        }],
      },
    }))
    const header = await screen.findByRole('button', { name: '5+ comments' })
    expect(screen.getByRole('button', { name: 'Comments (1+)' })).toBeVisible()
    const comments = within(screen.getByRole('list', { name: 'Comments and reviews' }))
    expect(comments.getByText('Outdated')).toBeVisible()
    expect(comments.getByText('Resolved')).toBeVisible()
    expect(comments.getByText('setup-uv', { selector: 'code' })).toBeVisible()
    expect(comments.getByText('Updated', { selector: 'strong' })).toBeVisible()
    expect(comments.queryByRole('table')).not.toBeInTheDocument()
    await user.click(comments.getByRole('button', { name: 'Dockerfile Line 40' }))
    const diff = within(comments.getByRole('table', { name: 'Changes in Dockerfile' }))
    expect(diff.getByRole('cell', { name: '40' }).closest('tr')).toHaveTextContent('+FROM new AS uv')
    await user.click(comments.getByRole('button', { name: 'View remaining replies on GitHub' }))
    expect(onOpenLink).toHaveBeenCalledWith(commentUrl)
    await user.click(screen.getByRole('button', { name: 'View older comments on GitHub' }))
    expect(onOpenLink).toHaveBeenCalledWith(fakePull.url)

    await user.click(header)
    const timeline = within(screen.getByRole('list', { name: 'Timeline' }))
    expect(timeline.getByText('Nice work')).toBeVisible()
    expect(timeline.getByText('setup-uv', { selector: 'code' })).toBeVisible()
  })

  it('shows Merge and syncs the repository even when the first reload still returns a draft', async () => {
    const { user, onNotice, onChanged } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: /Ready for review/ }))
    expect(api.markReady).toHaveBeenCalledWith('PR_fake42')
    await waitFor(() => expect(api.itemDetails).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: 'Merge' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /Ready for review/ })).toBeNull()
    expect(onNotice).toHaveBeenCalledWith('Marked ready for review.')
    expect(onChanged).toHaveBeenCalledOnce()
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

  it('excludes the Herdsman PR author from reviewer searches regardless of login casing', async () => {
    const herdsmanPull = {
      ...fakePull,
      repo: 'tiendvd01/Herdsman',
      url: 'https://github.com/tiendvd01/Herdsman/pull/6',
      number: 6,
      summary: { ...fakePull.summary, author: 'tiendvd01' },
    }
    api.itemDetails.mockResolvedValue(herdsmanPull)
    api.repoPeople.mockResolvedValue([{ id: 'U_tiendvd01', login: 'TienDVD01' }])
    const { user } = show(herdsmanPull)
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Request a review' }))
    expect(await screen.findByText('No eligible reviewers found')).toBeVisible()
    expect(screen.queryByRole('menuitemcheckbox', { name: 'TienDVD01' })).toBeNull()
    expect(api.requestReviewer).not.toHaveBeenCalled()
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
    expect(screen.queryByRole('button', { name: /Ready for review/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Checks' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Comments \(/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Assign people' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'ann' }))
    expect(api.setAssignee).toHaveBeenCalledWith('I_fake7', 'U_ann', false)
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'dee' }))
    expect(api.setAssignee).toHaveBeenCalledWith('I_fake7', 'U_dee', true)
  })
})

describe('Herdsman issue status', () => {
  const backlog: PlanningStatus = { id: 'IS_backlog', name: 'Backlog', category: { key: 'backlog', state: 'OPEN' } }
  const done: PlanningStatus = { id: 'IS_done', name: 'Done', category: { key: 'completed', state: 'CLOSED' } }
  const duplicate: PlanningStatus = { id: 'IS_duplicate', name: 'Duplicate', category: { key: 'duplicate', state: 'CLOSED' } }
  const issuePlanning = { status: backlog, options: [backlog, done, duplicate], canSetStatus: true }
  const issue = { ...fakeIssue, number: 2, repo: 'tiendvd01/Herdsman', url: 'https://github.com/tiendvd01/herdsman/issues/2', issuePlanning }

  it('shows the current status and applies a closing status even if the reload is stale', async () => {
    api.setIssueStatus.mockResolvedValueOnce({ state: 'closed', status: done, updatedAt: '2026-01-03T00:00:00Z' })
    const { user, onChanged } = showLoaded(issue)
    await user.click(await screen.findByRole('button', { name: 'Issue status: Backlog' }))
    expect(screen.getByRole('button', { name: 'Backlog' })).toHaveAttribute('aria-current', 'true')
    await user.click(screen.getByRole('button', { name: 'Done' }))

    expect(api.setIssueStatus).toHaveBeenCalledWith(issue.id, done.id, issue.repo)
    expect(await screen.findByRole('button', { name: 'Issue status: Done' })).toBeEnabled()
    expect(screen.getByRole('img', { name: 'Issue, closed' })).toBeInTheDocument()
    expect(api.itemDetails).toHaveBeenCalledTimes(2)
    expect(onChanged).toHaveBeenCalledOnce()
  })

  it('shows the status read-only when the viewer cannot set it', async () => {
    showLoaded({ ...issue, issuePlanning: { ...issuePlanning, canSetStatus: false } })
    await loaded()
    expect(screen.getByText('Backlog')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Issue status/ })).not.toBeInTheDocument()
  })

  it('requires an original issue for Duplicate and keeps GitHub errors in the dialog', async () => {
    api.setIssueStatus.mockRejectedValueOnce(new Error('GitHub could not find the original issue.'))
      .mockResolvedValueOnce({ state: 'closed', status: duplicate, updatedAt: '2026-01-03T00:00:00Z' })
    const { user, onChanged } = showLoaded(issue)
    await user.click(await screen.findByRole('button', { name: 'Issue status: Backlog' }))
    await user.click(screen.getByRole('button', { name: 'Duplicate' }))
    const form = within(await screen.findByRole('dialog', { name: 'Mark issue as duplicate' }))
    await user.click(form.getByRole('button', { name: 'Mark as duplicate' }))
    expect(form.getByRole('alert')).toHaveTextContent('Enter the issue this duplicates.')
    expect(api.setIssueStatus).not.toHaveBeenCalled()

    const input = form.getByRole('textbox', { name: 'Original issue' })
    await user.type(input, '#99')
    await user.click(form.getByRole('button', { name: 'Mark as duplicate' }))
    expect(await form.findByText('GitHub could not find the original issue.')).toBeVisible()
    expect(onChanged).not.toHaveBeenCalled()

    await user.clear(input)
    await user.type(input, '#7')
    await user.click(form.getByRole('button', { name: 'Mark as duplicate' }))
    expect(api.setIssueStatus).toHaveBeenLastCalledWith(issue.id, duplicate.id, issue.repo, '#7')
    expect(await screen.findByRole('button', { name: 'Issue status: Duplicate' })).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: 'Merge' })).toBeNull()
    expect(screen.getByText('Merged')).toBeVisible()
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
  it.each([false, true])('shows Approved in place of Review when viewerDidAuthor is %s', async (viewerDidAuthor) => {
    showLoaded(pullIn('open', { approved: true, viewerDidAuthor }))
    await loaded()
    expect(screen.getByText('Approved')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument()
  })

  it('is absent on your own pull request', async () => {
    const { onCommands } = showLoaded(pullIn('open', { viewerDidAuthor: true }))
    await loaded()
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument()
    expect(onCommands).not.toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'approve-pull' })]))
  })

  it('shows Approved after approving someone else\'s pull request and reloading', async () => {
    const { user, onNotice } = showLoaded(pullIn('open'))
    await loaded()
    api.itemDetails.mockResolvedValueOnce(pullIn('open', { approved: true }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(api.reviewPull).toHaveBeenCalledWith('PR_fake42', 'APPROVE')
    expect(await screen.findByText('Approved')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument()
    expect(onNotice).toHaveBeenCalledWith('Pull request approved.')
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
  Object.defineProperty(screen.getByRole('heading', { name: fakePull.summary.title }).parentElement!, 'offsetHeight', { configurable: true, value: rows })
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
    render(<Inspector subject={subjectOf(fakePull)} pending={false} snoozeOpen onSnoozeOpenChange={() => {}}
      onTriage={() => {}} onLaunch={() => {}} onOpenLink={() => {}} onNotice={() => {}} />)
    await loaded()
    scrollTo(200)
    expect(collapsed()).toBe(false)
  })
})

describe('opening the timeline', () => {
  let grow: () => void
  const jump = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { grow = callback } observe() {} unobserve() {} disconnect() {} })
    // jsdom does not scroll: record the entry, and put the panel at the bottom as a browser would.
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { jump(this.textContent); scrollTo(1500) })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
  const openTimeline = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('tab', { name: 'Timeline' }))

  it('shows the newest entry, and keeps it in view while images load until the reader scrolls', async () => {
    const { user } = show()
    await loaded()
    await openTimeline(user)
    expect(jump.mock.calls).toEqual([[expect.stringContaining('Nice work')]])
    grow()
    expect(jump).toHaveBeenCalledTimes(2)
    expect(collapsed()).toBe(false)

    fireEvent.wheel(screen.getByRole('tabpanel'))
    scrollTo(900)
    grow()
    expect(jump).toHaveBeenCalledTimes(2)
    expect(collapsed()).toBe(true)
  })

  it('leaves the other tabs where they were', async () => {
    const { user } = show()
    await loaded()
    scrollTo(20)
    await openTimeline(user)
    expect(screen.getByRole('tabpanel').scrollTop).toBe(1500)
    await user.click(screen.getByRole('tab', { name: 'Summary' }))
    expect(screen.getByRole('tabpanel').scrollTop).toBe(20)
  })

  it('goes to a comment posted while reading older entries', async () => {
    const { user } = show()
    await loaded()
    await openTimeline(user)
    fireEvent.wheel(screen.getByRole('tabpanel'))
    api.itemDetails.mockResolvedValue({ ...fakePull, timeline: [...fakePull.timeline, { ...fakePull.timeline[1], id: 'E9', body: 'On it' }] })
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await user.type(screen.getByRole('textbox', { name: 'Comment' }), 'On it')
    await user.click(screen.getByRole('button', { name: 'Comment' }))
    await waitFor(() => expect(jump).toHaveBeenLastCalledWith(expect.stringContaining('On it')))
  })
})

describe('checksSummary', () => {
  it('counts skipped as passing and reports the worst state', () => {
    expect(checksSummary(fakePull.pull!.checks)).toMatchObject({ passing: 2, failing: 1, state: 'failure', text: '2 of 4 passing' })
    expect(checksSummary([{ name: 'a', state: 'pending', url: null }]).state).toBe('pending')
    expect(checksSummary([{ name: 'a', state: 'skipped', url: null }]).state).toBe('success')
  })
})
