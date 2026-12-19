import { useEffect, useRef } from 'react'
import { MergeView } from '@codemirror/merge'
import { Compartment, EditorState } from '@codemirror/state'
import { Decoration, EditorView, lineNumbers } from '@codemirror/view'
import { highlight, type ColorRange } from './highlight'

/** Both versions together past this many characters stay uncolored: Shiki would hold the window up. */
const HIGHLIGHT_CHARS = 200_000

const look = {
  '&': { backgroundColor: 'var(--code)', color: 'var(--foreground)' },
  '.cm-scroller': { fontFamily: 'var(--font-code)', fontSize: 'var(--code-font-size, 11.5px)', lineHeight: '1.65' },
  '.cm-gutters': { backgroundColor: 'var(--code)', color: 'var(--muted-foreground)', border: 'none' },
}

function colorMarks(ranges: ColorRange[]) {
  const marks = new Map<string, Decoration>()
  const mark = (color: string) => marks.get(color) ?? marks.set(color, Decoration.mark({ attributes: { style: `color:${color}` } })).get(color)!
  return EditorView.decorations.of(Decoration.set(ranges.map(range => mark(range.color).range(range.from, range.to))))
}

/** The gutter for a side whose rows are not lines 1, 2, 3… of the file: its own numbers, and ⋯ for a gap. */
function numbered(lines?: (number | null)[]) {
  if (!lines) return lineNumbers()
  // CodeMirror sizes the gutter with a number past the last row: the last number is the widest.
  return lineNumbers({ formatNumber: row => lines[row - 1] === null ? '⋯' : String(lines[row - 1] ?? lines.at(-1) ?? '') })
}

/** Read-only side-by-side diff. `original` and `modified` use \n line ends. `lines` numbers the rows of partial text. */
export default function ChangeDiff({ path, original, modified, lines }: {
  path: string
  original: string
  modified: string
  lines?: { original: (number | null)[]; modified: (number | null)[] }
}) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dark = document.documentElement.classList.contains('dark')
    const colors = new Compartment()
    const extensions = [EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.theme(look, { dark }), colors.of([])]
    const view = new MergeView({
      parent: host.current!,
      a: { doc: original, extensions: [extensions, numbered(lines?.original)] },
      b: { doc: modified, extensions: [extensions, numbered(lines?.modified)] },
      collapseUnchanged: { margin: 3, minSize: 4 },
    })
    let live = true
    // The text shows at once; colors arrive when Shiki has loaded the grammar.
    if (original.length + modified.length <= HIGHLIGHT_CHARS) {
      for (const [editor, text] of [[view.a, original], [view.b, modified]] as const) {
        highlight(text, path, dark).then(
          ranges => { if (live && ranges.length) editor.dispatch({ effects: colors.reconfigure(colorMarks(ranges)) }) },
          () => { /* A grammar that fails leaves the text uncolored. */ },
        )
      }
    }
    return () => { live = false; view.destroy() }
  }, [path, original, modified, lines])

  // Focusable so the keyboard scrolls the dialog.
  return <div ref={host} tabIndex={0} role="group" aria-label={`Changes in ${path}`}
    className="overflow-hidden rounded-md border border-border-subtle outline-none focus-visible:ring-2 focus-visible:ring-ring" />
}
