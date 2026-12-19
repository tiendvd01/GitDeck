/** The line number of each row of a diff side; null for the blank row between two hunks. */
export type DiffLines = (number | null)[]

/**
 * Both sides of a unified diff patch as GitHub sends it for a pull request file: its hunks only,
 * with a blank row between two hunks, and the file's own line number for every row.
 */
export function patchSides(patch: string) {
  const original: string[] = [], modified: string[] = []
  const lines = { original: [] as DiffLines, modified: [] as DiffLines }
  let a = 0, b = 0
  for (const line of patch.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (hunk) {
      // A blank row, not the @@ line itself: that would throw the syntax colors off.
      if (original.length || modified.length) { original.push(''); modified.push(''); lines.original.push(null); lines.modified.push(null) }
      a = Number(hunk[1]); b = Number(hunk[2])
    } else if (line[0] === '-') { original.push(line.slice(1)); lines.original.push(a++) }
    else if (line[0] === '+') { modified.push(line.slice(1)); lines.modified.push(b++) }
    else if (line[0] === ' ') { original.push(line.slice(1)); modified.push(line.slice(1)); lines.original.push(a++); lines.modified.push(b++) }
    // Anything else is "\ No newline at end of file".
  }
  return { original: original.join('\n'), modified: modified.join('\n'), lines }
}
