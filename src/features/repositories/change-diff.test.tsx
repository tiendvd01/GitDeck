import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ChangeDiff from './change-diff'

// jsdom has no layout, so this checks what CodeMirror puts in the document, not how it looks.
describe('ChangeDiff', () => {
  it('shows both versions, marks the changed line and colors the code', async () => {
    const { container, unmount } = render(<ChangeDiff path="a.ts" original={'const a = 1\nconst b = 2\n'} modified={'const a = 1\nconst b = 3\n'} />)
    const [left, right] = container.querySelectorAll('.cm-content')
    expect(left).toHaveTextContent('const b = 2')
    expect(right).toHaveTextContent('const b = 3')
    expect(right.querySelector('.cm-changedLine')).toHaveTextContent('const b = 3')
    expect(right).toHaveAttribute('contenteditable', 'false')
    expect(screen.getByRole('group', { name: 'Changes in a.ts' })).toBeInTheDocument()

    await waitFor(() => expect(right.querySelector('[style*="color"]')).toHaveTextContent('const'))
    unmount()
    expect(container.querySelector('.cm-mergeView')).toBeNull()
  })

  it('numbers the rows of partial text with the file line numbers', () => {
    const { container } = render(<ChangeDiff path="notes.xyz" original={'a\n\nz'} modified={'b\n\nz'}
      lines={{ original: [10, null, 200], modified: [10, null, 201] }} />)
    const [left, right] = [...container.querySelectorAll('.cm-lineNumbers')].map(gutter =>
      [...gutter.querySelectorAll('.cm-gutterElement')].slice(1).map(element => element.textContent))
    expect(left).toEqual(['10', '⋯', '200'])
    expect(right).toEqual(['10', '⋯', '201'])
  })

  it('folds long unchanged stretches', () => {
    const lines = Array.from({ length: 60 }, (_, index) => `line ${index}`)
    const { container } = render(<ChangeDiff path="notes.xyz" original={lines.join('\n')} modified={[...lines.slice(0, 59), 'changed'].join('\n')} />)
    expect(container.querySelector('.cm-collapsedLines')).toHaveTextContent(/unchanged lines/)
  })
})
