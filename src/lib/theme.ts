import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'

/*
 * Every color the UI uses is a role below. A theme lists only the roles it wants to change; the
 * rest derive from background, foreground and primary. Each role is the CSS variable `--<key>`
 * and, through styles.css, the Tailwind color `<key>` (bg-border-subtle, text-primary…).
 * Adding a role: add it here and to the @theme block in styles.css. No theme needs editing.
 *
 * Custom themes are `<app data>/themes/*.json` files in the same shape as a built-in:
 *   { "name": "Nord", "appearance": "dark", "background": "#2e3440", "foreground": "#d8dee9",
 *     "colors": { "primary": "#88c0d0", "border": "#3b4252" } }
 */

export type ThemeMode = 'system' | 'light' | 'dark'
export type Appearance = 'light' | 'dark'
/** `light` and `dark` are the theme ids used in each appearance. */
export type Theme = { mode: ThemeMode; light: string; dark: string }

// `color` reads another role (its listed value or its own rule).
type Derive = (dark: boolean, color: (key: string) => string) => string

const pick = (light: string, dark: string): Derive => isDark => isDark ? dark : light
const blend = (pct: number): Derive => (_dark, color) => mix(color('background'), color('foreground'), pct)
const same = (key: string): Derive => (_dark, color) => color(key)

const roles = {
  background: pick('#ffffff', '#1e1e20'),
  foreground: pick('#1d1d1f', '#ececef'),
  primary: pick('#0661cf', '#5aa2ff'),
  // Surfaces
  sidebar: blend(6),
  muted: blend(3), // toolbar, group headers, board columns
  secondary: blend(9), // chips, segmented controls, filter field
  card: same('background'),
  popover: (dark, color) => dark ? mix(color('background'), color('foreground'), 6) : color('background'),
  code: (dark, color) => mix(color('background'), dark ? '#000000' : color('foreground'), dark ? 25 : 4),
  selection: (dark, color) => mix(color('background'), color('primary-solid'), dark ? 40 : 15), // selected row
  highlight: pick('#fde68a', '#6e5714'), // search match
  scrim: () => '#000000', // overlay behind dialogs, used with opacity
  // Hover fill laid over any surface, so it carries alpha.
  accent: (dark, color) => color('foreground') + (dark ? '14' : '0f'),
  // Text
  'subtle-foreground': blend(72),
  'muted-foreground': blend(58),
  'card-foreground': same('foreground'),
  'popover-foreground': same('foreground'),
  'secondary-foreground': same('foreground'),
  'sidebar-foreground': same('foreground'),
  'accent-foreground': same('foreground'),
  // Borders
  border: blend(15),
  'border-subtle': blend(8), // dividers between rows
  input: same('border'),
  'sidebar-border': same('border'),
  ring: same('primary'),
  // Accent: primary is text and icons, primary-solid fills buttons and count pills.
  'primary-solid': same('primary'),
  'primary-foreground': (_dark, color) => readableOn(color('primary-solid')),
  // Status
  success: pick('#04712c', '#3fb950'), // open, approved
  destructive: pick('#c71527', '#ff7b72'), // closed, failing
  warning: pick('#855800', '#e3b341'), // running, expiring
  violet: pick('#7541cf', '#bc8cff'), // merged, completed
  draft: pick('#5e666f', '#9ea7b3'), // draft, pending
  // Code syntax, read by Shiki as var(--token-*); plain code text is foreground.
  'token-keyword': same('violet'),
  'token-string': same('success'),
  'token-string-expression': same('token-string'),
  'token-comment': same('subtle-foreground'),
  'token-constant': same('warning'),
  'token-function': same('primary'),
  'token-parameter': same('foreground'),
  'token-punctuation': same('subtle-foreground'),
  'token-link': same('primary'),
} satisfies Record<string, Derive>

export type ColorKey = keyof typeof roles
const colorKeys = Object.keys(roles) as ColorKey[]
const alphaRoles = new Set<string>(['accent'])

export type ThemeSet = { id: string; name: string; appearance: Appearance; colors: Partial<Record<ColorKey, string>>; custom?: boolean }

export const builtinThemes: ThemeSet[] = [
  { id: 'light', name: 'Light', appearance: 'light', colors: {
    background: '#ffffff', foreground: '#1d1d1f', primary: '#0661cf', secondary: '#ececeb', muted: '#f7f7f6',
    'muted-foreground': '#59595f', 'subtle-foreground': '#45454b', border: '#dcdcdb', 'border-subtle': '#ebebea',
    sidebar: '#f1f1f0', code: '#f5f5f4',
  } },
  { id: 'paper', name: 'Paper', appearance: 'light', colors: {
    background: '#fbf8f2', foreground: '#2b2822', primary: '#9f470e', sidebar: '#f1ece1', muted: '#f6f2e9',
    'muted-foreground': '#57544e', 'subtle-foreground': '#4a4741', border: '#ddd5c5', 'border-subtle': '#ebe5d8', code: '#f3eee3',
  } },
  { id: 'clear-light', name: 'Clear Light', appearance: 'light', colors: {
    background: '#fdfdfc', foreground: '#16181d', primary: '#1a56b8', sidebar: '#f4f5f7', muted: '#eef0f3',
    'muted-foreground': '#5b616b', border: '#c3c8d0', selection: '#c9dcf5', code: '#f4f5f7',
    success: '#1d6b33', destructive: '#b3261e', warning: '#7a5200', violet: '#8a2d8f',
  } },
  { id: 'minimal', name: 'Minimal', appearance: 'light', colors: {
    background: '#fcfcfa', foreground: '#111111', primary: '#1f1fd6', sidebar: '#f3f3f0', muted: '#f3f3f0',
    'muted-foreground': '#55554f', border: '#dcdcd7', selection: '#e3e3df', code: '#f3f3f0',
    success: '#197436', destructive: '#be2b28', warning: '#875d04', violet: '#8a2be2', draft: '#55554f',
  } },
  { id: 'dark', name: 'Dark', appearance: 'dark', colors: {
    background: '#1e1e20', foreground: '#ececef', popover: '#2a2a2d', primary: '#5aa2ff', 'primary-solid': '#2a6fd6',
    secondary: '#333336', muted: '#242426', 'muted-foreground': '#b0b0b6', 'subtle-foreground': '#c4c4c9',
    border: '#3b3b3e', 'border-subtle': '#2f2f32', sidebar: '#28282a', code: '#161618',
  } },
  { id: 'midnight', name: 'Midnight', appearance: 'dark', colors: {
    background: '#10141d', foreground: '#dde3ee', primary: '#7aa2f7', 'primary-solid': '#3d63c9', popover: '#1a202c', 'muted-foreground': '#9fa6b4', 'subtle-foreground': '#b7bdca',
    sidebar: '#151a25', muted: '#141925', secondary: '#232a38', border: '#2c3445', 'border-subtle': '#1f2633', code: '#0b0e15',
  } },
  { id: 'catppuccin-frappe', name: 'Catppuccin Frappé', appearance: 'dark', colors: {
    background: '#303446', foreground: '#c6d0f5', primary: '#93b1f5', sidebar: '#292c3c', popover: '#292c3c',
    'muted-foreground': '#a5adce', 'subtle-foreground': '#b5bfe2', border: '#51576d', 'border-subtle': '#414559', selection: '#414559', code: '#232634',
    success: '#a6d189', destructive: '#f89193', warning: '#e5c890', violet: '#cda1e9', draft: '#abb3d3',
  } },
  { id: 'one-dark-pro', name: 'One Dark Pro', appearance: 'dark', colors: {
    background: '#282c34', foreground: '#abb2bf', primary: '#61afef', sidebar: '#21252b', popover: '#2c313a',
    'muted-foreground': '#a0a7b3', 'subtle-foreground': '#a6adb9', border: '#3e4451', 'border-subtle': '#323842', selection: '#3e4451', code: '#21252b',
    success: '#98c379', destructive: '#f47e86', warning: '#e5c07b', violet: '#d586ec', draft: '#a2a7b2',
  } },
]

export const themeModes: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

const hex = /^#[0-9a-f]{6}$/i

function mix(a: string, b: string, pct: number) {
  const channel = (color: string, i: number) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16)
  return '#' + [0, 1, 2].map(i => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * pct / 100).toString(16).padStart(2, '0')).join('')
}

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** White or black, whichever reads better on `fill`. */
function readableOn(fill: string) {
  return contrast('#ffffff', fill) >= contrast('#000000', fill) ? '#ffffff' : '#000000'
}

/** Every role's color for a theme: its own value, otherwise the role's rule. */
export function resolveColors(set: ThemeSet): Record<ColorKey, string> {
  const dark = set.appearance === 'dark'
  const out = {} as Record<ColorKey, string>
  const color = (key: string): string => out[key as ColorKey] ??= set.colors[key as ColorKey] ?? roles[key as ColorKey](dark, color)
  for (const key of colorKeys) color(key)
  return out
}

/** A role, or a role tinted with another: [tint, base, percent]. */
type Surface = ColorKey | [ColorKey, ColorKey, number]
type Pair = [ColorKey, Surface, number]

// Text needs 4.5:1 on every surface it is drawn on, the focus ring 3:1 (WCAG 1.4.3 and 1.4.11).
const surfaces = ['background', 'muted', 'sidebar'] as const
const contrastPairs: Pair[] = [
  ...(['foreground', 'subtle-foreground', 'muted-foreground'] as const).flatMap(fg => [...surfaces, 'popover' as const].map((bg): Pair => [fg, bg, 4.5])),
  ['foreground', 'selection', 4.5], ['primary', 'background', 4.5], ['primary-foreground', 'primary-solid', 4.5],
  ...[...surfaces, 'selection' as const].map((bg): Pair => ['ring', bg, 3]),
  // Plain chips, count labels and search fields.
  ['foreground', 'secondary', 4.5], ['subtle-foreground', 'secondary', 4.5],
  // Tinted chips, with the percentages of badge.tsx.
  ['primary', ['primary', 'background', 13], 4.5], ['violet', ['violet', 'background', 13], 4.5], ['draft', ['draft', 'background', 14], 4.5],
  ['success', ['success', 'background', 13], 4.5], ['destructive', ['destructive', 'background', 12], 4.5], ['warning', ['warning', 'background', 14], 4.5],
  // The icon-only CI and review chips of the selected row are drawn in the text color.
  ['foreground', ['success', 'background', 13], 4.5], ['foreground', ['destructive', 'background', 12], 4.5], ['foreground', ['warning', 'background', 14], 4.5],
]
// Plain code, syntax colors and line numbers, on the plain, added and removed rows of a diff.
const codeColors = ['foreground' as const, ...colorKeys.filter(key => key.startsWith('token-')), 'subtle-foreground' as const]
const codeSurfaces: Surface[] = ['code', ['success', 'code', 10], ['destructive', 'code', 10]]

/** One message for each pair of roles that is too close to read. Built-in themes have none. */
export function contrastProblems(colors: Record<ColorKey, string>) {
  const ratio = (fg: ColorKey, bg: Surface) => contrast(colors[fg], typeof bg === 'string' ? colors[bg] : mix(colors[bg[1]], colors[bg[0]], bg[2]))
  // One line for each code color, on the row where it reads worst.
  const code = codeColors.map((fg): Pair => [fg, [...codeSurfaces].sort((a, b) => ratio(fg, a) - ratio(fg, b))[0], 4.5])
  return [...contrastPairs, ...code].flatMap(([fg, bg, min]) => {
    const on = typeof bg === 'string' ? bg : `${bg[1]} with ${bg[2]}% ${bg[0]}`
    return ratio(fg, bg) < min ? [`low contrast ${ratio(fg, bg).toFixed(2)}:1, ${fg} on ${on} (needs ${min}:1)`] : []
  })
}

// Glass surfaces and how much of the backdrop each one hides, in percent: keep the numbers of --glass-* in styles.css the same.
const glass = [['sidebar', 70], ['background', 80], ['popover', 80]] as const
const glassText = ['foreground', 'subtle-foreground', 'muted-foreground', 'primary'] as const

/** The three ribbons of the backdrop, each as strong as it can be while text on the glass over it still reads. */
export function ribbonColors(colors: Record<ColorKey, string>, dark: boolean) {
  const readable = (ribbon: string) => glass.every(([surface, hides]) =>
    glassText.every(text => contrast(colors[text], mix(ribbon, colors[surface], hides)) >= 4.5))
  return [colors['primary-solid'], mix(colors.primary, colors.success, 50), mix(colors.warning, colors.destructive, 50)].map(hue => {
    let strength = dark ? 75 : 50
    while (strength > 0 && !readable(mix(colors.background, hue, strength))) strength -= 5
    return mix(colors.background, hue, strength)
  })
}

export type ThemeProblem = { file: string; message: string; skipped: boolean }
export type ThemeFile = { file: string; text: string | null; error: string | null }

/** Reads one custom theme file. Unknown roles and low contrast are warnings; a bad value skips the file. */
export function parseThemeFile(file: string, text: string): { set?: ThemeSet; problems: ThemeProblem[] } {
  const skip = (message: string) => ({ problems: [{ file, message, skipped: true }] })
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    return skip(`invalid JSON (${(error as Error).message})`)
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return skip('the file must contain a JSON object')
  const o = raw as Record<string, unknown>
  for (const field of ['background', 'foreground'] as const) if (typeof o[field] !== 'string' || !hex.test(o[field])) return skip(`${field} must be a color like #rrggbb`)
  if (o.name !== undefined && (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 40)) return skip('name must be 1–40 characters')
  if (o.appearance !== undefined && o.appearance !== 'light' && o.appearance !== 'dark') return skip('appearance must be "light" or "dark"')
  if (o.colors !== undefined && (!o.colors || typeof o.colors !== 'object' || Array.isArray(o.colors))) return skip('colors must be an object')

  const problems: ThemeProblem[] = []
  const colors: ThemeSet['colors'] = { background: o.background as string, foreground: o.foreground as string }
  for (const [key, value] of Object.entries((o.colors ?? {}) as Record<string, unknown>)) {
    if (!(key in roles)) { problems.push({ file, message: `colors.${key}: unknown color role (ignored)`, skipped: false }); continue }
    const valid = typeof value === 'string' && (hex.test(value) || (alphaRoles.has(key) && /^#[0-9a-f]{8}$/i.test(value)))
    if (!valid) return skip(`colors.${key} must be a color like ${alphaRoles.has(key) ? '#rrggbb or #rrggbbaa' : '#rrggbb'}`)
    colors[key as ColorKey] = value
  }
  const base = file.replace(/\.json$/i, '')
  const appearance = (o.appearance as Appearance | undefined) ?? (luminance(colors.background!) < 0.5 ? 'dark' : 'light')
  const set: ThemeSet = { id: `custom:${base}`, name: (o.name as string | undefined)?.trim() ?? base, appearance, colors, custom: true }
  for (const message of contrastProblems(resolveColors(set))) problems.push({ file, message, skipped: false })
  return { set, problems }
}

/** Valid custom themes and what was wrong with the rest. A name already in use skips the later file. */
export function readThemeFiles(files: ThemeFile[]): { custom: ThemeSet[]; problems: ThemeProblem[] } {
  const custom: ThemeSet[] = []
  const problems: ThemeProblem[] = []
  const names = new Set(builtinThemes.map(set => set.name.toLowerCase()))
  for (const { file, text, error } of files) {
    if (text == null) { problems.push({ file, message: error ?? 'could not read the file', skipped: true }); continue }
    const parsed = parseThemeFile(file, text)
    if (parsed.set && names.has(parsed.set.name.toLowerCase())) { problems.push({ file, message: 'another theme already uses this name', skipped: true }); continue }
    problems.push(...parsed.problems)
    if (parsed.set) { names.add(parsed.set.name.toLowerCase()); custom.push(parsed.set) }
  }
  return { custom, problems }
}

const storageKey = 'gitdeck.theme'
// Custom themes as last read, so the next launch paints them before the folder is read again.
const customCacheKey = 'gitdeck.custom-themes'
const defaultTheme: Theme = { mode: 'system', light: 'light', dark: 'dark' }
const darkQuery = '(prefers-color-scheme: dark)'

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

export function loadTheme(): Theme {
  const saved = (readJson(storageKey) ?? {}) as Partial<Theme>
  return {
    mode: themeModes.some(mode => mode.value === saved.mode) ? saved.mode! : defaultTheme.mode,
    light: typeof saved.light === 'string' ? saved.light : defaultTheme.light,
    dark: typeof saved.dark === 'string' ? saved.dark : defaultTheme.dark,
  }
}

function cachedCustomThemes(): ThemeSet[] {
  const saved = readJson(customCacheKey)
  // The cache holds files that were valid when read; drop anything that no longer looks like one.
  return Array.isArray(saved) ? saved.filter(set => typeof set?.id === 'string' && hex.test(set.colors?.background) && hex.test(set.colors?.foreground)) : []
}

/** The theme chosen for this appearance, or the built-in default when it is gone or changed appearance. */
export function pickTheme(theme: Theme, custom: ThemeSet[], dark: boolean): ThemeSet {
  const appearance: Appearance = dark ? 'dark' : 'light'
  const all = [...builtinThemes, ...custom]
  return all.find(set => set.id === theme[appearance] && set.appearance === appearance) ?? all.find(set => set.id === appearance)!
}

export function applyTheme(theme: Theme, custom = cachedCustomThemes(), dark = theme.mode === 'dark' || (theme.mode === 'system' && window.matchMedia(darkQuery).matches)) {
  const colors = resolveColors(pickTheme(theme, custom, dark))
  const root = document.documentElement
  for (const key of colorKeys) root.style.setProperty(`--${key}`, colors[key])
  ribbonColors(colors, dark).forEach((color, index) => root.style.setProperty(`--ribbon-${index + 1}`, color))
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.background)
}

const subscribeDark = (onChange: () => void) => {
  const media = window.matchMedia(darkQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export function useTheme() {
  const [theme, setThemeState] = useState(loadTheme)
  const [custom, setCustom] = useState(cachedCustomThemes)
  const [folder, setFolder] = useState<{ dir: string; problems: ThemeProblem[] } | null>(null)
  const systemDark = useSyncExternalStore(subscribeDark, () => window.matchMedia(darkQuery).matches)
  const dark = theme.mode === 'dark' || (theme.mode === 'system' && systemDark)

  useEffect(() => applyTheme(theme, custom, dark), [theme, custom, dark])

  /** Re-read the themes folder: at launch and every time Settings › Appearance opens. */
  const reload = useCallback(async () => {
    if (!isTauri()) return
    try {
      const { dir, files } = await invoke<{ dir: string; files: ThemeFile[] }>('theme_files')
      const { custom, problems } = readThemeFiles(files)
      localStorage.setItem(customCacheKey, JSON.stringify(custom))
      setCustom(custom)
      setFolder({ dir, problems })
    } catch {
      // No access to the folder: keep the themes already loaded.
    }
  }, [])
  useEffect(() => void reload(), [reload])

  const setTheme = useCallback((next: Partial<Theme>) => {
    setThemeState(current => {
      const theme = { ...current, ...next }
      localStorage.setItem(storageKey, JSON.stringify(theme))
      return theme
    })
  }, [])

  return { theme, setTheme, dark, themes: [...builtinThemes, ...custom], folder, reload }
}

export type ThemeState = ReturnType<typeof useTheme>
