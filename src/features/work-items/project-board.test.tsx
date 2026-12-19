import { createRef } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBoard, fakePull } from '@/test/fixtures'
import { ProjectBoardView, type ProjectBoardState, type ProjectSelection } from './project-board'

vi.mock('@/api', () => ({ desktop: true, api: {} }))

const state: ProjectBoardState = {
  selection: { owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '', layout: 'board' },
  board: fakeBoard, loading: false, error: null, choose: vi.fn(), reload: vi.fn(),
}

function show(selectedUrl: string | null = null, selection: Partial<ProjectSelection> = {}, board = fakeBoard) {
  const onPreview = vi.fn()
  const choose = vi.fn()
  render(<ProjectBoardView state={{ ...state, board, choose, selection: { ...state.selection!, ...selection } }} filterRef={createRef()} selectedUrl={selectedUrl} onPreview={onPreview} />)
  return { user: userEvent.setup(), onPreview, choose }
}

beforeEach(() => localStorage.clear())

describe('project board', () => {
  it.each(['board', 'timeline'] as const)('completes and applies a negated status on the %s', async layout => {
    const { user, choose } = show(null, { layout })
    const input = screen.getByRole('combobox', { name: 'Filter project items' })
    await user.type(input, '-sta')
    expect(screen.getByRole('option', { name: 'Status' })).toBeInTheDocument()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(input).toHaveValue('-status:')
    expect(choose).not.toHaveBeenCalled()

    await user.type(input, 'in')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(input).toHaveValue('-status:"In Progress" ')
    expect(choose).not.toHaveBeenCalled()

    await user.keyboard('{Enter}')
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ layout, filter: '-status:"In Progress"' }))
    expect(input).toHaveValue('-status:"In Progress"')
  })

  it('replaces the value at the cursor and preserves other filters', async () => {
    const filter = 'label:bug,needs repo:acme/widgets'
    const board = { ...fakeBoard, cards: [{ ...fakeBoard.cards[0], labels: ['bug', 'needs, review'] }] }
    const { user, choose } = show(null, { filter }, board)
    const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Filter project items' })
    await user.click(input)
    input.setSelectionRange(filter.indexOf(' repo:'), filter.indexOf(' repo:'))
    await user.keyboard('{ArrowLeft}')
    await user.click(screen.getByRole('option', { name: 'needs, review' }))
    expect(input).toHaveValue('label:bug,"needs, review" repo:acme/widgets')
    expect(input).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ filter: 'label:bug,"needs, review" repo:acme/widgets' }))
  })

  it('dismisses suggestions before discarding a draft, and can clear the applied filter', async () => {
    const { user, choose } = show(null, { filter: 'is:open' })
    const input = screen.getByRole('combobox', { name: 'Filter project items' })
    await user.type(input, ' assignee:')
    expect(screen.getByRole('option', { name: 'ann' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveValue('is:open assignee:')
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('is:open')
    expect(choose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Clear project filter' }))
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ filter: '' }))
  })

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

  it('truncates a long repository name independently of the issue number', () => {
    const repoName = 'repository-with-a-long-name'
    const issue = { ...fakeBoard.cards[1], repo: `acme/${repoName}`, number: 1671, assignees: ['ann', 'bob', 'cy'] }
    show(null, {}, { ...fakeBoard, cards: [issue] })

    const card = within(screen.getByRole('button', { name: /Widgets flicker/ }))
    expect(card.getByText(repoName)).toHaveClass('truncate')
    expect(card.getByText('#1671')).toHaveClass('shrink-0', 'whitespace-nowrap')
  })

  it('marks the card the preview shows', () => {
    show(fakePull.url)
    expect(screen.getByRole('button', { name: /Add the widget picker/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /Widgets flicker/ })).not.toHaveAttribute('aria-current')
  })

  it('narrows the timeline to the person chosen under Assignees', async () => {
    const { user } = show(null, { layout: 'timeline' })
    expect(screen.getByRole('button', { name: /^#7 Widgets flicker,/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^ann/ }))
    expect(screen.queryByRole('button', { name: /^#7 Widgets flicker,/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^#42 Add the widget picker,/ })).toBeInTheDocument()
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
