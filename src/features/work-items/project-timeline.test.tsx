import { render, screen, within } from '@testing-library/react'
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
    expect(pickFields({ dates: ['Reviewed on'], iterations: [], selects: [] })).toEqual({ start: null, end: null, iteration: null, group: null })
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
  function show(selectedUrl: string | null = null, board = fakeBoard) {
    const onPreview = vi.fn()
    render(<ProjectTimeline board={board} cards={board.cards} fields={auto} selectedUrl={selectedUrl} onPreview={onPreview} now={new Date(2026, 11, 10)} />)
    return { user: userEvent.setup(), onPreview }
  }

  it('opens an item from its bar or marker, never a draft', async () => {
    const { user, onPreview } = show()
    await user.click(screen.getByRole('button', { name: /^Widgets flicker,/ }))
    expect(onPreview).toHaveBeenCalledWith(flicker)
    await user.click(screen.getByRole('button', { name: /^Add the widget picker,/ }))
    expect(onPreview).toHaveBeenCalledWith(picker)
    expect(screen.getByRole('button', { name: /^Think about themes, from its iteration/ })).toBeDisabled()
  })

  it('marks the item the preview shows', () => {
    show(fakePull.url)
    expect(screen.getByRole('button', { name: /^Add the widget picker,/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /^Widgets flicker,/ })).not.toHaveAttribute('aria-current')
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
    show(null, { ...fakeBoard, fields: { dates: [], iterations: [], selects: fakeBoard.fields.selects } })
    expect(screen.getByText(/no date or iteration field/)).toBeInTheDocument()
  })
})
