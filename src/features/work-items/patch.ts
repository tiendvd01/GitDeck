/** One row of a unified diff: a hunk header, or a line with its number in the old and the new version. */
export type PatchRow = { kind: 'hunk' | 'context' | 'add' | 'del'; text: string; old: number | null; new: number | null }

/** The rows of a unified diff patch as GitHub sends it for a pull request file. */
export function patchRows(patch: string): PatchRow[] {
  const rows: PatchRow[] = []
  let a = 0, b = 0
  for (const raw of patch.split('\n')) {
    const line = raw.replace(/\r$/, '')
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (hunk) { a = Number(hunk[1]); b = Number(hunk[2]); rows.push({ kind: 'hunk', text: line, old: null, new: null }) }
    else if (line[0] === '-') rows.push({ kind: 'del', text: line.slice(1), old: a++, new: null })
    else if (line[0] === '+') rows.push({ kind: 'add', text: line.slice(1), old: null, new: b++ })
    else if (line[0] === ' ') rows.push({ kind: 'context', text: line.slice(1), old: a++, new: b++ })
    // Anything else is "\ No newline at end of file".
  }
  return rows
}
