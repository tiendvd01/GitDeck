import { beforeEach, describe, expect, it } from 'vitest'
import { builtinThemes, contrastProblems, loadTheme, parseThemeFile, pickTheme, readThemeFiles, resolveColors, ribbonColors, type ThemeSet } from './theme'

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
    ['a chip', { success: '#1a7f37' }, '4.25:1, success on background with 13% success'],
    ['a line number', { code: '#9a9a9a' }, '2.96:1, subtle-foreground on code with 10% destructive'],
    ['plain code', { code: '#333333' }, '1.66:1, foreground on code'],
  ])('measures the text of %s', (_name, colors, pair) => {
    expect(messages({ ...base, colors })).toContain(`low contrast ${pair} (needs 4.5:1)`)
  })
  it('measures the text color on the chips that take it on a selected row', () => {
    expect(messages({ ...base, foreground: '#707070' })).toContain('low contrast 4.06:1, foreground on background with 14% warning (needs 4.5:1)')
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

describe('ribbonColors', () => {
  const colors = (background: string, foreground: string, muted: string) =>
    resolveColors({ id: 't', name: 't', appearance: 'light', colors: { background, foreground, 'muted-foreground': muted } })

  it.each(builtinThemes.map(set => [set.name, set] as const))('are visible behind the glass of the built-in theme %s', (_name, set) => {
    const { background, ...rest } = resolveColors(set)
    const ribbons = ribbonColors({ background, ...rest }, set.appearance === 'dark')
    expect(ribbons).toHaveLength(3)
    for (const ribbon of ribbons) expect(ribbon).not.toBe(background)
  })
  it('fade as far as faint text on the glass needs, down to the background', () => {
    const [strong] = ribbonColors(colors('#ffffff', '#000000', '#333333'), false)
    const [faded] = ribbonColors(colors('#ffffff', '#000000', '#696969'), false)
    expect(strong).toBe('#a8c8ee')
    expect(parseInt(faded.slice(1, 3), 16)).toBeGreaterThan(parseInt(strong.slice(1, 3), 16))
    expect(ribbonColors(colors('#ffffff', '#000000', '#aaaaaa'), false)).toEqual(['#ffffff', '#ffffff', '#ffffff'])
  })
})

describe('pickTheme', () => {
  const nord: ThemeSet = { id: 'custom:nord', name: 'Nord', appearance: 'dark', colors: { background: '#2e3440', foreground: '#d8dee9' }, custom: true }

  it('uses the theme chosen for the appearance', () => {
    const theme = { mode: 'system' as const, light: 'paper', dark: 'custom:nord' }
    expect(pickTheme(theme, [nord], false).id).toBe('paper')
    expect(pickTheme(theme, [nord], true).id).toBe('custom:nord')
  })
  it('falls back to the default when the theme is gone or has the other appearance', () => {
    expect(pickTheme({ mode: 'system', light: 'gone', dark: 'custom:nord' }, [], true).id).toBe('dark')
    expect(pickTheme({ mode: 'system', light: 'midnight', dark: 'paper' }, [], false).id).toBe('light')
    expect(pickTheme({ mode: 'system', light: 'midnight', dark: 'paper' }, [], true).id).toBe('dark')
  })
})

describe('loadTheme', () => {
  beforeEach(() => localStorage.clear())
  const defaults = { mode: 'system', light: 'light', dark: 'dark' }

  it('starts from the defaults', () => {
    expect(loadTheme()).toEqual(defaults)
    localStorage.setItem('gitdeck.theme', '{ broken')
    expect(loadTheme()).toEqual(defaults)
  })
  it('keeps valid saved fields and drops the rest', () => {
    localStorage.setItem('gitdeck.theme', JSON.stringify({ mode: 'dark', light: 'paper', dark: 'midnight' }))
    expect(loadTheme()).toEqual({ mode: 'dark', light: 'paper', dark: 'midnight' })
    localStorage.setItem('gitdeck.theme', JSON.stringify({ mode: 'neon', light: 'paper', dark: 5 }))
    expect(loadTheme()).toEqual({ mode: 'system', light: 'paper', dark: 'dark' })
  })
})
