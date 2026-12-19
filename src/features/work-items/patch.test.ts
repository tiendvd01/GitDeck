import { describe, expect, it } from 'vitest'
import { patchSides } from './patch'

describe('patchSides', () => {
  it('splits a hunk into both sides with the file line numbers', () => {
    expect(patchSides('@@ -10,3 +10,3 @@ fn main() {\n a = 1\n-b = 2\n+b = 3\n c = 4')).toEqual({
      original: 'a = 1\nb = 2\nc = 4',
      modified: 'a = 1\nb = 3\nc = 4',
      lines: { original: [10, 11, 12], modified: [10, 11, 12] },
    })
  })

  it('puts a blank row without a number between two hunks', () => {
    const sides = patchSides('@@ -10,2 +10,3 @@\n a\n+new\n b\n@@ -200,2 +201,1 @@\n-gone\n z')
    expect(sides.original).toBe('a\nb\n\ngone\nz')
    expect(sides.modified).toBe('a\nnew\nb\n\nz')
    expect(sides.lines).toEqual({ original: [10, 11, null, 200, 201], modified: [10, 11, 12, null, 201] })
  })

  it('leaves the left side empty for an added file and skips the no-newline marker', () => {
    expect(patchSides('@@ -0,0 +1,2 @@\n+one\n+two\n\\ No newline at end of file')).toEqual({
      original: '', modified: 'one\ntwo', lines: { original: [], modified: [1, 2] },
    })
  })
})
