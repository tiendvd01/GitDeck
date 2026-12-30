import { createRef } from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBoard, fakePull } from '@/test/fixtures'
import { ProjectBoardView, type ProjectBoardState, type ProjectSelection } from './project-board'

vi.mock('@/api', () => ({ desktop: true, api: {} }))

const state: ProjectBoardState = {
  selection: { owner: 'acme', number: 1, title: 'Widgets roadmap', filter: '', layout: 'board' },
  board: fakeBoard, open: null, fields: null, loading: false, error: null, choose: vi.fn(), reload: vi.fn(), reloadOpen: vi.fn(), update: vi.fn(),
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

  it('dims the cards only while those of another filter load', () => {
    const board = (filter: string | null) => <ProjectBoardView state={{ ...state, loading: true, selection: { ...state.selection!, filter } }}
      filterRef={createRef()} selectedUrl={null} onPreview={() => {}} />
    const { rerender, container } = render(board(null))
    const dimmed = () => container.querySelector('.opacity-60') !== null
    expect(dimmed()).toBe(false)
    rerender(board(` ${fakeBoard.filter} `))
    expect(dimmed()).toBe(false)
    rerender(board('is:open'))
    expect(dimmed()).toBe(true)
  })

  it('has the whole title of a card as tooltip, and counts one matching item as one', () => {
    show(null, {}, { ...fakeBoard, cards: fakeBoard.cards.slice(0, 1) })
    const { title } = fakeBoard.cards[0]
    expect(screen.getByTitle(title)).toHaveTextContent(title)
    expect(screen.getByRole('status', { name: 'Matching project items' })).toHaveAttribute('title', '1 item')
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

  it('hides the Assignees panel, names the person who still narrows the board, and shows it again', async () => {
    const { user } = show()
    const slice = () => screen.queryByRole('complementary', { name: 'Filter by assignee' })
    await user.click(screen.getByRole('button', { name: 'Assignees', expanded: true }))
    expect(slice()).toBeNull()
    expect(screen.queryByRole('separator', { name: 'Resize assignees' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Assignees', expanded: false }))

    await user.click(within(slice()!).getByRole('button', { name: /^ann/ }))
    await user.click(screen.getByRole('button', { name: 'Assignees' }))
    expect(slice()).toBeNull()
    expect(screen.getByRole('button', { name: 'Assignees: ann' })).toHaveTextContent('ann')
    expect(screen.getByRole('button', { name: /Add the widget picker/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: /Widgets flicker/ })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Assignees: ann' }))
    await user.click(within(slice()!).getByRole('button', { name: /No assignees/ }))
    await user.click(screen.getByRole('button', { name: 'Assignees' }))
    expect(screen.getByRole('button', { name: 'Assignees: No assignees' })).toBeVisible()
    expect(screen.getByRole('button', { name: /Widgets flicker/ })).toBeVisible()
  })

  it('keeps the Assignees panel hidden after a restart, on the timeline too', async () => {
    const { user } = show()
    await user.click(screen.getByRole('button', { name: 'Assignees' }))
    cleanup()
    show(null, { layout: 'timeline' })
    expect(screen.getByRole('button', { name: 'Assignees', expanded: false })).toBeVisible()
    expect(screen.queryByRole('complementary', { name: 'Filter by assignee' })).toBeNull()
  })

  it('leaves room at the end of the board for the panel, only while it is open', () => {
    const view = (panelOpen: boolean) => <ProjectBoardView state={state} filterRef={createRef()} selectedUrl={fakePull.url} panelOpen={panelOpen} onPreview={() => {}} />
    const { rerender } = render(view(true))
    const board = screen.getByRole('region', { name: 'Widgets roadmap' })
    expect(board.className).toContain('pr-[calc(var(--panel-width)')
    rerender(view(false))
    expect(board.className).not.toContain('--panel-width')
  })

  it('opens at the selected card, or at today on the timeline, and then follows only an item opened in the panel', () => {
    const scrolled: string[] = []
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { scrolled.push(this.textContent!) })
    /** What came into view since the last look. */
    const moves = () => scrolled.splice(0)
    const view = (selectedUrl: string | null, panelOpen: boolean, layout: ProjectSelection['layout'] = 'board', board: ProjectBoardState['board'] = fakeBoard) =>
      <ProjectBoardView state={{ ...state, board, selection: { ...state.selection!, layout } }} filterRef={createRef()} selectedUrl={selectedUrl} panelOpen={panelOpen} onPreview={() => {}} />
    const card = [expect.stringContaining('Add the widget picker')]
    const today = ['']
    const { rerender } = render(view(null, false))
    // A filter shows the selected card again.
    rerender(view(fakePull.url, false))
    expect(moves()).toEqual([])
    rerender(view(fakePull.url, true))
    expect(moves()).toEqual(card)
    rerender(view(fakePull.url, false))
    expect(moves()).toEqual([])
    // To the timeline and back, also while the panel is still closing.
    for (const panelOpen of [false, true]) {
      rerender(view(fakePull.url, panelOpen, 'timeline'))
      expect(moves()).toEqual(today)
      rerender(view(fakePull.url, false, 'timeline'))
      expect(moves()).toEqual([])
      rerender(view(fakePull.url, false))
      expect(moves()).toEqual(card)
    }
    // On the timeline an item opened from the command palette comes into view as well: the label of its row, then its bar.
    rerender(view(null, false, 'timeline'))
    expect(moves()).toEqual(today)
    rerender(view(fakePull.url, true, 'timeline'))
    expect(moves()).toEqual([...card, ...card])
    cleanup()
    // From the inbox, with the project loaded earlier or only now, and the panel closed or open.
    for (const panelOpen of [false, true]) {
      render(view(fakePull.url, panelOpen))
      expect(moves()).toEqual(card)
      cleanup()
      const board = render(view(null, panelOpen, 'board', null))
      expect(moves()).toEqual([])
      board.rerender(view(fakePull.url, panelOpen))
      expect(moves()).toEqual(card)
      cleanup()
      const timeline = render(view(null, panelOpen, 'timeline', null))
      timeline.rerender(view(fakePull.url, panelOpen, 'timeline'))
      expect(moves()).toEqual(today)
      cleanup()
    }
    spy.mockRestore()
  })

  it.each([
    ['moves on to the start of a bar that begins under the item column', fakePull.url, 250, ['label nearest', 'bar nearest', 'bar start']],
    ['leaves a bar that begins beside the item column', fakePull.url, 268, ['label nearest', 'bar nearest']],
    ['shows only the row of an item without a bar', fakeBoard.cards[3].url, 0, ['label nearest']],
  ])('%s as an item opens on the timeline', (_name, url, left, moves) => {
    const scrolled: string[] = []
    // Only a bar has a label of its own; the row's label is its text.
    const isBar = (element: Element) => element.hasAttribute('aria-label')
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element, options) {
      scrolled.push(`${isBar(this) ? 'bar' : 'label'} ${(options as ScrollIntoViewOptions).inline}`)
    })
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { left, right: isBar(this) ? left + 100 : 260 } as DOMRect
    })
    const view = (selectedUrl: string | null) => <ProjectBoardView state={{ ...state, selection: { ...state.selection!, layout: 'timeline' } }}
      filterRef={createRef()} selectedUrl={selectedUrl} panelOpen={!!selectedUrl} onPreview={() => {}} />
    const { rerender } = render(view(null))
    scrolled.length = 0
    rerender(view(url))
    expect(scrolled).toEqual(moves)
    scroll.mockRestore()
    rect.mockRestore()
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
