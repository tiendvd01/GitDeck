import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileDiff, GitChange, GitStatus } from '@/api'
import { GitStatusPanel } from './git-status'

// A fake checkout: nothing here reads a real repository.
const api = vi.hoisted(() => ({ gitFileDiff: vi.fn() }))
vi.mock('@/api', () => ({ api }))
// CodeMirror needs a real layout; the diff itself is checked by hand.
vi.mock('./change-diff', () => ({
  default: ({ original, modified }: { original: string; modified: string }) => <pre data-testid="diff">{JSON.stringify([original, modified])}</pre>,
}))

const change: GitChange = { path: 'src/app.tsx', oldPath: null, area: 'unstaged', kind: 'modified' }
const status: GitStatus = {
  repositoryId: 7, path: '/fake/widgets', head: 'abc1234', branch: 'main', upstream: null, upstreamConfigured: false, ahead: 0, behind: 0,
  operation: null, staged: 0, unstaged: 1, untracked: 0, conflicted: 0, added: 1, removed: 1, changes: [change], hitLimit: false, error: null,
  checkedAt: '2026-01-01T00:00:00Z',
}
const text = (original: string, modified: string): FileDiff => ({ original, modified, unavailable: null })

async function openFile() {
  render(<GitStatusPanel status={status} checking={false} onRefresh={() => {}} />)
  const file = screen.getByRole('button', { name: /src\/app\.tsx/ })
  await userEvent.click(file)
  return file
}

beforeEach(() => vi.clearAllMocks())

it('counts one commit and one change as one', () => {
  render(<GitStatusPanel status={{ ...status, upstream: 'origin/main', ahead: 1, behind: 2 }} checking={false} onRefresh={() => {}} />)
  expect(screen.getByLabelText('1 commit ahead')).toBeVisible()
  expect(screen.getByLabelText('2 commits behind')).toBeVisible()
  expect(screen.getByText('Show 1 change')).toBeVisible()
})

describe('opening a changed file', () => {
  it('reads that change and shows both versions under the file path', async () => {
    api.gitFileDiff.mockResolvedValue(text('one\r\ntwo', 'one\nthree'))
    await openFile()
    expect(api.gitFileDiff).toHaveBeenCalledWith(7, change)
    expect(screen.getByRole('dialog', { name: 'src/app.tsx' })).toBeInTheDocument()
    expect(await screen.findByTestId('diff')).toHaveTextContent(JSON.stringify(['one\ntwo', 'one\nthree']))
  })

  it.each([
    ['a binary file', { original: '', modified: '', unavailable: 'binary' }, 'Binary file. GitDeck shows changes for text files only.'],
    ['a file over the size limit', { original: '', modified: '', unavailable: 'too-large' }, 'This file is larger than 1 MB. Open it in your editor to see the changes.'],
    ['versions that differ only in line ends', text('same\r\n', 'same\n'), 'No differences.'],
  ])('explains %s instead of showing a diff', async (_name, diff, message) => {
    api.gitFileDiff.mockResolvedValue(diff)
    await openFile()
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByTestId('diff')).toBeNull()
  })

  it('shows why the change could not be read', async () => {
    api.gitFileDiff.mockRejectedValue('This folder is no longer a Git checkout. Link the checkout again.')
    await openFile()
    expect(await screen.findByRole('alert')).toHaveTextContent('This folder is no longer a Git checkout.')
  })

  it('closes on Esc and returns the focus to the file', async () => {
    api.gitFileDiff.mockResolvedValue(text('one', 'two'))
    const file = await openFile()
    await screen.findByTestId('diff')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(file).toHaveFocus()
  })
})
