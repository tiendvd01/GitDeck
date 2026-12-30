import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemDetails, NotifiedEvent, NotifiedThread, PlanningStatus, PullDetails, ReviewThread, WorkItem } from '@/api'
import type { Command } from '@/features/workspace/command-palette'
import { fakeBoard, fakeIssue, fakeLabels, fakePeople, fakePull, subjectOf } from '@/test/fixtures'
import { checksSummary, Inspector, SnoozeMenu } from './inspector'
import type { ItemInProject } from './project-fields'
import { planFields } from './project-plan'
import { describe as describeItem } from './triage'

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
  setProjectField: vi.fn(),
}))
vi.mock('@/api', () => ({ desktop: true, api }))
// Shiki leaves the rest of a line uncolored after 500 ms, which a busy machine can take. This clock stands still.
vi.useFakeTimers({ toFake: ['Date'] })

beforeEach(() => {
  vi.clearAllMocks()
  api.itemDetails.mockImplementation(async (url: string) => url === fakeIssue.url ? fakeIssue : fakePull)
  api.repoLabels.mockResolvedValue(fakeLabels)
  api.repoPeople.mockResolvedValue(fakePeople)
  for (const write of [api.markReady, api.requestReviewer, api.setLabel, api.setAssignee, api.addComment, api.mergePull, api.reviewPull, api.setOpen, api.setProjectField]) write.mockResolvedValue(undefined)
})

function show(details: ItemDetails = fakePull) {
  const props = { onOpenLink: vi.fn(), onNotice: vi.fn(), onClose: vi.fn(), onToggleExpand: vi.fn(), onChanged: vi.fn(), onCommands: vi.fn() }
  render(<Inspector subject={subjectOf(details)} snoozeOpen={false} onSnoozeOpenChange={() => {}}
    onTriage={() => {}} {...props} />)
  return { user: userEvent.setup(), ...props }
}

/** Shows `details` as an item synced for ann: its row is known before GitHub answers. `sync` changes the row. */
function showSynced(details: ItemDetails, row: Partial<WorkItem> = {}) {
  const preview = (changes: Partial<WorkItem>, activity?: NotifiedThread) => {
    const item: WorkItem = {
      id: 1, repositoryId: 1, kind: details.kind, number: details.number, title: details.summary!.title, body: '', state: details.state,
      author: 'bob', labels: [], assignees: [], url: details.url, updatedAt: details.updatedAt, baseRef: 'main', baseSha: null, headSha: null,
      requestedReviewers: [], reviewDecision: null, checks: null,
      filterMetadata: { createdAt: null, closedAt: null, mergedAt: null, milestone: null, issueType: null, headRef: 'feature/picker', locked: null, stateReason: null },
      ...row, ...changes,
    }
    return <Inspector subject={{ ...item, repo: details.repo }} info={describeItem(item, undefined, undefined, 'ann', details.updatedAt)} login="ann" activity={activity}
      snoozeOpen={false} onSnoozeOpenChange={() => {}} onTriage={() => {}} onOpenLink={() => {}} onNotice={() => {}} />
  }
  const app = render(preview({}))
  return { user: userEvent.setup(), sync: (changes: Partial<WorkItem>, activity?: NotifiedThread) => app.rerender(preview(changes, activity)) }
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

  it('counts one file and one comment as one', async () => {
    showLoaded({ ...fakePull, comments: 1, pull: { ...fakePull.pull!, changedFiles: 1 } })
    expect(await screen.findByRole('button', { name: '1 comment' })).toBeVisible()
    expect(screen.getByText('1 file')).toBeVisible()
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
    expect(checks.getAllByRole('listitem').map(item => item.textContent)).toEqual(['lintFailed', 'e2ePending', 'testPassed', 'deploySkipped'])
    await user.click(checks.getByRole('button', { name: /lint Failed/ }))
    expect(onOpenLink).toHaveBeenCalledWith('https://github.com/acme/widgets/runs/2')

    await user.click(screen.getByRole('button', { name: /2 of 4 passing/ }))
    const menu = within(screen.getByRole('dialog', { name: 'Checks' }))
    expect(menu.getAllByRole('button').map(check => check.textContent)).toEqual(['lintFailed', 'e2ePending', 'testPassed', 'deploySkipped'])
    await user.click(menu.getByRole('button', { name: /test Passed/ }))
    expect(onOpenLink).toHaveBeenCalledWith('https://github.com/acme/widgets/runs/1')
  })

  it('puts the one failed check first and keeps the order of the others', async () => {
    const names = Array.from({ length: 20 }, (_, index) => `job ${index + 1}`)
    showLoaded(pullIn('open', { checks: names.map(name => ({ name, state: name === 'job 15' ? 'failure' : 'success', url: null })) }))
    await loaded()
    const checks = within(screen.getByRole('list', { name: 'Checks' })).getAllByRole('listitem')
    expect(checks.map(check => check.textContent)).toEqual(['job 15Failed', ...names.filter(name => name !== 'job 15').map(name => `${name}Passed`)])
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
            { id: 'C_1', actor: 'cy', at: '2026-01-01T04:00:00Z', url: commentUrl, body: 'Sync `setup-uv` with the Dockerfile.', reviewId: 'E3' },
            { id: 'C_2', actor: 'ann', at: '2026-01-01T05:00:00Z', url: `${fakePull.url}#discussion_r43`, body: '**Updated** in CI.', reviewId: null },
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

  it.each([['issue', fakeIssue, false], ['pull request', fakePull, true]] as const)('copies the link of each comment: %s', async (_kind, details, isPull) => {
    const url = `${details.url}#issuecomment-1`
    const comment = { ...details.timeline[1], url }
    const inline = { id: 'C_1', actor: 'cy', at: comment.at, url: `${details.url}#discussion_r1`, body: 'Rename this', reviewId: null }
    const { user, onNotice } = showLoaded({ ...details, timeline: [details.timeline[0], comment], pull: details.pull && {
      ...details.pull, discussion: { events: [comment], hasOlder: false },
      reviewThreads: { hasOlder: false, threads: [{ id: 'RT_1', path: 'a.ts', line: 1, startLine: null, isOutdated: false, isResolved: false, diffHunk: null, commentCount: 1, comments: [inline] }] },
    } })
    const comments = await screen.findByRole('button', { name: isPull ? '3 comments' : '2 comments' })
    const copyAll = async () => {
      const copied = []
      for (const button of screen.getAllByRole('button', { name: /^Copy link to / })) {
        await user.click(button)
        copied.push([button.getAttribute('aria-label'), await navigator.clipboard.readText()])
      }
      return copied.sort()
    }
    const expected = [["Copy link to bob's comment", url], ...isPull ? [["Copy link to cy's comment", inline.url]] : []]
    if (isPull) expect(await copyAll()).toEqual(expected)
    await user.click(comments)
    // The commit in the timeline has a link too, but it is no comment.
    expect(await copyAll()).toEqual(expected)
    expect(onNotice).toHaveBeenLastCalledWith('Link copied.')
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
    expect(await screen.findByRole('alert')).toHaveTextContent('offline')
    expect(onNotice).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('Looks good')

    await user.click(screen.getByRole('button', { name: 'Comment' }))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Comment' })).not.toBeInTheDocument())
    expect(onNotice).toHaveBeenCalledWith('Comment posted.')
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true')
  })

  it('scrolls to the buttons of the comment box when it opens and when posting fails', async () => {
    const shown: (string | null)[] = []
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { shown.push(this.textContent) })
    const { user } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    const box = screen.getByRole('textbox', { name: 'Comment' })
    await user.type(box, 'Looks good')
    expect(shown).toEqual([expect.stringMatching(/^Posts on GitHub.*CancelComment$/)])

    api.addComment.mockRejectedValueOnce(new Error('offline'))
    await user.keyboard('{Meta>}{Enter}{/Meta}')
    await screen.findByRole('alert')
    expect(shown.slice(1)).toEqual(['offlineCancelComment'])
    await user.clear(box)
    spy.mockRestore()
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

describe('writing a comment', () => {
  const field = () => screen.getByRole('textbox', { name: 'Comment' })
  /** Shows items one after another as the app does: a new preview each, drawn again with every notice. */
  function showItems() {
    let shown: ItemDetails = fakeIssue
    const onNotice = vi.fn((_message: string, _error?: boolean) => app.rerender(preview()))
    const preview = () => <Inspector key={shown.url} subject={subjectOf(shown)} snoozeOpen={false} onSnoozeOpenChange={() => {}}
      onTriage={() => {}} onOpenLink={() => {}} onNotice={onNotice} />
    const app = render(preview())
    const open = async (details: ItemDetails) => { shown = details; app.rerender(preview()); await loaded() }
    return { user: userEvent.setup(), onNotice, open }
  }

  it('keeps an unsent comment for its item when another item is shown, until it is posted', async () => {
    const { user, open } = showItems()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await user.type(field(), 'Looks good, but')

    await open(fakePull)
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    expect(field()).toHaveValue('')

    await open(fakeIssue)
    await user.click(screen.getByRole('button', { name: 'Draft: Looks good, but' }))
    expect(field()).toHaveValue('Looks good, but')
    await user.click(screen.getByRole('button', { name: 'Comment' }))
    expect(await screen.findByRole('button', { name: 'Write a comment' })).toBeVisible()
    expect(api.addComment).toHaveBeenCalledExactlyOnceWith('I_fake7', 'Looks good, but')
  })

  it.each(['Cancel', 'Escape'])('shows the draft in the bar after %s', async close => {
    const { user } = show()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await user.type(field(), 'Looks good, but')
    if (close === 'Cancel') await user.click(screen.getByRole('button', { name: 'Cancel' }))
    else await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Comment' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Draft: Looks good, but' }))
    await user.keyboard(' wait')
    expect(field()).toHaveValue('Looks good, but wait')
    await user.clear(field())
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Write a comment' })).toBeVisible()
  })

  it('posts a comment once when its item is opened again before GitHub answers', async () => {
    let answer!: () => void
    api.addComment.mockImplementationOnce(() => new Promise<void>(resolve => { answer = resolve }))
    const { user, open } = showItems()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await user.type(field(), 'Ship it')
    await user.click(screen.getByRole('button', { name: 'Comment' }))

    await open(fakePull)
    await open(fakeIssue)
    await user.click(screen.getByRole('button', { name: 'Draft: Ship it' }))
    expect(field()).toHaveValue('Ship it')
    expect(field()).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Posting…' })).toBeDisabled()
    await user.type(field(), '{Meta>}{Enter}{/Meta}')

    api.itemDetails.mockClear()
    await act(async () => answer())
    expect(field()).toHaveValue('')
    expect(field()).not.toHaveAttribute('readonly')
    expect(api.addComment).toHaveBeenCalledTimes(1)
    // The details were read before the comment was there.
    expect(api.itemDetails).toHaveBeenCalledExactlyOnceWith(fakeIssue.url)
  })

  it('shows a failure in the box when its item is open again', async () => {
    let refuse!: (error: Error) => void
    api.addComment.mockImplementationOnce(() => new Promise<void>((_, reject) => { refuse = reject }))
    const { user, onNotice, open } = showItems()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await user.type(field(), 'Ship it')
    await user.click(screen.getByRole('button', { name: 'Comment' }))

    await open(fakePull)
    await open(fakeIssue)
    await user.click(screen.getByRole('button', { name: 'Draft: Ship it' }))
    await act(async () => refuse(new Error('offline')))
    expect(screen.getByRole('alert')).toHaveTextContent('offline')
    expect(onNotice).not.toHaveBeenCalled()
    expect(field()).toHaveValue('Ship it')
    expect(field()).not.toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Comment' })).toBeEnabled()
    await user.clear(field())
  })

  it('reports a failure in a notice once another item is shown, and keeps the draft', async () => {
    let refuse!: (error: Error) => void
    api.addComment.mockImplementationOnce(() => new Promise<void>((_, reject) => { refuse = reject }))
    const { user, onNotice, open } = showItems()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await user.type(field(), 'Ship it')
    await user.click(screen.getByRole('button', { name: 'Comment' }))

    await open(fakePull)
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    await act(async () => refuse(new Error('offline')))
    expect(onNotice).toHaveBeenCalledExactlyOnceWith('offline', true)
    expect(screen.queryByRole('alert')).toBeNull()

    await open(fakeIssue)
    await user.click(screen.getByRole('button', { name: 'Draft: Ship it' }))
    expect(field()).toHaveValue('Ship it')
    await user.clear(field())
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

describe('Fields of the chosen project', () => {
  const [, card] = fakeBoard.cards
  /** The fake issue as the app shows it: a change of a field comes back as the item's new card. */
  function showInProject(details: ItemDetails = fakeIssue, item: Partial<ItemInProject> = {}) {
    api.itemDetails.mockResolvedValue(details)
    const props = { onNotice: vi.fn(), onChanged: vi.fn() }
    const inProject: ItemInProject = { board: fakeBoard, card, fields: planFields(fakeBoard), ...item }
    const view = (next: ItemInProject) => <Inspector subject={subjectOf(details)} project={next} snoozeOpen={false} onSnoozeOpenChange={() => {}} onTriage={() => {}}
      onOpenLink={() => {}} onProjectChange={changed => app.rerender(view({ ...next, card: changed }))} {...props} />
    const app = render(view(inProject))
    return { user: userEvent.setup(), ...props }
  }
  // Sprint 1 runs until Dec 11, Sprint 2 from Dec 14.
  beforeEach(() => vi.setSystemTime(new Date(2026, 11, 8)))
  const planningOf = (...keys: ['not_planned' | 'duplicate' | 'completed' | 'started', string][]) => {
    const options = keys.map(([key, name]): PlanningStatus => ({ id: `IS_${key}`, name, category: { key, state: key === 'started' ? 'OPEN' : 'CLOSED' } }))
    return { status: options[0], options, canSetStatus: true }
  }

  it('shows the status of the project in place of the one of the issue, and changes it', async () => {
    const { user, onNotice, onChanged } = showInProject({ ...fakeIssue, issuePlanning: planningOf(['started', 'Todo on the issue'], ['completed', 'Done']) })
    await loaded()
    expect(screen.queryByText('Todo on the issue')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Status: In Progress' }))
    const menu = within(screen.getByRole('dialog', { name: 'Status' }))
    expect(menu.getByText('Status · Widgets roadmap')).toBeVisible()
    expect(menu.getByRole('button', { name: 'In Progress' })).toHaveAttribute('aria-current', 'true')
    await user.click(menu.getByRole('button', { name: 'Todo' }))

    expect(api.setProjectField).toHaveBeenCalledExactlyOnceWith('PVT_1', 'PI_2', 'F_status', { singleSelectOptionId: 'todo' })
    expect(await screen.findByRole('button', { name: 'Status: Todo' })).toBeEnabled()
    expect(onNotice).toHaveBeenCalledWith('Status changed to Todo.')
    expect(onChanged).toHaveBeenCalledOnce()
  })

  it('changes the sprint, the deadline and the priority, and clears them', async () => {
    const { user, onNotice } = showInProject()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Sprint: none' }))
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Sprint 1/ })).toHaveTextContent('Current · until Dec 11')
    await user.click(screen.getByRole('button', { name: /^Sprint 2/ }))
    expect(api.setProjectField).toHaveBeenLastCalledWith('PVT_1', 'PI_2', 'F_sprint', { iterationId: 'it2' })

    await user.click(await screen.findByRole('button', { name: 'Priority: none' }))
    await user.click(screen.getByRole('button', { name: 'High' }))
    expect(api.setProjectField).toHaveBeenLastCalledWith('PVT_1', 'PI_2', 'F_priority', { singleSelectOptionId: 'high' })

    await user.click(await screen.findByRole('button', { name: 'Deadline: Dec 12' }))
    const date = screen.getByLabelText('Deadline', { selector: 'input' })
    expect(date).toHaveValue('2026-12-12')
    fireEvent.change(date, { target: { value: '2026-12-09' } })
    expect(api.setProjectField).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: 'Set' }))
    expect(api.setProjectField).toHaveBeenLastCalledWith('PVT_1', 'PI_2', 'F_deadline', { date: '2026-12-09' })
    expect(onNotice).toHaveBeenLastCalledWith('Deadline changed to Tomorrow.')

    for (const [field, id] of [['Deadline: Tomorrow', 'F_deadline'], ['Sprint: Sprint 2', 'F_sprint'], ['Priority: High', 'F_priority']]) {
      await user.click(await screen.findByRole('button', { name: field }))
      await user.click(screen.getByRole('button', { name: 'Clear' }))
      expect(api.setProjectField).toHaveBeenLastCalledWith('PVT_1', 'PI_2', id, null)
    }
    expect(await screen.findByRole('button', { name: 'Priority: none' })).toBeEnabled()
  })

  it('sends nothing for the value it has, and offers only sprints that have not ended', async () => {
    vi.setSystemTime(new Date(2026, 11, 13))
    const { user } = showInProject(fakeIssue, { card: { ...card, iterations: { Sprint: fakeBoard.fields.iterations[0].iterations[0] } } })
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Sprint: Sprint 1' }))
    const menu = within(screen.getByRole('dialog', { name: 'Sprint' }))
    expect(menu.getAllByRole('button').map(button => button.textContent)).toEqual(['Sprint 2Dec 14 – Dec 25', 'Clear'])
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Status: In Progress' }))
    await user.click(screen.getByRole('button', { name: 'In Progress' }))
    await user.click(screen.getByRole('button', { name: 'Deadline: Dec 12' }))
    await user.click(screen.getByRole('button', { name: 'Set' }))
    expect(api.setProjectField).not.toHaveBeenCalled()
  })

  it('keeps the value and says why when GitHub refuses', async () => {
    const { user, onNotice, onChanged } = showInProject()
    api.setProjectField.mockRejectedValue(new Error('The GitHub CLI login cannot change projects.'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Status: In Progress' }))
    await user.click(screen.getByRole('button', { name: 'Todo' }))
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('The GitHub CLI login cannot change projects.', true))
    expect(screen.getByRole('button', { name: 'Status: In Progress' })).toBeEnabled()
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('only shows the values where the account cannot change the project, and no field the project does not have', async () => {
    showInProject(fakeIssue, { board: { ...fakeBoard, canUpdate: false }, fields: { ...planFields(fakeBoard), iteration: null } })
    await loaded()
    expect(screen.getByTitle('Status')).toHaveTextContent('In Progress')
    expect(screen.getByTitle('Deadline')).toHaveTextContent('Dec 12')
    expect(screen.queryByText('Sprint')).toBeNull()
    expect(screen.queryByRole('button', { name: /^(Status|Deadline|Priority):/ })).toBeNull()
  })

  it('still closes an issue as not planned or as a duplicate, from More actions', async () => {
    const { user } = showInProject({ ...fakeIssue, issuePlanning: planningOf(['started', 'In progress'], ['completed', 'Done'], ['not_planned', 'Not planned'], ['duplicate', 'Duplicate']) })
    api.setIssueStatus.mockResolvedValue({ state: 'closed', status: planningOf(['not_planned', 'Not planned']).status, updatedAt: '2026-01-03T00:00:00Z' })
    await loaded()
    const menu = await moreActions(user)
    expect(menu.getAllByRole('button').map(button => button.textContent).slice(-3)).toEqual(['Close issue', 'Close as not planned', 'Close as duplicate…'])
    await user.click(menu.getByRole('button', { name: 'Close as not planned' }))
    expect(api.setIssueStatus).toHaveBeenCalledWith('I_fake7', 'IS_not_planned', 'acme/widgets')
    // Closed, the badge says so next to the status of the project, which stays.
    expect(await screen.findByText('Closed')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Status: In Progress' })).toBeEnabled()
  })

  it('shows the fields on a pull request as well', async () => {
    showInProject(fakePull, { card: fakeBoard.cards[0] })
    await loaded()
    for (const name of ['Status: Todo', 'Sprint: Sprint 1', 'Deadline: Dec 5']) expect(screen.getByRole('button', { name })).toBeEnabled()
    expect(screen.getByText('Draft')).toBeVisible()
  })
})

it('says in the timeline when older activity is only on GitHub', async () => {
  const { user, onOpenLink } = showLoaded({ ...fakeIssue, timelineHasOlder: true })
  await loaded()
  await user.click(screen.getByRole('tab', { name: 'Timeline' }))
  const older = screen.getByRole('button', { name: 'View older activity on GitHub' })
  expect(older.compareDocumentPosition(screen.getByRole('list', { name: 'Timeline' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  await user.click(older)
  expect(onOpenLink).toHaveBeenCalledWith(fakeIssue.url)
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

describe('when a sync has the details read again', () => {
  it('keeps everything shown until the new details are here', async () => {
    let answer!: (details: ItemDetails) => void
    api.itemDetails.mockResolvedValueOnce(pullIn('open')).mockImplementation(() => new Promise<ItemDetails>(resolve => { answer = resolve }))
    const { sync } = showSynced(pullIn('open'))
    await loaded()
    const kept = [screen.getByRole('button', { name: '2 comments' }), screen.getByRole('list', { name: 'Checks' }), screen.getByRole('list', { name: 'Comments and reviews' })]
    sync({ updatedAt: '2026-01-02T01:00:00Z', checks: 'success' })
    expect(api.itemDetails).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('Loading from GitHub…')).toBeNull()
    for (const element of kept) expect(element).toBeVisible()
    for (const name of ['2 comments', 'Merge', 'Review']) expect(screen.getByRole('button', { name })).toBeEnabled()

    await act(async () => answer({ ...pullIn('open'), updatedAt: '2026-01-02T01:00:00Z', comments: 3 }))
    expect(kept[0]).toHaveAccessibleName('3 comments')
    expect(kept.every(element => element.isConnected)).toBe(true)
  })

  it('keeps the details next to the error when that fails', async () => {
    api.itemDetails.mockResolvedValueOnce(pullIn('open')).mockRejectedValue(new Error('Could not reach GitHub.'))
    const { sync } = showSynced(pullIn('open'))
    await loaded()
    sync({ updatedAt: '2026-01-02T01:00:00Z' })
    expect(await screen.findByText('Could not reach GitHub.')).toBeVisible()
    expect(screen.getByRole('list', { name: 'Checks' })).toBeVisible()
  })

  it('keeps the color of the labels once the row is as new as the details', async () => {
    api.itemDetails.mockResolvedValueOnce(pullIn('open')).mockResolvedValue({ ...pullIn('open'), summary: null })
    const { sync } = showSynced(pullIn('open'), { labels: ['ui'], updatedAt: '2026-01-01T00:00:00Z' })
    await loaded()
    await act(async () => sync({ updatedAt: fakePull.updatedAt }))
    expect(api.itemDetails).toHaveBeenCalledTimes(2)
    expect(screen.getByText('ui').previousElementSibling).toHaveStyle({ backgroundColor: 'rgb(162, 238, 239)' })
  })

  it('does not load the images in tables and links again', async () => {
    const image = 'https://user-images.githubusercontent.com/1/screenshot.png'
    const body = `| Before |\n| --- |\n| ![In a table](${image}) |\n\n[![In a link](${image})](https://example.com)`
    api.itemDetails.mockResolvedValue({ ...pullIn('open'), summary: null })
    const { sync } = showSynced(pullIn('open'), { body })
    await loaded()
    const images = ['In a table', 'In a link'].map(name => screen.getByRole('img', { name }))
    await act(async () => sync({ checks: 'success' }))
    expect(images.every(element => element.isConnected)).toBe(true)
  })
})

describe('before GitHub answers', () => {
  it('shows the branches and the buttons a synced pull request will have, and turns them on in place', async () => {
    let answer!: (details: ItemDetails) => void
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(resolve => { answer = resolve }))
    showSynced(pullIn('open'))
    const header = ['Comments', 'Merge', 'Review'].map(name => screen.getByRole('button', { name }))
    for (const button of header) expect(button).toBeDisabled()
    expect(header[0]).toHaveTextContent('…')
    const branches = screen.getByLabelText('Merging feature/picker into main')
    expect(branches).toHaveAttribute('title', 'Merging feature/picker into main')
    expect(screen.getByText('Reviewers')).toBeVisible()

    await act(async () => answer(pullIn('open')))
    for (const button of header) expect(button).toBeEnabled()
    expect(header[0]).toHaveAccessibleName('2 comments')
    expect(header.every(button => button.isConnected) && branches.isConnected).toBe(true)
  })

  it('never shows Review on your own pull request', async () => {
    let answer!: (details: ItemDetails) => void
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(resolve => { answer = resolve }))
    showSynced(pullIn('open'), { author: 'ann' })
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()

    await act(async () => answer(pullIn('open', { viewerDidAuthor: true })))
    expect(screen.getByRole('button', { name: 'Merge' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
  })

  it.each(['open', 'merged'] as const)('already says Approved on an approved pull request that is %s', state => {
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(() => {}))
    showSynced(pullIn(state), { reviewDecision: 'APPROVED' })
    expect(screen.getByText('Approved')).toBeVisible()
  })

  it.each([
    ['newer than the row', fakePull.summary, 'background-color: rgb(162, 238, 239);'],
    ['as old as the row', null, undefined],
  ])('colors a label only with a summary from GitHub: one %s', async (_, summary, style) => {
    let answer!: (details: ItemDetails) => void
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(resolve => { answer = resolve }))
    showSynced(pullIn('open'), { labels: ['ui'] })
    const dot = () => screen.getByText('ui').previousElementSibling
    expect(dot()).toBeNull()
    await act(async () => answer({ ...pullIn('open'), summary }))
    expect(dot()?.getAttribute('style')).toBe(style)
  })

  it('has neither Merge nor Review on a merged pull request', () => {
    api.itemDetails.mockImplementationOnce(() => new Promise<ItemDetails>(() => {}))
    showSynced(pullIn('merged'), { filterMetadata: null })
    expect(screen.getByLabelText('Merging … into main')).toBeVisible()
    expect(screen.queryByRole('button', { name: /^(Merge|Review)$/ })).toBeNull()
  })
})

describe('the account that writes', () => {
  it.each([['ann', '@ann'], [null, 'your GitHub CLI account']])('is named in the comment box and the Merge dialog, with login %s', async (login, account) => {
    api.itemDetails.mockResolvedValue(pullIn('open'))
    render(<Inspector subject={subjectOf(fakePull)} login={login} snoozeOpen={false} onSnoozeOpenChange={() => {}}
      onTriage={() => {}} onOpenLink={() => {}} onNotice={() => {}} />)
    const user = userEvent.setup()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Write a comment' }))
    expect(screen.getByText(`Posts on GitHub as ${account}`)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    expect(dialog('Merge pull request')).toHaveTextContent(`into main on GitHub, as ${account}?`)
  })
})

describe('merge', () => {
  it.each([
    [['failure', 'success', 'failure', 'pending'], '2 checks failed and 1 is still running.'],
    [['failure', 'pending', 'pending'], '1 check failed and 2 are still running.'],
    [['failure', 'skipped'], '1 check failed.'],
    [['pending'], '1 check is still running.'],
    [['pending', 'pending', 'success'], '2 checks are still running.'],
    [['success', 'skipped'], null],
    [[], null],
  ] as const)('says which checks did not pass, without blocking: %j', async (states, message) => {
    const { user } = showLoaded(pullIn('open', { checks: states.map((state, index) => ({ name: `job ${index}`, state, url: null })) }))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    const confirm = within(dialog('Merge pull request')!)
    if (message) expect(confirm.getByText(message)).toBeVisible()
    else expect(confirm.queryByText(/checks? /)).toBeNull()
    expect(confirm.getByRole('button', { name: 'Merge' })).toBeEnabled()
  })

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

  it('keeps the dialog open when a sync lands, takes it away for a push, and keeps the chosen method', async () => {
    let answer!: (details: ItemDetails) => void
    api.itemDetails.mockResolvedValueOnce(pullIn('open')).mockImplementation(() => new Promise<ItemDetails>(resolve => { answer = resolve }))
    const { user, sync } = showSynced(pullIn('open'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    const method = () => screen.findByRole('combobox', { name: 'Merge method' })
    await user.selectOptions(await method(), 'Squash and merge')
    const shown = dialog('Merge pull request')
    sync({ labels: ['ui'] })
    await act(async () => answer(pullIn('open')))
    expect(dialog('Merge pull request')).toBe(shown)

    sync({ headSha: 'pushed', updatedAt: '2026-01-02T01:00:00Z' })
    await waitFor(() => expect(dialog('Merge pull request')).toBeNull())
    answer({ ...pullIn('open'), updatedAt: '2026-01-02T01:00:00Z' })
    expect(await method()).toHaveDisplayValue('Squash and merge')

    // Opened again, it starts at the first method the repository allows.
    await user.click(within(dialog('Merge pull request')!).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(dialog('Merge pull request')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    expect(await method()).toHaveDisplayValue('Create a merge commit')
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
  it('shows Approved next to Review on someone else\'s pull request', async () => {
    const { user } = showLoaded(pullIn('open', { approved: true }))
    await loaded()
    expect(screen.getByText('Approved')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Review' }))
    const menu = within(screen.getByRole('dialog', { name: 'Review' }))
    expect(menu.getAllByRole('button').map(entry => entry.textContent)).toEqual(['Approve', 'Request changes…'])
  })

  it('takes no review from an open menu while the details of a push are read', async () => {
    api.itemDetails.mockResolvedValueOnce(pullIn('open')).mockImplementation(() => new Promise<ItemDetails>(() => {}))
    const { user, sync } = showSynced(pullIn('open'))
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Review' }))
    sync({ updatedAt: '2026-01-02T01:00:00Z' })
    for (const name of ['Approve', 'Request changes…']) expect(screen.getByRole('button', { name })).toBeEnabled()
    sync({ updatedAt: '2026-01-02T02:00:00Z', headSha: 'pushed' })
    for (const name of ['Approve', 'Request changes…']) expect(screen.getByRole('button', { name })).toBeDisabled()
  })

  it('stays on when a sync only catches up with the code already shown', async () => {
    api.itemDetails.mockResolvedValueOnce(pullIn('open')).mockImplementation(() => new Promise<ItemDetails>(() => {}))
    const { sync } = showSynced(pullIn('open'), { updatedAt: '2026-01-01T00:00:00Z', headSha: 'old' })
    await loaded()
    sync({ updatedAt: fakePull.updatedAt, headSha: 'pushed' })
    expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled()
  })

  it('shows Approved without Review on your own pull request', async () => {
    showLoaded(pullIn('open', { approved: true, viewerDidAuthor: true }))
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
    expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled()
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

describe('More actions', () => {
  /** The menu's groups, each drawn after a line except the first. */
  const groups = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    const entries = [...screen.getByRole('dialog', { name: 'More actions' }).children]
    for (const group of entries) expect(group).toHaveClass('not-first:border-t')
    const label = (entry: Element) => [...entry.childNodes].filter(node => node.nodeName !== 'KBD').map(node => node.textContent).join('')
    return entries.map(group => [...group.children].map(label))
  }

  it('sets Close apart from the links and from what stays in GitDeck', async () => {
    const { user } = showSynced(fakeIssue)
    await loaded()
    expect(await groups(user)).toEqual([['Pin', 'Mark as read', 'Archive'], ['Copy link', 'Open on GitHub'], ['Close issue']])
  })

  it('ends at Open on GitHub on a merged pull request, with no line after it', async () => {
    api.itemDetails.mockResolvedValue(pullIn('merged'))
    const { user } = showSynced(pullIn('merged'))
    await loaded()
    expect(await groups(user)).toEqual([['Pin', 'Mark as read', 'Archive'], ['Copy link', 'Open on GitHub']])
  })
})

describe('the buttons that go with every item', () => {
  const together = ['2 comments', 'Snooze', 'More actions']
  /** The names of the buttons on the header line that More actions is on. */
  const line = () => {
    const row = screen.getByRole('button', { name: 'More actions' }).parentElement!.parentElement!
    return { row, names: within(row).getAllByRole('button').map(button => button.getAttribute('aria-label') ?? button.textContent) }
  }

  it('end the actions of a pull request', async () => {
    api.itemDetails.mockResolvedValue(pullIn('open'))
    showSynced(pullIn('open'))
    await loaded()
    expect(line().names).toEqual(['Merge', 'Review', ...together])
  })

  it('end the author line of an issue, which has no actions of its own', async () => {
    showSynced(fakeIssue)
    await loaded()
    expect(line().names).toEqual(together)
    expect(line().row).toHaveTextContent('ann')
  })
})

describe('the snooze menu', () => {
  afterEach(() => { vi.setSystemTime(vi.getRealSystemTime()) })
  const time = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  const monday = new Date(2026, 2, 16).toLocaleDateString(undefined, { weekday: 'short' })
  /** The choices, without the Set button of the custom time. */
  const choices = () => within(screen.getByRole('dialog', { name: 'Snooze until' })).getAllByRole('button').slice(0, -1).map(button => button.textContent)

  it.each([
    ['on a Tuesday morning', [10, 10], [`In 1 hour${time(10, 11)}`, `This evening${time(10, 18)}`, `Tomorrow${time(11, 9)}`, `Next week${monday} ${time(16, 9)}`]],
    ['close to midnight', [10, 23, 30], [`In 1 hourTomorrow ${time(11, 0, 30)}`, `Tomorrow${time(11, 9)}`, `Next week${monday} ${time(16, 9)}`]],
  ] as const)('names the day only where the choice does not, %s', (_when, [day, hour, minute = 0], expected) => {
    vi.setSystemTime(new Date(2026, 2, day, hour, minute))
    render(<SnoozeMenu canEnd={false} open onOpenChange={() => {}} onSnooze={() => {}} />)
    expect(choices()).toEqual(expected)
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
    render(<Inspector subject={subjectOf(fakePull)} snoozeOpen onSnoozeOpenChange={() => {}}
      onTriage={() => {}} onOpenLink={() => {}} onNotice={() => {}} />)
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

  it('leaves a reader of older entries there when a sync brings a new one', async () => {
    const { user, sync } = showSynced(pullIn('open'))
    await loaded()
    await openTimeline(user)
    fireEvent.wheel(screen.getByRole('tabpanel'))
    scrollTo(300)
    jump.mockClear()
    api.itemDetails.mockResolvedValue({ ...pullIn('open'), timeline: [...fakePull.timeline, { ...fakePull.timeline[1], id: 'E9', body: 'On it' }] })
    sync({ updatedAt: '2026-01-02T01:00:00Z' })
    expect(await screen.findByText('On it')).toBeInTheDocument()
    expect(jump).not.toHaveBeenCalled()
    expect(screen.getByRole('tabpanel').scrollTop).toBe(300)
  })

  const activity = (eventId: string, event: NotifiedEvent): NotifiedThread =>
    ({ eventId, event, url: fakePull.url, repo: fakePull.repo, number: 42, title: '', actor: 'bob', updatedAt: fakePull.updatedAt })
  const inspector = (activity?: NotifiedThread) => <Inspector subject={subjectOf(fakePull)} activity={activity} snoozeOpen={false}
    onSnoozeOpenChange={() => {}} onTriage={() => {}} onOpenLink={() => {}} onNotice={() => {}} />
  const thread: ReviewThread = {
    id: 'RT_1', path: 'src/app.tsx', line: 3, startLine: null, isOutdated: false, isResolved: false, diffHunk: null, commentCount: 2,
    comments: [
      { id: 'C_1', actor: 'cy', at: '2026-01-01T00:30:00Z', url: `${fakePull.url}#discussion_r1`, body: 'Old question', reviewId: 'E0' },
      { id: 'C_2', actor: 'cy', at: '2026-01-01T03:00:00Z', url: `${fakePull.url}#discussion_r2`, body: 'New reply', reviewId: 'E3' },
    ],
  }
  const reviewed = (body: string | null): ItemDetails => ({
    ...pullIn('open', { reviewThreads: { threads: [thread], hasOlder: false } }),
    timeline: [...fakePull.timeline, { ...fakePull.pull!.discussion.events[1], body }, { ...fakePull.timeline[0], id: 'E9', at: '2026-01-01T09:00:00Z', detail: 'Newest commit' }],
  })

  it.each([
    ['a comment', activity('E2', 'comment'), null, /^.bob.*Nice work$/],
    ['a review with text', activity('E3', 'changes_requested'), 'Please split this', /^.cy.*Please split this$/],
    ['the inline comment of a review without text', activity('E3', 'review_commented'), null, /^.cy.*New reply$/],
    ['the newest entry when GitHub no longer sends the comment', activity('gone', 'comment'), null, /Newest commit/],
  ])('opens at %s an activity is about', async (_name, opened, body, text) => {
    api.itemDetails.mockResolvedValue(reviewed(body))
    render(inspector(opened))
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Timeline')
    await waitFor(() => expect(jump.mock.calls).toEqual([[expect.stringMatching(text)]]))
  })

  it('goes back to the comment when its activity is opened again, and to the newest entry from the tab', async () => {
    api.itemDetails.mockResolvedValue(reviewed(null))
    const user = userEvent.setup()
    const { rerender } = render(inspector(activity('E2', 'comment')))
    await waitFor(() => expect(jump).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('tab', { name: 'Summary' }))
    await openTimeline(user)
    expect(jump).toHaveBeenLastCalledWith(expect.stringContaining('Newest commit'))
    rerender(inspector(activity('E2', 'comment')))
    expect(jump).toHaveBeenLastCalledWith(expect.stringContaining('Nice work'))
    // Selecting the item somewhere else leaves the reader alone.
    jump.mockClear()
    rerender(inspector())
    expect(jump).not.toHaveBeenCalled()
  })

  it('goes on to the comment of an alert once a sync brings it to the open panel', async () => {
    const details = reviewed(null)
    api.itemDetails.mockResolvedValue(details)
    const { sync } = showSynced(details)
    await screen.findByRole('button', { name: '4 comments' })
    const alert = activity('E10', 'comment')
    sync({}, alert)
    expect(jump).toHaveBeenLastCalledWith(expect.stringContaining('Newest commit'))
    api.itemDetails.mockResolvedValue({ ...details, timeline: [{ ...fakePull.timeline[1], id: 'E10', body: 'Just in' }, ...details.timeline] })
    sync({ updatedAt: '2026-01-02T01:00:00Z' }, alert)
    await waitFor(() => expect(jump).toHaveBeenLastCalledWith(expect.stringContaining('Just in')))
  })

  it('stays in the summary for an activity that is no comment', async () => {
    render(inspector(activity('I_fake', 'mention')))
    await loaded()
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Summary')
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
