import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { DETAIL, PaneResizer, usePaneWidth } from './pane-resizer'

function DetailEdge() {
  const [width, resize] = usePaneWidth(DETAIL)
  return <PaneResizer size={DETAIL} label="Resize detail panel" edge="left" width={width} onResize={resize} />
}

beforeEach(() => localStorage.clear())

describe('PaneResizer on a left edge', () => {
  it('widens with ← and narrows with →', () => {
    render(<DetailEdge />)
    const edge = screen.getByRole('separator', { name: 'Resize detail panel' })
    expect(edge).toHaveAttribute('aria-valuenow', '440')
    fireEvent.keyDown(edge, { key: 'ArrowLeft' })
    expect(edge).toHaveAttribute('aria-valuenow', '456')
    fireEvent.keyDown(edge, { key: 'ArrowRight' })
    fireEvent.keyDown(edge, { key: 'ArrowRight' })
    expect(edge).toHaveAttribute('aria-valuenow', '424')
    expect(localStorage.getItem(DETAIL.key)).toBe('424')
  })

  it('goes to the bounds with Home and End, and back to the default on double-click', () => {
    render(<DetailEdge />)
    const edge = screen.getByRole('separator', { name: 'Resize detail panel' })
    expect(edge).toHaveAttribute('aria-valuemin', '360')
    expect(edge).toHaveAttribute('aria-valuemax', '1200')
    fireEvent.keyDown(edge, { key: 'Home' })
    expect(edge).toHaveAttribute('aria-valuenow', '360')
    fireEvent.keyDown(edge, { key: 'End' })
    expect(edge).toHaveAttribute('aria-valuenow', '1200')
    fireEvent.doubleClick(edge)
    expect(edge).toHaveAttribute('aria-valuenow', '440')
  })

  it('widens when dragged to the left', () => {
    render(<DetailEdge />)
    const edge = screen.getByRole('separator', { name: 'Resize detail panel' })
    edge.setPointerCapture = () => {}
    edge.hasPointerCapture = () => false
    fireEvent.pointerDown(edge, { button: 0, clientX: 500, pointerId: 1 })
    fireEvent.pointerMove(edge, { clientX: 400, pointerId: 1 })
    expect(document.documentElement.style.getPropertyValue('--detail-width')).toBe('540px')
    fireEvent.pointerUp(edge, { clientX: 400, pointerId: 1 })
    expect(edge).toHaveAttribute('aria-valuenow', '540')
  })

  it('resizes from the width on screen when the window draws the pane narrower than the saved width', () => {
    localStorage.setItem(DETAIL.key, '1200')
    render(<DetailEdge />)
    const edge = screen.getByRole('separator', { name: 'Resize detail panel' })
    edge.parentElement!.getBoundingClientRect = () => ({ width: 800 }) as DOMRect
    edge.setPointerCapture = () => {}
    edge.hasPointerCapture = () => false
    fireEvent.pointerDown(edge, { button: 0, clientX: 500, pointerId: 1 })
    fireEvent.pointerMove(edge, { clientX: 600, pointerId: 1 })
    fireEvent.pointerUp(edge, { clientX: 600, pointerId: 1 })
    expect(edge).toHaveAttribute('aria-valuenow', '700')
    fireEvent.keyDown(edge, { key: 'ArrowRight' })
    expect(edge).toHaveAttribute('aria-valuenow', '784')
  })
})
