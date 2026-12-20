import { invoke, isTauri } from '@tauri-apps/api/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleZoomKey, nextCodeSize, nextZoom, setDisplay, snapZoom } from './display'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn(() => false) }))
vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: () => ({ setZoom: async () => {} }) }))

const storageKey = 'gitdeck.display'
const saved = () => JSON.parse(localStorage.getItem(storageKey) ?? 'null')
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

describe('desktop display settings', () => {
  const nativeInvoke = vi.mocked(invoke)

  beforeEach(() => {
    vi.resetModules()
    nativeInvoke.mockReset()
    vi.mocked(isTauri).mockReturnValue(true)
  })

  afterEach(() => {
    vi.mocked(isTauri).mockReturnValue(false)
    localStorage.removeItem(storageKey)
  })

  it('offers the local settings for migration and prefers the database value', async () => {
    const legacy = { ui: 'Inter', code: 'Menlo', codeSize: 14, zoom: 1 }
    const fromDatabase = { ui: 'Helvetica', code: 'Monaco', codeSize: null, zoom: 1.2 }
    localStorage.setItem(storageKey, JSON.stringify(legacy))
    nativeInvoke.mockResolvedValueOnce(fromDatabase)

    const display = await import('./display')
    await display.initializeDisplay()

    expect(nativeInvoke).toHaveBeenCalledExactlyOnceWith('display_settings', { fallback: legacy })
    expect(cssVar('--font-ui')).toMatch(/^'Helvetica',/)
    expect(saved()).toEqual(fromDatabase)
  })

  it('saves rapid edits in order and keeps the newest edit pending until SQLite accepts it', async () => {
    const initial = { ui: '', code: '', codeSize: null, zoom: 1 }
    const latest = { ...initial, ui: 'Inter', code: 'Menlo', codeSize: 14 }
    let finishFirstWrite!: () => void
    nativeInvoke.mockResolvedValueOnce(initial)
      .mockImplementationOnce(() => new Promise<void>(resolve => { finishFirstWrite = resolve }))
      .mockResolvedValueOnce(undefined)

    const display = await import('./display')
    await display.initializeDisplay()
    display.setDisplay({ ui: 'Inter' })
    await vi.waitFor(() => expect(nativeInvoke).toHaveBeenNthCalledWith(2, 'save_display_settings', {
      settings: { ...initial, ui: 'Inter' },
    }))
    display.setDisplay({ code: 'Menlo' })
    display.setDisplay({ codeSize: 14 })
    expect(saved()).toEqual({ ...latest, pending: true })
    expect(nativeInvoke).toHaveBeenCalledTimes(2)

    finishFirstWrite()
    await vi.waitFor(() => expect(saved()).toEqual(latest))
    expect(nativeInvoke).toHaveBeenCalledTimes(3)
    expect(nativeInvoke).toHaveBeenLastCalledWith('save_display_settings', { settings: latest })
  })

  it('retries a pending desktop edit before rendering after a restart', async () => {
    const settings = { ui: 'Inter', code: 'Menlo', codeSize: 14, zoom: 1 }
    localStorage.setItem(storageKey, JSON.stringify({ ...settings, pending: true }))
    nativeInvoke.mockResolvedValueOnce(undefined)

    const display = await import('./display')
    await display.initializeDisplay()

    expect(nativeInvoke).toHaveBeenCalledExactlyOnceWith('save_display_settings', { settings })
    expect(cssVar('--font-ui')).toMatch(/^'Inter',/)
    expect(saved()).toEqual(settings)
  })
})
