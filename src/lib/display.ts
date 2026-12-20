import { useSyncExternalStore } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'

/*
 * Desktop display settings live in SQLite. Local storage supports browser use, imports settings from
 * older app versions, and keeps the last desktop settings available if a database call fails.
 */

export type FontKind = 'ui' | 'code'
export type Display = { ui: string; code: string; codeSize: number | null; zoom: number }

const storageKey = 'gitdeck.display'
const cssVar: Record<FontKind, string> = { ui: '--font-ui', code: '--font-code' }
export const defaultFontLabel: Record<FontKind, string> = { ui: 'System (SF Pro)', code: 'System (SF Mono)' }

export const CODE_SIZE = { min: 9, max: 20, base: 11.5 } as const
export const ZOOM_STEPS = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5] as const

/** Family names are pasted into CSS, so strip anything that could end the declaration. */
const clean = (family: unknown) => typeof family === 'string' ? family.replace(/['"\\;{}]/g, '').trim() : ''
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** Any zoom snaps to the nearest step; anything that is not a number becomes 100%. */
export const snapZoom = (z: unknown) => finite(z) ? ZOOM_STEPS.reduce((best, step) => Math.abs(step - z) < Math.abs(best - z) ? step : best, 1) : 1
export const nextZoom = (z: number, dir: 1 | -1) => ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, ZOOM_STEPS.indexOf(snapZoom(z) as never) + dir))]
/** One px up or down from the shown size; from the 11.5 default that is 12 or 11. */
export const nextCodeSize = (size: number, dir: 1 | -1) => Math.min(CODE_SIZE.max, Math.max(CODE_SIZE.min, dir > 0 ? Math.floor(size) + 1 : Math.ceil(size) - 1))

function normalize(saved: Partial<Record<keyof Display, unknown>>): Display {
  const size = saved.codeSize
  return {
    ui: clean(saved.ui),
    code: clean(saved.code),
    codeSize: finite(size) ? Math.min(CODE_SIZE.max, Math.max(CODE_SIZE.min, Math.round(size))) : null,
    zoom: snapZoom(saved.zoom),
  }
}

function load() {
  let saved: Partial<Record<keyof Display | 'pending', unknown>> = {}
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (value && typeof value === 'object') saved = value
  } catch (error) { console.warn('Could not read local display settings', error) }
  return { display: normalize(saved), pending: saved.pending === true }
}

function cacheDisplay(display: Display, pending = false) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(pending ? { ...display, pending } : display))
  } catch (error) { console.warn('Could not cache display settings', error) }
}

const saved = load()
let current = saved.display
let saveQueue = Promise.resolve()
const listeners = new Set<() => void>()

/** Chosen font first, then the default stack, so a font that was uninstalled degrades cleanly. */
function fontStack(kind: FontKind, family: string) {
  const base = getComputedStyle(document.documentElement).getPropertyValue(cssVar[kind]) // the :root value from styles.css
  return `'${family}', ${base}`
}

function applyDisplay(display: Display) {
  const style = document.documentElement.style
  for (const kind of ['ui', 'code'] as const) {
    style.removeProperty(cssVar[kind]) // read the stylesheet default, not the last override
    if (display[kind]) style.setProperty(cssVar[kind], fontStack(kind, display[kind]))
  }
  if (display.codeSize === null) style.removeProperty('--code-font-size')
  else style.setProperty('--code-font-size', `${display.codeSize}px`)
  if (!isTauri()) { style.zoom = String(display.zoom); return }
  void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) => getCurrentWebview().setZoom(display.zoom)).catch(() => {})
}

/** Loads the desktop settings before the first render, retrying an edit left pending on the last run. */
export async function initializeDisplay() {
  if (isTauri()) {
    try {
      if (saved.pending) await invoke('save_display_settings', { settings: current })
      else current = normalize(await invoke<Display>('display_settings', { fallback: current }))
      cacheDisplay(current)
    } catch (error) { console.error('Could not load display settings from SQLite', error) }
  }
  applyDisplay(current)
}

export function setDisplay(patch: Partial<Display>) {
  const next = normalize({ ...current, ...patch })
  const desktop = isTauri()
  current = next
  cacheDisplay(next, desktop)
  if (desktop) {
    // Keep writes ordered and skip queued snapshots superseded by a newer edit.
    saveQueue = saveQueue.then(async () => {
      if (current !== next) return
      await invoke('save_display_settings', { settings: next })
      if (current === next) cacheDisplay(next)
    }).catch(error => console.error('Could not save display settings to SQLite', error))
  }
  applyDisplay(next)
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useDisplay = () => useSyncExternalStore(subscribe, () => current)

/** ⌘= / ⌘- / ⌘0 (Ctrl elsewhere): returns true when the key was a zoom key. */
export function handleZoomKey(key: string) {
  if (key === '=' || key === '+') setDisplay({ zoom: nextZoom(current.zoom, 1) })
  else if (key === '-') setDisplay({ zoom: nextZoom(current.zoom, -1) })
  else if (key === '0') setDisplay({ zoom: 1 })
  else return false
  return true
}

let families: Promise<string[]> | null = null

/** Installed font families, read once per launch. Empty outside the desktop app or off macOS. */
export function fontFamilies(): Promise<string[]> {
  families ??= isTauri() ? invoke<string[]>('font_families').catch(() => []) : Promise.resolve([])
  return families
}

const mono = new Map<string, boolean>()

/** Monospace check: narrow and wide glyphs render at the same width. A missing font falls back to serif, so false. */
export function isMonospace(family: string): boolean {
  let ok = mono.get(family)
  if (ok !== undefined) return ok
  const ctx = document.createElement('canvas').getContext('2d')
  ok = false
  if (ctx) {
    ctx.font = `40px '${family}', serif`
    const narrow = ctx.measureText('iiiiiiiiii').width
    ok = narrow > 0 && Math.abs(narrow - ctx.measureText('WWWWWWWWWW').width) < 0.5
  }
  mono.set(family, ok)
  return ok
}

/** Picker order: code fonts list monospace families first, then the rest so nothing is hidden. */
export function fontChoices(kind: FontKind, all: string[]) {
  return kind === 'ui' ? all : [...all.filter(isMonospace), ...all.filter(name => !isMonospace(name))]
}
