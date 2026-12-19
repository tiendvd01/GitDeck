import { lazy, Suspense, useEffect, useState } from 'react'
import { AppDialog } from '@/components/shared/app-dialog'
import { Notice } from '@/components/shared/notice'
import { errorText } from '@/lib/format'

// CodeMirror and Shiki load when the first diff opens.
const ChangeDiff = lazy(() => import('./change-diff'))

/** Both versions of a file. `message` stands in for them; `lines` numbers the rows when they are only parts of the file. */
export type DiffContent = {
  original: string
  modified: string
  message?: string
  lines?: { original: (number | null)[]; modified: (number | null)[] }
}

// CodeMirror counts every line end as one character; one form keeps Shiki's offsets in step with it.
const unixLines = (text: string) => text.replace(/\r\n?/g, '\n')

/** The changes of one file, read once when the dialog opens. */
export function ChangeDialog({ title, read, onClose }: { title: string; read: () => Promise<DiffContent>; onClose: () => void }) {
  const [state, setState] = useState<{ diff?: DiffContent; error?: string }>({})
  useEffect(() => {
    let live = true
    read().then(
      diff => { if (live) setState({ diff: { ...diff, original: unixLines(diff.original), modified: unixLines(diff.modified) } }) },
      error => { if (live) setState({ error: errorText(error) }) },
    )
    return () => { live = false }
  }, []) // once: the dialog shows the file as it was when opened

  const { diff, error } = state
  const reading = <p className="text-xs text-muted-foreground">Reading changes…</p>
  return <AppDialog wide title={title} onClose={onClose}>
    {error ? <Notice notice={{ message: error, error: true }} />
      : !diff ? reading
      : diff.message ? <p className="text-xs">{diff.message}</p>
      : diff.original === diff.modified ? <p className="text-xs">No differences.</p>
      : <Suspense fallback={reading}><ChangeDiff path={title} original={diff.original} modified={diff.modified} lines={diff.lines} /></Suspense>}
  </AppDialog>
}
