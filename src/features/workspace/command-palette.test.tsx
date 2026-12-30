import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CommandPalette, type Command } from './command-palette'

const commands: Command[] = [
  { id: 'go-inbox', title: 'Go to Inbox', keys: '⌘1', run: () => {} },
  { id: 'go-board', title: 'Go to Board', keys: '⌘2', run: () => {} },
  { id: 'sync', title: 'Sync now', run: () => {} },
]

function open(list = commands) {
  const onRun = vi.fn()
  const onClose = vi.fn()
  render(<CommandPalette commands={list} onRun={onRun} onClose={onClose} />)
  const input = screen.getByRole('combobox', { name: 'Search commands' })
  const type = (value: string) => fireEvent.change(input, { target: { value } })
  const press = (key: string) => fireEvent.keyDown(input, { key })
  const titles = () => screen.queryAllByRole('option').map(option => option.firstChild?.textContent)
  return { onRun, onClose, input, type, press, titles }
}

describe('CommandPalette', () => {
  it('lists every command with its keys, the first one selected, and the search focused', () => {
    const { input, titles } = open()
    expect(input).toHaveFocus()
    expect(titles()).toEqual(['Go to Inbox', 'Go to Board', 'Sync now'])
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('option')[1]).toHaveTextContent('⌘2')
  })

  it('keeps the commands whose title has every typed word, in any case, and runs the first on Enter', () => {
    const { onRun, onClose, type, press, titles } = open()
    type('BOARD go')
    expect(titles()).toEqual(['Go to Board'])
    press('Enter')
    expect(onClose).toHaveBeenCalledOnce()
    expect(onRun).toHaveBeenCalledWith('go-board')
  })

  it('moves the selection with the arrow keys, wrapping at both ends', () => {
    const { onRun, type, press } = open()
    type('go to')
    press('ArrowDown')
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    press('ArrowDown')
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    press('ArrowUp')
    press('Enter')
    expect(onRun).toHaveBeenCalledWith('go-board')
  })

  describe('in sections', () => {
    const command = (id: string, title: string): Command => ({ id, title, run: () => {} })
    const every = [...commands, command('view-snoozed', 'Go to Snoozed'), command('saved-view-0', 'Go to Mine'), command('archive', 'Archive'),
      command('brand-new', 'Something new'), command('settings', 'Settings: Appearance'), command('close-item', 'Close issue')]
    const sections = () => screen.queryAllByRole('group').map(group => group.getAttribute('aria-label'))

    it('puts the commands of the selected item first, and the keys follow the order on screen', () => {
      const { onRun, press, titles } = open(every)
      expect(sections()).toEqual(['Selected item', 'Go to', 'App', 'Settings'])
      expect(titles()).toEqual(['Archive', 'Close issue', 'Go to Inbox', 'Go to Board', 'Go to Snoozed', 'Go to Mine', 'Sync now', 'Something new', 'Settings: Appearance'])
      expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
      press('ArrowDown')
      press('ArrowDown')
      press('Enter')
      expect(onRun).toHaveBeenCalledWith('go-inbox')
    })

    it('says the section once on screen, while each option keeps its whole title as its name', () => {
      open(every)
      expect(screen.getByText('Snoozed')).toHaveTextContent(/^Go to Snoozed$/)
      expect(screen.getByText('Go to', { selector: '.section-label' })).toHaveAttribute('aria-hidden', 'true')
      for (const title of ['Go to Snoozed', 'Settings: Appearance', 'Sync now']) expect(screen.getByRole('option', { name: title })).toBeInTheDocument()
    })

    it('has an icon for every command, also one it does not know', () => {
      open(every)
      for (const option of screen.getAllByRole('option')) expect(option.querySelector('svg')).not.toBeNull()
    })

    it('narrows across the sections and drops the empty ones', () => {
      const { type, titles } = open(every)
      type('ar')
      expect(titles()).toEqual(['Archive', 'Go to Board', 'Settings: Appearance'])
      type('settings')
      expect(titles()).toEqual(['Settings: Appearance'])
      expect(sections()).toEqual(['Settings'])
    })
  })

  it('runs the command that is clicked', () => {
    const { onRun } = open()
    fireEvent.click(screen.getByText('Sync now'))
    expect(onRun).toHaveBeenCalledWith('sync')
  })

  it('says so when nothing matches, and Enter does nothing', () => {
    const { onRun, onClose, type, press, titles } = open()
    type('zzz')
    expect(titles()).toEqual([])
    expect(screen.getByText('No matching commands')).toBeInTheDocument()
    press('ArrowDown')
    press('Enter')
    expect(onRun).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})
