import { describe, expect, it } from 'vitest'
import { patchRows } from './patch'

describe('patchRows', () => {
  it('keeps the order of the patch and numbers each line in the old and the new version', () => {
    expect(patchRows('@@ -10,3 +10,3 @@ fn main() {\n a = 1\n-b = 2\n+b = 3\n c = 4')).toEqual([
      { kind: 'hunk', text: '@@ -10,3 +10,3 @@ fn main() {', old: null, new: null },
      { kind: 'context', text: 'a = 1', old: 10, new: 10 },
      { kind: 'del', text: 'b = 2', old: 11, new: null },
      { kind: 'add', text: 'b = 3', old: null, new: 11 },
      { kind: 'context', text: 'c = 4', old: 12, new: 12 },
    ])
  })

  it('starts every hunk with its header and its own numbers', () => {
    const rows = patchRows('@@ -10,2 +10,3 @@\n a\n+new\n b\n@@ -200,2 +201,1 @@\n-gone\n z')
    expect(rows.filter(row => row.kind === 'hunk').map(row => row.text)).toEqual(['@@ -10,2 +10,3 @@', '@@ -200,2 +201,1 @@'])
    expect(rows[5]).toEqual({ kind: 'del', text: 'gone', old: 200, new: null })
    expect(rows[6]).toEqual({ kind: 'context', text: 'z', old: 201, new: 201 })
  })

  it('numbers an added file from 1, skips the no-newline marker and drops \\r', () => {
    expect(patchRows('@@ -0,0 +1,2 @@\r\n+one\r\n+two\n\\ No newline at end of file')).toEqual([
      { kind: 'hunk', text: '@@ -0,0 +1,2 @@', old: null, new: null },
      { kind: 'add', text: 'one', old: null, new: 1 },
      { kind: 'add', text: 'two', old: null, new: 2 },
    ])
  })
})
