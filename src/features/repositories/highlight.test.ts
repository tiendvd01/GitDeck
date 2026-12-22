import { describe, expect, it, vi } from 'vitest'
import { highlight, languageOf, tokenLines } from './highlight'

// Shiki leaves the rest of a line uncolored after 500 ms, which a busy machine can take. This clock stands still.
vi.useFakeTimers({ toFake: ['Date'] })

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

  it('colors the keyword on every line with the theme variable, at offsets into the text', async () => {
    const ranges = await highlight(code, 'a.ts')
    const keywords = ranges.filter(range => code.slice(range.from, range.to) === 'const')
    expect(keywords.map(range => range.from)).toEqual([0, code.indexOf('const other')])
    expect(keywords[0].color).toBe('var(--token-keyword)')
    expect(ranges.find(range => code.slice(range.from, range.to).includes('yes'))?.color).toMatch(/^var\(--token-string/)
  })

  it('leaves an unknown language uncolored', async () => {
    expect(await highlight(code, 'notes.xyz')).toEqual([])
  })
})

describe('tokenLines', () => {
  it('returns the tokens of each line, plain text without a color', async () => {
    const lines = await tokenLines('x = 1\n# note', 'a.py')
    expect(lines).toHaveLength(2)
    expect(lines.map(line => line.map(token => token.text).join(''))).toEqual(['x = 1', '# note'])
    expect(lines[0][0].color).toBeUndefined()
    expect(lines[1].some(token => token.color === 'var(--token-comment)')).toBe(true)
  })
})
