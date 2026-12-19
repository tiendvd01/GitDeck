import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBoard, fakePull } from '@/test/fixtures'
import { ProjectBoardView, type ProjectBoardState, type ProjectSelection } from './project-board'

vi.mock('@/api', () => ({ desktop: true, api: {} }))

const state: ProjectBoardState = {
  selection: { owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '', layout: 'board' },
  board: fakeBoard, loading: false, error: null, choose: vi.fn(), reload: vi.fn(),
}

function show(selectedUrl: string | null = null, selection: Partial<ProjectSelection> = {}) {
  const onPreview = vi.fn()
  const choose = vi.fn()
  render(<ProjectBoardView state={{ ...state, choose, selection: { ...state.selection!, ...selection } }} filterRef={createRef()} selectedUrl={selectedUrl} onPreview={onPreview} />)
  return { user: userEvent.setup(), onPreview, choose }
}

beforeEach(() => localStorage.clear())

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

  it('narrows the timeline to the person chosen under Assignees', async () => {
    const { user } = show(null, { layout: 'timeline' })
    expect(screen.getByRole('button', { name: /^Widgets flicker,/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^ann/ }))
    expect(screen.queryByRole('button', { name: /^Widgets flicker,/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Add the widget picker,/ })).toBeInTheDocument()
  })

  it('remembers the timeline fields for each project', async () => {
    const { user } = show(null, { layout: 'timeline' })
    expect(screen.getByRole('region', { name: 'Widgets' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fields' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Group by' }), 'Status')
    expect(JSON.parse(localStorage.getItem('gitdeck.timeline-fields')!)).toEqual({ 'acme/1': { group: 'Status' } })
    expect(screen.getByRole('region', { name: 'Todo' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Widgets' })).not.toBeInTheDocument()
  })

  it('resizes the timeline\'s item column from its edge, within its limits, and keeps the width', async () => {
    const { user } = show(null, { layout: 'timeline' })
    const edge = screen.getByRole('separator', { name: 'Resize item column' })
    expect(edge).toHaveAttribute('aria-valuenow', '260')
    edge.focus()
    await user.keyboard('{ArrowRight}')
    expect(edge).toHaveAttribute('aria-valuenow', '276')
    expect(document.documentElement.style.getPropertyValue('--timeline-label-width')).toBe('276px')
    expect(localStorage.getItem('gitdeck.timeline-label-width')).toBe('276')
    await user.keyboard('{Home}')
    expect(edge).toHaveAttribute('aria-valuenow', '160')
    await user.keyboard('{ArrowLeft}')
    expect(edge).toHaveAttribute('aria-valuenow', '160')
    await user.keyboard('{End}')
    expect(edge).toHaveAttribute('aria-valuenow', '560')
    await user.dblClick(edge)
    expect(edge).toHaveAttribute('aria-valuenow', '260')
  })

  it('opens the timeline with the item column and Assignees widths saved earlier', () => {
    localStorage.setItem('gitdeck.timeline-label-width', '400')
    localStorage.setItem('gitdeck.assignees-width', '300')
    show(null, { layout: 'timeline' })
    expect(screen.getByRole('separator', { name: 'Resize item column' })).toHaveAttribute('aria-valuenow', '400')
    expect(screen.getByRole('separator', { name: 'Resize assignees' })).toHaveAttribute('aria-valuenow', '300')
  })

  it('resizes the Assignees panel on the board, where the item column has no edge', async () => {
    const { user } = show()
    expect(screen.queryByRole('separator', { name: 'Resize item column' })).toBeNull()
    const edge = screen.getByRole('separator', { name: 'Resize assignees' })
    edge.focus()
    await user.keyboard('{ArrowRight}')
    expect(edge).toHaveAttribute('aria-valuenow', '236')
    expect(localStorage.getItem('gitdeck.assignees-width')).toBe('236')
  })
})
