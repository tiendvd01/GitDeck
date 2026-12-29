import { useEffect, useMemo, useState } from 'react'
import { api, type ItemDetails, type PullFilePatch } from '@/api'
import { tokenLines, type CodeToken } from '@/features/repositories/highlight'
import { errorText } from '@/lib/format'
import { cn } from '@/lib/utils'
import { patchRows, type PatchRow } from './patch'

/** A file whose patch has more rows than this starts folded, as GitHub does with large diffs. */
export const LARGE_PATCH_ROWS = 500
/** Past this many characters a patch stays uncolored: Shiki would hold the window up. */
const HIGHLIGHT_CHARS = 200_000

// The patches of the pull request last opened: one request serves its Code tab until the pull request is updated.
let cached: { key: string; files: Promise<PullFilePatch[]> } | undefined

function patches(url: string, updatedAt: string) {
  const key = `${url}|${updatedAt}`
  if (cached?.key !== key) {
    const files = api.pullFiles(url)
    cached = { key, files }
    // A failed read is not kept: the next try asks GitHub again.
    files.catch(() => { if (cached?.files === files) cached = undefined })
  }
  return cached.files
}

/** Each file's patch, by path (null when GitHub sent none), read when the Code tab opens. The last ones stay, `outdated`, while they are read again. */
export function usePullPatches(details: ItemDetails) {
  const [state, setState] = useState<{ files?: Map<string, string | null>; updatedAt?: string; error?: string }>({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    setState(current => ({ ...current, error: undefined }))
    patches(details.url, details.updatedAt).then(
      files => { if (live) setState({ files: new Map(files.map(file => [file.path, file.patch])), updatedAt: details.updatedAt }) },
      error => { if (live) setState(current => ({ ...current, error: errorText(error) })) },
    )
    return () => { live = false }
  }, [details.url, details.updatedAt, attempt])
  return { files: state.files, error: state.error, outdated: state.updatedAt !== details.updatedAt, retry: () => setAttempt(count => count + 1) }
}

const noPatch = 'GitHub has no text diff for this file: it is binary, too large or only renamed. Open the pull request on GitHub to see it.'
const tones: Record<PatchRow['kind'], string> = {
  hunk: 'bg-muted text-muted-foreground',
  context: '',
  // theme.ts measures code on these tints: keep the percentages the same in both.
  add: 'bg-[color-mix(in_srgb,var(--success)_10%,var(--code))]',
  del: 'bg-[color-mix(in_srgb,var(--destructive)_10%,var(--code))]',
}
const signs: Record<PatchRow['kind'], string> = { hunk: '', context: ' ', add: '+', del: '-' }

/** One file's changes as a unified diff, colored with the theme's code colors. */
export function PatchView({ id, path, patch }: { id: string; path: string; patch: string | null | undefined }) {
  const rows = useMemo(() => patch ? patchRows(patch) : [], [patch])
  const [highlight, setHighlight] = useState<{ rows: PatchRow[]; lines: CodeToken[][] }>()
  useEffect(() => {
    // A hunk header is colored as an empty line, so the grammar does not read it as code.
    const text = rows.map(row => row.kind === 'hunk' ? '' : row.text).join('\n')
    if (!rows.length || text.length > HIGHLIGHT_CHARS) return
    let live = true
    tokenLines(text, path).then(lines => { if (live) setHighlight({ rows, lines }) }, () => { /* A grammar that fails leaves the text uncolored. */ })
    return () => { live = false }
  }, [rows, path])

  // The tokens carry the text, so those of an earlier patch must not be drawn.
  const colors = highlight?.rows === rows ? highlight.lines : []
  if (!patch) return <p id={id} className="px-1.5 pb-2 text-xs text-muted-foreground">{patch === null ? noPatch : null}</p>
  return <div id={id} className="mb-3 overflow-x-auto rounded-md border border-border-subtle bg-code">
    <table aria-label={`Changes in ${path}`} className="w-max min-w-full border-collapse font-mono text-[length:var(--code-font-size,11.5px)] leading-[1.65]">
      <tbody>
        {rows.map((row, index) => <tr key={index} className={tones[row.kind]}>
          <td className="w-px px-2 text-right text-subtle-foreground tabular-nums select-none">{row.old}</td>
          <td className="w-px px-2 text-right text-subtle-foreground tabular-nums select-none">{row.new}</td>
          <td className="pr-4 whitespace-pre">
            <span className="inline-block w-4 text-center select-none">{signs[row.kind]}</span>
            {row.kind === 'hunk' || !colors[index] ? row.text
              : colors[index].map((token, at) => <span key={at} style={token.color ? { color: token.color } : undefined}>{token.text}</span>)}
          </td>
        </tr>)}
      </tbody>
    </table>
  </div>
}
