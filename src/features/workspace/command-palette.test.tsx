import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CommandPalette, type Command } from './command-palette'

const commands: Command[] = [
  { id: 'go-inbox', title: 'Go to Inbox', keys: '⌘1', run: () => {} },
  { id: 'go-board', title: 'Go to Board', keys: '⌘2', run: () => {} },
  { id: 'sync', title: 'Sync now', run: () => {} },
]

function open() {
  const onRun = vi.fn()
  const onClose = vi.fn()
  render(<CommandPalette commands={commands} onRun={onRun} onClose={onClose} />)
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
