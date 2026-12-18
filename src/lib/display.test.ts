import { describe, expect, it } from 'vitest'
import { nextCodeSize, nextZoom, snapZoom } from './display'

describe('display steps', () => {
  it('snaps zoom to the nearest step and falls back to 100%', () => {
    expect(snapZoom(1.04)).toBe(1)
    expect(snapZoom(1.3)).toBe(1.35)
    expect(snapZoom('big')).toBe(1)
    expect(snapZoom(Number.NaN)).toBe(1)
  })
  it('zooms one step and stops at the ends', () => {
    expect(nextZoom(1, 1)).toBe(1.1)
    expect(nextZoom(1, -1)).toBe(0.9)
    expect(nextZoom(1.5, 1)).toBe(1.5)
    expect(nextZoom(0.8, -1)).toBe(0.8)
  })
  it('steps the code size by whole points within bounds', () => {
    expect(nextCodeSize(11.5, 1)).toBe(12)
    expect(nextCodeSize(11.5, -1)).toBe(11)
    expect(nextCodeSize(20, 1)).toBe(20)
    expect(nextCodeSize(9, -1)).toBe(9)
  })
})
