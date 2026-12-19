import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'

export type PaneSize = { key: string; cssVar: string; initial: number; min: number; max: number }

/** Sidebar: 232 by default, 180 to 300. Detail panel: 440 by default, 360 to 1200. */
export const SIDEBAR: PaneSize = { key: 'gitdeck.sidebar-width', cssVar: '--sidebar-width', initial: 232, min: 180, max: 300 }
export const DETAIL: PaneSize = { key: 'gitdeck.detail-width', cssVar: '--detail-width', initial: 440, min: 360, max: 1200 }
/** The project's Assignees panel: 220 by default, 160 to 360. The timeline's item column: 260 by default, 160 to 560. */
export const ASSIGNEES: PaneSize = { key: 'gitdeck.assignees-width', cssVar: '--assignees-width', initial: 220, min: 160, max: 360 }
export const TIMELINE_LABEL: PaneSize = { key: 'gitdeck.timeline-label-width', cssVar: '--timeline-label-width', initial: 260, min: 160, max: 560 }

const KEY_STEP = 16

/**
 * A pane width, applied as a CSS variable on the root element. A resize
 * without `commit` only moves the variable, so dragging does not render the
 * workspace again; committing stores it and updates the state.
 */
export function usePaneWidth(size: PaneSize) {
  const clamp = useCallback((width: number) => Math.round(Math.min(size.max, Math.max(size.min, width))), [size])
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(size.key))
    return saved ? clamp(saved) : size.initial
  })
  useEffect(() => { document.documentElement.style.setProperty(size.cssVar, `${width}px`) }, [width, size])
  const resize = useCallback((next: number, commit = true) => {
    const value = clamp(next)
    document.documentElement.style.setProperty(size.cssVar, `${value}px`)
    if (commit) {
      setWidth(value)
      localStorage.setItem(size.key, String(value))
    }
    return value
  }, [clamp, size])
  return [width, resize] as const
}

/**
 * Drag handle on a pane's right edge, or its left edge for a pane at the right of the window.
 * Arrow keys resize it, double-click restores the default.
 */
export function PaneResizer({ size, label, width, onResize, edge = 'right', className }: {
  size: PaneSize
  label: string
  width: number
  onResize: (width: number, commit?: boolean) => number
  edge?: 'left' | 'right'
  className?: string
}) {
  // Moving a left edge to the right makes its pane narrower.
  const sign = edge === 'left' ? -1 : 1
  const start = useRef<{ x: number; width: number } | null>(null)
  const latest = useRef(width)
  const [dragging, setDragging] = useState(false)
  // Mid-drag renders must not reset the width the drag has reached.
  if (!start.current) latest.current = width
  // A left-edge handle sits inside its pane, which a small window draws narrower than the saved width: resize from what is on screen.
  const shown = (handle: HTMLElement) => (edge === 'left' && handle.parentElement?.getBoundingClientRect().width) || width

  useEffect(() => {
    if (!dragging) return
    const { style } = document.body
    const previous = [style.cursor, style.userSelect]
    style.cursor = 'col-resize'
    style.userSelect = 'none'
    return () => { [style.cursor, style.userSelect] = previous }
  }, [dragging])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { x: event.clientX, width: shown(event.currentTarget) }
    setDragging(true)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (start.current) latest.current = onResize(start.current.width + sign * (event.clientX - start.current.x), false)
  }
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return
    start.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    onResize(latest.current)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = shown(event.currentTarget)
    const next = { ArrowLeft: from - sign * KEY_STEP, ArrowRight: from + sign * KEY_STEP, Home: size.min, End: size.max }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onResize(next)
  }

  return <div role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
    aria-valuemin={size.min} aria-valuemax={size.max} aria-valuenow={width}
    title="Drag to resize. Double-click to reset."
    className={cn('group absolute inset-y-0 z-20 w-3 cursor-col-resize touch-none outline-none', edge === 'left' ? '-left-1.5' : '-right-1.5', className)}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finish} onPointerCancel={finish}
    onDoubleClick={() => onResize(size.initial)} onKeyDown={onKeyDown}>
    <span className={cn('absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-ring/0 transition-colors duration-150 group-hover:bg-ring/45 group-focus-visible:bg-ring',
      dragging && 'bg-ring')} />
  </div>
}
