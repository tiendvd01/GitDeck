import { beforeEach, describe, expect, it } from 'vitest'
import { GLASS, builtinThemes, contrast, contrastProblems, glassSurfaces, layerColors, loadTheme, mix, onGlass, parseThemeFile, pickTheme, readThemeFiles, resolveColors, type ThemeSet } from './theme'

const file = (json: unknown) => JSON.stringify(json)
const base = { background: '#ffffff', foreground: '#000000' }

describe('parseThemeFile', () => {
  const skipped = (text: string) => {
    const { set, problems } = parseThemeFile('t.json', text)
    expect(set).toBeUndefined()
    expect(problems).toHaveLength(1)
    expect(problems[0].skipped).toBe(true)
    return problems[0].message
  }

  it('skips a file that is not a JSON object', () => {
    expect(skipped('{ nope')).toMatch(/^invalid JSON/)
    expect(skipped('[]')).toBe('the file must contain a JSON object')
    expect(skipped('null')).toBe('the file must contain a JSON object')
  })
  it('skips a file with a bad required or optional field', () => {
    expect(skipped(file({ foreground: '#000000' }))).toBe('background must be a color like #rrggbb')
    expect(skipped(file({ ...base, foreground: '#000' }))).toBe('foreground must be a color like #rrggbb')
    expect(skipped(file({ ...base, name: '  ' }))).toBe('name must be 1–40 characters')
    expect(skipped(file({ ...base, name: 'x'.repeat(41) }))).toBe('name must be 1–40 characters')
    expect(skipped(file({ ...base, appearance: 'dim' }))).toBe('appearance must be "light" or "dark"')
    expect(skipped(file({ ...base, colors: [] }))).toBe('colors must be an object')
    expect(skipped(file({ ...base, colors: { primary: 'blue' } }))).toBe('colors.primary must be a color like #rrggbb')
  })
  it('takes an alpha color only for the accent role', () => {
    expect(parseThemeFile('t.json', file({ ...base, colors: { accent: '#00000020' } })).set?.colors.accent).toBe('#00000020')
    expect(skipped(file({ ...base, colors: { primary: '#00000020' } }))).toBe('colors.primary must be a color like #rrggbb')
    expect(skipped(file({ ...base, colors: { accent: 'red' } }))).toBe('colors.accent must be a color like #rrggbb or #rrggbbaa')
  })
  it('ignores an unknown role with a warning', () => {
    const { set, problems } = parseThemeFile('t.json', file({ ...base, colors: { sparkle: '#ff00ff' } }))
    expect(set).toBeDefined()
    expect(set?.colors).not.toHaveProperty('sparkle')
    expect(problems).toEqual([{ file: 't.json', message: 'colors.sparkle: unknown color role (ignored)', skipped: false }])
  })
  it('names the theme after its file and guesses the appearance from the background', () => {
    const { set, problems } = parseThemeFile('Nord.JSON', file(base))
    expect(problems).toEqual([])
    expect(set).toEqual({ id: 'custom:Nord', name: 'Nord', appearance: 'light', colors: base, custom: true })
    expect(parseThemeFile('n.json', file({ background: '#101010', foreground: '#eeeeee' })).set?.appearance).toBe('dark')
    expect(parseThemeFile('n.json', file({ ...base, name: ' Arctic ', appearance: 'dark' })).set).toMatchObject({ name: 'Arctic', appearance: 'dark' })
  })
  it('warns about low contrast but keeps the theme', () => {
    const { set, problems } = parseThemeFile('t.json', file({ background: '#777777', foreground: '#888888' }))
    expect(set).toBeDefined()
    expect(problems.every(problem => !problem.skipped)).toBe(true)
    expect(problems.map(problem => problem.message)).toContainEqual(expect.stringMatching(/^low contrast .+, foreground on background \(needs 4\.5:1\)$/))
  })
})

describe('code colors', () => {
  it('derive from the status colors of a built-in theme', () => {
    const colors = resolveColors(builtinThemes.find(set => set.id === 'one-dark-pro')!)
    expect(colors['token-keyword']).toBe(colors.violet)
    expect(colors['token-string']).toBe(colors.success)
    expect(colors['token-comment']).toBe(colors['subtle-foreground'])
  })

  it('can be set by a custom theme file', () => {
    const { set, problems } = parseThemeFile('code.json', JSON.stringify({ background: '#202020', foreground: '#e0e0e0', colors: { 'token-keyword': '#ff00ff' } }))
    expect(problems.filter(problem => problem.message.includes('unknown'))).toEqual([])
    expect(resolveColors(set!)['token-keyword']).toBe('#ff00ff')
  })
})

describe('contrastProblems', () => {
  const messages = (theme: object) => parseThemeFile('t.json', file(theme)).problems.map(problem => problem.message)

  it.each(builtinThemes.map(set => [set.name, set] as const))('finds none in the built-in theme %s', (_name, set) => {
    expect(contrastProblems(resolveColors(set))).toEqual([])
  })
  it('finds none in a theme file whose colors all read well', () => {
    expect(messages({ ...base, colors: { success: '#04712c', 'token-comment': '#4b5563', popover: '#f4f4f4' } })).toEqual([])
  })
  it.each([
    ['a menu or dialog', { popover: '#9a9a9a' }, '1.89:1, muted-foreground on popover'],
    ['a search field', { secondary: '#9a9a9a' }, '3.30:1, subtle-foreground on secondary'],
    ['a chip', { success: '#1a7f37' }, '4.33:1, success on background with 12% success'],
    ['a line number', { code: '#9a9a9a' }, '2.96:1, subtle-foreground on code with 10% destructive'],
    ['plain code', { code: '#333333' }, '1.66:1, foreground on code'],
  ])('measures the text of %s', (_name, colors, pair) => {
    expect(messages({ ...base, colors })).toContain(`low contrast ${pair} (needs 4.5:1)`)
  })
  it('measures the text color on the selected row', () => {
    expect(messages({ ...base, foreground: '#707070' })).toContain('low contrast 3.95:1, foreground on selection (needs 4.5:1)')
  })
  it('names a syntax color once, on the row where it reads worst', () => {
    const { set, problems } = parseThemeFile('t.json', file({ ...base, colors: { 'token-comment': '#eeeeee' } }))
    expect(set).toBeDefined()
    expect(problems).toEqual([{ file: 't.json', message: 'low contrast 1.06:1, token-comment on code (needs 4.5:1)', skipped: false }])
    expect(messages({ ...base, colors: { 'token-comment': '#777777' } })).toEqual(['low contrast 3.48:1, token-comment on code with 10% destructive (needs 4.5:1)'])
  })
  it('warns when the focus ring is too close to the background', () => {
    const { set, problems } = parseThemeFile('t.json', file({ ...base, colors: { primary: '#eeeeee' } }))
    expect(set).toBeDefined()
    expect(problems.map(problem => problem.message)).toContainEqual(expect.stringMatching(/^low contrast .+, ring on background \(needs 3:1\)$/))
  })
})

describe('readThemeFiles', () => {
  it('reports unreadable files and keeps the rest', () => {
    const { custom, problems } = readThemeFiles([
      { file: 'big.json', text: null, error: 'the file is too large' },
      { file: 'gone.json', text: null, error: null },
      { file: 'ok.json', text: file(base), error: null },
    ])
    expect(custom.map(set => set.id)).toEqual(['custom:ok'])
    expect(problems).toEqual([
      { file: 'big.json', message: 'the file is too large', skipped: true },
      { file: 'gone.json', message: 'could not read the file', skipped: true },
    ])
  })
  it('skips a theme whose name is taken by a built-in or an earlier file', () => {
    const { custom, problems } = readThemeFiles([
      { file: 'mine.json', text: file({ ...base, name: 'DARK' }), error: null },
      { file: 'nord.json', text: file(base), error: null },
      { file: 'nord-copy.json', text: file({ ...base, name: 'Nord' }), error: null },
    ])
    expect(custom.map(set => set.id)).toEqual(['custom:nord'])
    expect(problems.map(problem => [problem.file, problem.message, problem.skipped])).toEqual([
      ['mine.json', 'another theme already uses this name', true],
      ['nord-copy.json', 'another theme already uses this name', true],
    ])
  })
  it('passes on the problems of each file', () => {
    expect(readThemeFiles([{ file: 'bad.json', text: '{', error: null }]).problems).toEqual([
      expect.objectContaining({ file: 'bad.json', skipped: true }),
    ])
  })
})

describe('resolveColors', () => {
  const set: ThemeSet = { id: 'custom:t', name: 't', appearance: 'light', colors: { ...base, primary: '#ff0000' } }

  it('keeps listed colors and derives every other role', () => {
    const colors = resolveColors(set)
    expect(colors).toMatchObject({ background: '#ffffff', primary: '#ff0000', card: '#ffffff', ring: '#ff0000', border: '#d9d9d9', accent: '#0000000f' })
    expect(Object.values(colors).every(color => /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(color))).toBe(true)
    expect(['#ffffff', '#000000']).toContain(colors['primary-foreground'])
  })
  it('resolves every built-in theme to valid colors', () => {
    for (const theme of builtinThemes) {
      expect(Object.values(resolveColors(theme)).every(color => /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(color)), theme.id).toBe(true)
    }
  })
})

describe('onGlass', () => {
  const themes = builtinThemes.map(set => [set.name, resolveColors(set), set.appearance === 'dark'] as const)
  const status = ['primary', 'success', 'destructive', 'warning', 'violet', 'draft'] as const

  it.each(themes.flatMap(([name, own, dark]) => [GLASS.transparency.base, 100].map(transparency => [name, transparency, own, dark] as const)))('keeps the text of the built-in theme %s readable at transparency %i', (_name, transparency, own, dark) => {
    const colors = onGlass(own, dark, transparency / 100)
    const { window, plate, card } = glassSurfaces(own, dark, transparency / 100)
    // --well in styles.css: a search field or a key cap.
    const field = dark ? mix(window, '#000000', 22) : mix(window, own.foreground, 8)
    for (const key of ['foreground', 'muted-foreground'] as const) expect(contrast(colors[key], field), `${key} on a field`).toBeGreaterThanOrEqual(4.5)
    for (const surface of [window, plate, card]) for (const key of ['foreground', 'subtle-foreground', 'muted-foreground'] as const) {
      expect(contrast(colors[key], surface), key).toBeGreaterThanOrEqual(4.5)
    }
    for (const key of status) {
      expect(contrast(colors[key], mix(plate, colors[key], 12)), `${key} chip`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(colors[key], card), `${key} on a card`).toBeGreaterThanOrEqual(4.5)
      // With the backing that styles.css gives a chip on a card in a dark theme.
      const cardChip = mix(card, colors[key], 12)
      expect(contrast(colors[key], dark ? mix(cardChip, own.background, 60) : cardChip), `${key} chip on a card`).toBeGreaterThanOrEqual(4.5)
    }
  })
  it.each(themes)('leaves the colors of the built-in theme %s alone in a solid window', (_name, own, dark) => {
    expect(onGlass(own, dark, 0)).toEqual(own)
  })
  it.each(themes)('keeps the status colors of the built-in theme %s apart when everything shows through', (_name, own, dark) => {
    const colors = onGlass(own, dark, 1)
    const channels = (color: string) => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
    const furthest = (a: string, b: string) => Math.max(...channels(a).map((value, i) => Math.abs(value - channels(b)[i])))
    for (const [index, key] of status.entries()) for (const other of status.slice(index + 1)) {
      expect(furthest(colors[key], colors[other]), `${key} and ${other}`).toBeGreaterThanOrEqual(furthest(own[key], own[other]) / 3)
    }
  })
})

describe('layerColors', () => {
  const channels = (color: string) => [1, 3, 5, 7].map(i => parseInt(color.slice(i, i + 2), 16))
  const lay = (color: string, base: string) => {
    const [r, g, b, alpha] = channels(color)
    return [r, g, b].map((value, i) => Math.round(channels(base)[i] + (value - channels(base)[i]) * alpha / 255))
  }
  const nord = resolveColors({ id: 'custom:nord', name: 'Nord', appearance: 'dark', colors: { background: '#2e3440', foreground: '#d8dee9', border: '#5e2a3b', card: '#3b4252', muted: '#2e3440' } })

  it.each([...builtinThemes.map(set => [set.name, resolveColors(set)] as const), ['with its own colors', nord] as const])('gives the borders and fills of the theme %s back on its background', (_name, colors) => {
    for (const [key, layer] of Object.entries(layerColors(colors))) {
      if (layer === 'var(--control)') continue
      const wanted = channels(colors[key as keyof typeof colors]).slice(0, 3)
      lay(layer, colors.background).forEach((value, i) => expect(Math.abs(value - wanted[i]), key).toBeLessThanOrEqual(1))
    }
  })
  it('lets as much through as it can', () => {
    expect(layerColors(nord).muted).toBe('#00000000')
    // The dark theme's gray border is a faint white.
    expect(channels(layerColors(resolveColors(builtinThemes.find(set => set.id === 'dark')!)).border!)[3] / 255).toBeLessThan(0.15)
  })
  it('uses the card color of a theme, and the fill of a control when it has none', () => {
    expect(layerColors(nord).card).toMatch(/^#[0-9a-f]{8}$/)
    expect(layerColors(resolveColors(builtinThemes[0])).card).toBe('var(--control)')
  })
})

describe('pickTheme', () => {
  const nord: ThemeSet = { id: 'custom:nord', name: 'Nord', appearance: 'dark', colors: { background: '#2e3440', foreground: '#d8dee9' }, custom: true }

  it('uses the theme chosen for the appearance', () => {
    const theme = { ...loadTheme(), light: 'paper', dark: 'custom:nord' }
    expect(pickTheme(theme, [nord], false).id).toBe('paper')
    expect(pickTheme(theme, [nord], true).id).toBe('custom:nord')
  })
  it('falls back to the default when the theme is gone or has the other appearance', () => {
    expect(pickTheme({ ...loadTheme(), light: 'gone', dark: 'custom:nord' }, [], true).id).toBe('dark')
    expect(pickTheme({ ...loadTheme(), light: 'midnight', dark: 'paper' }, [], false).id).toBe('light')
    expect(pickTheme({ ...loadTheme(), light: 'midnight', dark: 'paper' }, [], true).id).toBe('dark')
  })
})

describe('loadTheme', () => {
  beforeEach(() => localStorage.clear())
  const defaults = { mode: 'system', light: 'light', dark: 'dark', transparency: 70, blur: 20 }

  it('starts from the defaults', () => {
    expect(loadTheme()).toEqual(defaults)
    localStorage.setItem('gitdeck.theme', '{ broken')
    expect(loadTheme()).toEqual(defaults)
  })
  it('keeps valid saved fields and drops the rest', () => {
    localStorage.setItem('gitdeck.theme', JSON.stringify({ mode: 'dark', light: 'paper', dark: 'midnight' }))
    expect(loadTheme()).toEqual({ ...defaults, mode: 'dark', light: 'paper', dark: 'midnight' })
    localStorage.setItem('gitdeck.theme', JSON.stringify({ mode: 'neon', light: 'paper', dark: 5 }))
    expect(loadTheme()).toEqual({ ...defaults, light: 'paper' })
  })
  it.each([
    [{ transparency: 0, blur: 0 }, { transparency: 0, blur: 0 }],
    [{ transparency: 100, blur: 60 }, { transparency: 100, blur: 60 }],
    [{ transparency: 101, blur: -1 }, { transparency: 70, blur: 20 }],
    [{ transparency: '50', blur: null }, { transparency: 70, blur: 20 }],
  ])('keeps the window glass %j only within its range', (saved, loaded) => {
    localStorage.setItem('gitdeck.theme', JSON.stringify(saved))
    expect(loadTheme()).toEqual({ ...defaults, ...loaded })
  })
})
