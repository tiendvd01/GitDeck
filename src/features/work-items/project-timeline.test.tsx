import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ProjectCard } from '@/api'
import { fakeBoard, fakePull } from '@/test/fixtures'
import { dayOf, pickFields, placeCard, ProjectTimeline, timelineGroups } from './project-timeline'

const [picker, flicker, themes, docs] = fakeBoard.cards
const auto = pickFields(fakeBoard.fields)
const card = (id: string, number: number, values: Partial<ProjectCard>): ProjectCard => ({ ...flicker, id, number, ...values })

describe('timeline fields', () => {
  it('picks start, end, iteration and group by type and name', () => {
    expect(auto).toEqual({ start: 'Start date', end: 'Deadline', iteration: 'Sprint', group: 'Project' })
  })

  it('leaves a field empty when no name matches', () => {
    expect(pickFields({ ids: {}, dates: ['Reviewed on'], iterations: [], selects: [] })).toEqual({ start: null, end: null, iteration: null, group: null })
  })

  it('applies a saved choice while the project still has that field', () => {
    expect(pickFields(fakeBoard.fields, { group: 'Status', end: null, start: 'Target' }))
      .toEqual({ start: 'Start date', end: null, iteration: 'Sprint', group: 'Status' })
  })
})

describe('placing an item', () => {
  it('draws two dates as a bar, earlier date first', () => {
    expect(placeCard(picker, auto)).toEqual({ kind: 'bar', from: dayOf('2026-12-01'), to: dayOf('2026-12-05') })
    const reversed = card('R', 1, { dates: { 'Start date': '2026-12-10', Deadline: '2026-12-08' } })
    expect(placeCard(reversed, auto)).toEqual({ kind: 'bar', from: dayOf('2026-12-08'), to: dayOf('2026-12-10') })
  })

  it('draws one date as a marker, an iteration as its span, and nothing as unscheduled', () => {
    expect(placeCard(flicker, auto)).toEqual({ kind: 'marker', from: dayOf('2026-12-12'), to: dayOf('2026-12-12') })
    expect(placeCard(themes, auto)).toEqual({ kind: 'iteration', from: dayOf('2026-12-14'), to: dayOf('2026-12-25') })
    expect(placeCard(docs, auto)).toBeNull()
  })
})

describe('timeline groups', () => {
  const names = (result: ReturnType<typeof timelineGroups>) => result.groups.map(group => [group.name, group.rows.map(row => row.card.id)])

  it('groups by option order, hides empty groups and puts items without a value last', () => {
    const early = card('E', 3, { dates: { Deadline: '2026-11-01' }, options: { Project: 'gadgets' } })
    const tie = card('T', 2, { dates: { Deadline: '2026-11-01' }, options: { Project: 'gadgets' } })
    const loose = card('L', 5, { dates: { Deadline: '2026-11-01' }, options: {} })
    const selects = [{ name: 'Project', options: [{ id: 'unused', name: 'Unused', color: 'RED' as const }, ...fakeBoard.fields.selects[1].options] }]
    const result = timelineGroups([...fakeBoard.cards, early, tie, loose], auto, selects)
    expect(names(result)).toEqual([['Widgets', ['PI_1', 'PI_3']], ['Gadgets', ['T', 'E', 'PI_2']], ['No Project', ['L']]])
    expect(result.unscheduled.map(item => item.id)).toEqual(['PI_4'])
  })

  it('keeps one group without a group field', () => {
    expect(names(timelineGroups(fakeBoard.cards, { ...auto, group: null }, fakeBoard.fields.selects))).toEqual([['Scheduled', ['PI_1', 'PI_2', 'PI_3']]])
  })
})

describe('timeline view', () => {
  function show(selectedUrl: string | null = null, board = fakeBoard, now = new Date(2026, 11, 10)) {
    const onPreview = vi.fn()
    render(<ProjectTimeline board={board} cards={board.cards} fields={auto} selectedUrl={selectedUrl} onPreview={onPreview} now={now} />)
    return { user: userEvent.setup(), onPreview }
  }

  it('opens an item from its bar or marker, never a draft', async () => {
    const { user, onPreview } = show()
    await user.click(screen.getByRole('button', { name: /^#7 Widgets flicker,/ }))
    expect(onPreview).toHaveBeenCalledWith(flicker)
    await user.click(screen.getByRole('button', { name: /^#42 Add the widget picker,/ }))
    expect(onPreview).toHaveBeenCalledWith(picker)
    expect(screen.getByRole('button', { name: /^Think about themes, from its iteration/ })).toBeDisabled()
  })

  it('shows project status and assignees on scheduled and unscheduled rows', () => {
    show(null, {
      ...fakeBoard,
      columns: [...fakeBoard.columns, { id: 'review', name: 'Ready for Review', color: 'PURPLE' }],
      cards: [{ ...picker, column: 'review', options: { ...picker.options, Status: 'review' }, assignees: ['ann', 'bob'] }, flicker, themes, docs],
    })

    const widgets = within(screen.getByRole('region', { name: 'Widgets' }))
    const reviewRow = within(widgets.getByRole('button', { name: /Add the widget picker.*Ready for Review/ }))
    expect(reviewRow.getByText('@ann, @bob')).toBeVisible()
    expect(reviewRow.getByText('Ready for Review')).toBeVisible()

    const openRow = within(screen.getByRole('button', { name: /Widgets flicker.*In Progress/ }))
    expect(openRow.getByText('Unassigned')).toBeVisible()

    const unscheduled = within(screen.getByRole('region', { name: 'Not scheduled' }))
    expect(unscheduled.getByText('No status')).toBeVisible()
    expect(unscheduled.getByText('@ann')).toBeVisible()
  })

  it('keeps the item number inside each mark and hides the title on short bars', () => {
    const oneDay = card('S', 12345, { title: 'One-day task', dates: { 'Start date': '2026-12-08', Deadline: '2026-12-08' } })
    show(null, { ...fakeBoard, cards: [...fakeBoard.cards, oneDay] })

    const longBar = screen.getByRole('button', { name: /^#42 Add the widget picker,/ })
    expect(longBar.firstElementChild).toHaveTextContent('#42')
    expect(within(longBar).getByText(picker.title)).toBeVisible()

    const shortBar = screen.getByRole<HTMLButtonElement>('button', { name: /^#12345 One-day task,/ })
    expect(shortBar).toHaveStyle({ width: '22px' })
    expect(shortBar.style.minWidth).toBe('calc(6ch + 14px)')
    expect(shortBar).toHaveTextContent(/^#12345$/)
    expect(shortBar.firstElementChild).not.toHaveClass('absolute')
    expect(shortBar).toHaveAttribute('title', expect.stringContaining(oneDay.title))
    const marker = screen.getByRole('button', { name: /^#7 Widgets flicker,/ })
    expect(marker).toHaveTextContent(/^#7$/)
    expect(marker.firstElementChild).not.toHaveClass('absolute')
  })

  it('keeps the today line and each mark clear of the item column and the axis as they scroll into view', () => {
    show()
    const { style } = screen.getByTestId('today')
    expect(style.scrollMarginLeft).toBe('var(--timeline-label-width, 260px)')
    expect(style.scrollMarginTop).toBe('57px')
    for (const name of [/^#42 Add the widget picker,/, /^#7 Widgets flicker,/, /^Think about themes, from its iteration/]) {
      const mark = screen.getByRole('button', { name })
      expect(mark.style.scrollMarginLeft).toBe('calc(var(--timeline-label-width, 260px) + 8px)')
      expect(mark.style.scrollMarginTop).toBe('57px')
    }
    expect(screen.getByRole('button', { name: /Write the docs/ }).style.scrollMarginTop).toBe('57px')
  })

  it('names today on the axis, in place of the date of a Monday next to it', () => {
    show(null, fakeBoard, new Date(2026, 11, 8))
    expect(screen.getByText('Today 8')).toBeInTheDocument()
    expect(screen.queryByText('7')).toBeNull()
    expect(screen.getByText('14')).toBeInTheDocument()
  })

  it('names each month, but not one that the axis cuts to a few days', () => {
    const month = (day: string) => new Date(day).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
    // The axis starts on the Monday a week before the first item: 23 November, then the 30th.
    show()
    expect(screen.getByText(month('2026-11-23'))).toBeInTheDocument()
    cleanup()
    show(null, { ...fakeBoard, cards: [card('N', 3, { dates: { 'Start date': '2026-12-07', Deadline: '2026-12-09' } })] })
    expect(screen.queryByText(month('2026-11-30'))).toBeNull()
    expect(screen.getByText(month('2026-12-01'))).toBeInTheDocument()
  })

  it('marks the item the preview shows', () => {
    show(fakePull.url)
    expect(screen.getByRole('button', { name: /^#42 Add the widget picker,/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /^#7 Widgets flicker,/ })).not.toHaveAttribute('aria-current')
    // The label of its row: all its text in the foreground color, which reads on the selection fill.
    const label = screen.getByRole('button', { name: /Add the widget picker.*Todo/ })
    expect(label).toHaveAttribute('aria-current', 'true')
    expect(within(label).getByText('#42')).toHaveClass('group-aria-[current=true]:text-foreground')
    expect(within(label).getByText('Todo').parentElement).toHaveClass('group-aria-[current=true]:text-foreground')
  })

  it('shows groups with counts, iterations and the unscheduled items', () => {
    show()
    const widgets = screen.getByRole('region', { name: 'Widgets' })
    expect(within(widgets).getByRole('heading')).toHaveTextContent('Widgets2')
    expect(screen.getByText('Sprint 1')).toBeInTheDocument()
    expect(screen.getByText('Sprint 2')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Not scheduled' })).getByText('Write the docs')).toBeInTheDocument()
  })

  it('explains when the project has nothing to schedule by', () => {
    show(null, { ...fakeBoard, fields: { ids: {}, dates: [], iterations: [], selects: fakeBoard.fields.selects } })
    expect(screen.getByText(/no date or iteration field/)).toBeInTheDocument()
  })
})
