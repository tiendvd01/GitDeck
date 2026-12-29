import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemDetails, PullFilePatch, WorkItem } from '@/api'
import { fakePull, subjectOf } from '@/test/fixtures'
import { Inspector } from './inspector'
import { describe as describeItem } from './triage'

// Every GitHub call is a fake: no test reaches the network or a real pull request.
const api = vi.hoisted(() => ({ itemDetails: vi.fn(), pullFiles: vi.fn() }))
vi.mock('@/api', () => ({ desktop: true, api }))
// Shiki is checked in highlight.test.ts; here `b` is a keyword, to see the colors drawn.
vi.mock('@/features/repositories/highlight', () => ({
  tokenLines: async (text: string) => text.split('\n').map(line =>
    line.startsWith('b') ? [{ text: 'b', color: 'var(--token-keyword)' }, { text: line.slice(1) }] : [{ text: line }]),
}))

const patch = '@@ -10,2 +10,2 @@\n a = 1\n-b = 2\n+b = 3'
const big = '@@ -1,0 +1,800 @@\n' + Array.from({ length: 800 }, (_, index) => `+line ${index}`).join('\n')
const onOpenLink = vi.fn<(url: string) => void>()

/** Shows a fake pull request on its Code tab. Each test uses its own `updatedAt`, so no test reads another's patches. */
async function showCode(updatedAt: string) {
  const details: ItemDetails = { ...fakePull, updatedAt }
  api.itemDetails.mockResolvedValue(details)
  const item: WorkItem = {
    id: 1, repositoryId: 1, kind: 'pull_request', number: details.number, title: 'Add the widget picker', body: '', state: 'draft', author: 'ann',
    labels: [], assignees: [], url: details.url, updatedAt, baseRef: 'main', baseSha: null, headSha: null, requestedReviewers: [], reviewDecision: null, checks: null, filterMetadata: null,
  }
  const preview = (row: WorkItem) => <Inspector subject={subjectOf(details)} info={describeItem(row, undefined, undefined, 'ann', updatedAt)} snoozeOpen={false} onSnoozeOpenChange={() => {}}
    onTriage={() => {}} onOpenLink={onOpenLink} onNotice={() => {}} onClose={() => {}} onToggleExpand={() => {}} />
  const app = render(preview(item))
  const user = userEvent.setup()
  await user.click(await screen.findByRole('tab', { name: 'Code' }))
  const file = (name: RegExp) => within(screen.getByRole('list', { name: 'Changed files' })).getByRole('button', { name })
  /** A sync changes the row, so the details are read again. */
  const sync = () => app.rerender(preview({ ...item, checks: 'success' }))
  return { user, file, sync }
}

const changes = (path: string) => screen.queryByRole('table', { name: `Changes in ${path}` })
const rowText = (path: string) => within(changes(path)!).getAllByRole<HTMLTableRowElement>('row').map(row => [...row.cells].map(cell => cell.textContent))

beforeEach(() => {
  vi.clearAllMocks()
  // fakePull lists src/picker.tsx, src/app.tsx and README.md.
  api.pullFiles.mockResolvedValue([{ path: 'src/app.tsx', patch }, { path: 'src/picker.tsx', patch: big }, { path: 'README.md', patch: null }])
})

describe('the Code tab', () => {
  it('shows each file\'s changes under it as a unified diff, without opening the browser', async () => {
    const { file } = await showCode('2026-02-01T00:00:00Z')
    await waitFor(() => expect(changes('src/app.tsx')).toBeInTheDocument())
    expect(rowText('src/app.tsx')).toEqual([
      ['', '', '@@ -10,2 +10,2 @@'],
      ['10', '10', ' a = 1'],
      ['11', '', '-b = 2'],
      ['', '11', '+b = 3'],
    ])
    expect(file(/src\/app\.tsx/)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.pullFiles).toHaveBeenCalledWith(fakePull.url)
    expect(onOpenLink).not.toHaveBeenCalled()
  })

  it('colors code with the theme\'s code colors', async () => {
    await showCode('2026-02-02T00:00:00Z')
    await waitFor(() => expect(changes('src/app.tsx')!.querySelectorAll('[style*="var(--token-keyword)"]')).toHaveLength(2))
    expect(changes('src/app.tsx')!.querySelector('[style*="var(--token-keyword)"]')).toHaveTextContent(/^b$/)
  })

  it('folds and unfolds a file, and starts a large one folded', async () => {
    const { user, file } = await showCode('2026-02-03T00:00:00Z')
    await waitFor(() => expect(changes('src/app.tsx')).toBeInTheDocument())
    expect(file(/src\/picker\.tsx/)).toHaveAttribute('aria-expanded', 'false')
    expect(changes('src/picker.tsx')).toBeNull()

    await user.click(file(/src\/app\.tsx/))
    expect(changes('src/app.tsx')).toBeNull()
    expect(file(/src\/app\.tsx/)).toHaveAttribute('aria-expanded', 'false')
    await user.click(file(/src\/app\.tsx/))
    await user.click(file(/src\/picker\.tsx/))
    expect(changes('src/app.tsx')).toBeInTheDocument()
    expect(within(changes('src/picker.tsx')!).getAllByRole('row')).toHaveLength(801)
    expect(api.pullFiles).toHaveBeenCalledTimes(1)
  })

  it('reads the patches once while switching tabs', async () => {
    const { user } = await showCode('2026-02-04T00:00:00Z')
    await waitFor(() => expect(changes('src/app.tsx')).toBeInTheDocument())
    await user.click(screen.getByRole('tab', { name: 'Summary' }))
    await user.click(screen.getByRole('tab', { name: 'Code' }))
    await waitFor(() => expect(changes('src/app.tsx')).toBeInTheDocument())
    expect(api.pullFiles).toHaveBeenCalledTimes(1)
  })

  it('keeps the changes shown while they are read again after an update', async () => {
    const { sync } = await showCode('2026-02-07T00:00:00Z')
    await waitFor(() => expect(changes('src/app.tsx')).toBeInTheDocument())
    const shown = changes('src/app.tsx')
    let answer!: (files: PullFilePatch[]) => void
    api.pullFiles.mockImplementationOnce(() => new Promise<PullFilePatch[]>(resolve => { answer = resolve }))
    const files = [...fakePull.pull!.files, { path: 'src/new.tsx', additions: 1, deletions: 0, changeType: 'added' }]
    api.itemDetails.mockResolvedValue({ ...fakePull, updatedAt: '2026-02-08T00:00:00Z', pull: { ...fakePull.pull!, files } })
    sync()
    expect(await screen.findByText('src/new.tsx')).toBeVisible()
    expect(changes('src/app.tsx')).toBe(shown)
    expect(screen.queryByText('Reading changes…')).toBeNull()
    // README.md had no patch; whether the new file has one is not known yet.
    expect(screen.getAllByText(/GitHub has no text diff for this file/)).toHaveLength(1)

    await act(async () => answer([{ path: 'src/app.tsx', patch: patch.replace('+b = 3', '+b = 4') }, { path: 'src/new.tsx', patch }]))
    expect(rowText('src/app.tsx').at(-1)).toEqual(['', '11', '+b = 4'])
    expect(changes('src/new.tsx')).toBeVisible()
  })

  it('explains a file that GitHub sends no text diff for', async () => {
    await showCode('2026-02-05T00:00:00Z')
    expect(await screen.findByText(/GitHub has no text diff for this file/)).toBeInTheDocument()
    expect(changes('README.md')).toBeNull()
  })

  it('keeps the files listed on a failed read, and tries again on request', async () => {
    api.pullFiles.mockRejectedValueOnce('Could not reach GitHub. Check your connection, then try again.')
    const { user } = await showCode('2026-02-06T00:00:00Z')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach GitHub.')
    expect(within(screen.getByRole('list', { name: 'Changed files' })).getAllByRole('listitem')).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(changes('src/app.tsx')).toBeInTheDocument())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(api.pullFiles).toHaveBeenCalledTimes(2)
  })
})
