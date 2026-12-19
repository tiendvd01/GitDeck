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

  it('switches to the timeline keeping the filter', async () => {
    const { user, choose } = show(null, { filter: '-status:Done' })
    await user.click(screen.getByRole('radio', { name: 'Timeline' }))
    expect(choose).toHaveBeenCalledWith({ ...state.selection, filter: '-status:Done', layout: 'timeline' })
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
})
