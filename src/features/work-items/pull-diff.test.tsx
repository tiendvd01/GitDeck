import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemDetails } from '@/api'
import { emptyDashboard, fakePull, subjectOf } from '@/test/fixtures'
import { Inspector } from './inspector'

// Every GitHub call is a fake: no test reaches the network or a real pull request.
const api = vi.hoisted(() => ({ itemDetails: vi.fn(), pullFiles: vi.fn() }))
vi.mock('@/api', () => ({ desktop: true, api }))
// CodeMirror needs a real layout; change-diff.test.tsx checks the view itself.
vi.mock('@/features/repositories/change-diff', () => ({
  default: (props: { original: string; modified: string; lines?: unknown }) => <pre data-testid="diff">{JSON.stringify(props)}</pre>,
}))

const patch = '@@ -10,2 +10,2 @@\n a = 1\n-b = 2\n+b = 3'
const onOpenLink = vi.fn<(url: string) => void>()

/** Shows a fake pull request on its Code tab. Each test uses its own `updatedAt`, so no test reads another's patches. */
async function showCode(updatedAt: string) {
  const details: ItemDetails = { ...fakePull, updatedAt }
  api.itemDetails.mockResolvedValue(details)
  render(<Inspector subject={subjectOf(details)} data={emptyDashboard} pending={false} snoozeOpen={false} onSnoozeOpenChange={() => {}}
    onTriage={() => {}} onLaunch={() => {}} onOpenLink={onOpenLink} onNotice={() => {}} onClose={() => {}} onToggleExpand={() => {}} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('tab', { name: 'Code' }))
  const file = (name: RegExp) => within(screen.getByRole('list', { name: 'Changed files' })).getByRole('button', { name })
  return { user, file }
}

beforeEach(() => {
  vi.clearAllMocks()
  api.pullFiles.mockResolvedValue([{ path: 'src/app.tsx', patch }, { path: 'src/picker.tsx', patch: '@@ -0,0 +1 @@\n+new' }, { path: 'README.md', patch: null }])
})

describe('a file of the Code tab', () => {
  it('opens its changes in the app, not in the browser', async () => {
    const { user, file } = await showCode('2026-02-01T00:00:00Z')
    await user.click(file(/src\/app\.tsx/))
    expect(screen.getByRole('dialog', { name: 'src/app.tsx' })).toBeInTheDocument()
    expect(JSON.parse((await screen.findByTestId('diff')).textContent!)).toEqual({
      path: 'src/app.tsx', original: 'a = 1\nb = 2', modified: 'a = 1\nb = 3', lines: { original: [10, 11], modified: [10, 11] },
    })
    expect(api.pullFiles).toHaveBeenCalledWith(fakePull.url)
    expect(onOpenLink).not.toHaveBeenCalled()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(file(/src\/app\.tsx/)).toHaveFocus()
  })

  it('reads the patches once for all the files of a pull request', async () => {
    const { user, file } = await showCode('2026-02-02T00:00:00Z')
    await user.click(file(/src\/app\.tsx/))
    await screen.findByTestId('diff')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(file(/src\/picker\.tsx/))
    expect(await screen.findByTestId('diff')).toHaveTextContent('"modified":"new"')
    expect(api.pullFiles).toHaveBeenCalledTimes(1)
  })

  it('explains a file that GitHub sends no text diff for', async () => {
    const { user, file } = await showCode('2026-02-03T00:00:00Z')
    await user.click(file(/README\.md/))
    expect(await screen.findByText(/GitHub has no text diff for this file/)).toBeInTheDocument()
    expect(screen.queryByTestId('diff')).toBeNull()
  })

  it('shows a failed read and asks GitHub again the next time', async () => {
    api.pullFiles.mockRejectedValueOnce('Could not reach GitHub. Check your connection, then try again.')
    const { user, file } = await showCode('2026-02-04T00:00:00Z')
    await user.click(file(/src\/app\.tsx/))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach GitHub.')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(file(/src\/app\.tsx/))
    expect(await screen.findByTestId('diff')).toBeInTheDocument()
    expect(api.pullFiles).toHaveBeenCalledTimes(2)
  })
})
