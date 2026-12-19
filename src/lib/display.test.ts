import { describe, expect, it } from 'vitest'
import { handleZoomKey, nextCodeSize, nextZoom, setDisplay, snapZoom } from './display'

const saved = () => JSON.parse(localStorage.getItem('gitdeck.display') ?? 'null')
const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name)

describe('setDisplay', () => {
  it('strips characters that could break out of the CSS font declaration', () => {
    setDisplay({ ui: `Evil'; } body { color: red`, code: ' "Fira\\Code" ' })
    expect(saved()).toMatchObject({ ui: 'Evil  body  color: red', code: 'FiraCode' })
    expect(cssVar('--font-ui')).toMatch(/^'Evil {2}body {2}color: red',/)
    setDisplay({ ui: '', code: '' })
    expect(cssVar('--font-ui')).toBe('')
  })
  it('rounds the code size into 9–20 and clears it with null', () => {
    setDisplay({ codeSize: 30 })
    expect(saved().codeSize).toBe(20)
    setDisplay({ codeSize: 3 })
    expect(saved().codeSize).toBe(9)
    setDisplay({ codeSize: 12.6 })
    expect(saved().codeSize).toBe(13)
    expect(cssVar('--code-font-size')).toBe('13px')
    setDisplay({ codeSize: null })
    expect(saved().codeSize).toBeNull()
    expect(cssVar('--code-font-size')).toBe('')
  })
  it('snaps the zoom to a step', () => {
    setDisplay({ zoom: 1.27 })
    expect(saved().zoom).toBe(1.2)
  })
})

describe('handleZoomKey', () => {
  it('zooms in, out and back to 100%, and ignores other keys', () => {
    setDisplay({ zoom: 1 })
    expect(handleZoomKey('=')).toBe(true)
    expect(saved().zoom).toBe(1.1)
    expect(handleZoomKey('+')).toBe(true)
    expect(saved().zoom).toBe(1.2)
    expect(handleZoomKey('-')).toBe(true)
    expect(saved().zoom).toBe(1.1)
    expect(handleZoomKey('0')).toBe(true)
    expect(saved().zoom).toBe(1)
    expect(handleZoomKey('a')).toBe(false)
    expect(saved().zoom).toBe(1)
  })
})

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
