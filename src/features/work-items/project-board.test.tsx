import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeBoard, fakePull } from '@/test/fixtures'
import { ProjectBoardView, type ProjectBoardState } from './project-board'

vi.mock('@/api', () => ({ desktop: true, api: {} }))

const state: ProjectBoardState = {
  selection: { owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '' },
  board: fakeBoard, loading: false, error: null, choose: vi.fn(), reload: vi.fn(),
}

function show(selectedUrl: string | null = null) {
  const onPreview = vi.fn()
  render(<ProjectBoardView state={state} filterRef={createRef()} selectedUrl={selectedUrl} onPreview={onPreview} />)
  return { user: userEvent.setup(), onPreview }
}

describe('project board', () => {
  it('opens every issue and pull request card in the preview, never straight on GitHub', async () => {
    const { user, onPreview } = show()
    await user.click(screen.getByRole('button', { name: /Widgets flicker/ }))
    expect(onPreview).toHaveBeenCalledWith(fakeBoard.cards[1])
    await user.click(screen.getByRole('button', { name: /Add the widget picker/ }))
    expect(onPreview).toHaveBeenCalledWith(fakeBoard.cards[0])
  })

  it('keeps draft issues closed: they have no page', () => {
    show()
    expect(screen.getByRole('button', { name: /Think about themes/ })).toBeDisabled()
  })

  it('marks the card the preview shows', () => {
    show(fakePull.url)
    expect(screen.getByRole('button', { name: /Add the widget picker/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /Widgets flicker/ })).not.toHaveAttribute('aria-current')
  })
})
