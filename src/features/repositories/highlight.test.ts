import { describe, expect, it } from 'vitest'
import { highlight, languageOf } from './highlight'

describe('languageOf', () => {
  it('reads the language from the extension or the file name', () => {
    expect(languageOf('src/a.tsx')).toBe('tsx')
    expect(languageOf('src-tauri/src/lib.rs')).toBe('rs')
    expect(languageOf('docker/Dockerfile')).toBe('dockerfile')
    expect(languageOf('notes.xyz')).toBeUndefined()
    expect(languageOf('constructor')).toBeUndefined()
  })
})

describe('highlight', () => {
  const code = 'const answer = "yes"\nconst other = 2\n'

  it('colors the keyword on every line, at offsets into the text', async () => {
    const ranges = await highlight(code, 'a.ts', false)
    const keywords = ranges.filter(range => code.slice(range.from, range.to) === 'const')
    expect(keywords.map(range => range.from)).toEqual([0, code.indexOf('const other')])
    expect(keywords[0].color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('uses other colors for the dark theme', async () => {
    const [light, dark] = await Promise.all([highlight(code, 'a.ts', false), highlight(code, 'a.ts', true)])
    expect(dark[0].color).not.toBe(light[0].color)
  })

  it('leaves an unknown language uncolored', async () => {
    expect(await highlight(code, 'notes.xyz', false)).toEqual([])
  })
})
