import { lazy, Suspense, useEffect, useState } from 'react'
import { api, type FileDiff, type GitChange } from '@/api'
import { AppDialog } from '@/components/shared/app-dialog'
import { Notice } from '@/components/shared/notice'
import { errorText } from '@/lib/format'

// CodeMirror and Shiki load when the first diff opens.
const ChangeDiff = lazy(() => import('./change-diff'))

const unavailable: Record<NonNullable<FileDiff['unavailable']>, string> = {
  binary: 'Binary file. GitDeck shows changes for text files only.',
  'too-large': 'This file is larger than 1 MB. Open it in your editor to see the changes.',
}

// CodeMirror counts every line end as one character; one form keeps Shiki's offsets in step with it.
const unixLines = (text: string) => text.replace(/\r\n?/g, '\n')

/** The changes of one file of a checkout, read once when the dialog opens. */
export function ChangeDialog({ repoId, change, onClose }: { repoId: number; change: GitChange; onClose: () => void }) {
  const [state, setState] = useState<{ diff?: FileDiff; error?: string }>({})
  useEffect(() => {
    let live = true
    api.gitFileDiff(repoId, change).then(
      diff => { if (live) setState({ diff: { ...diff, original: unixLines(diff.original), modified: unixLines(diff.modified) } }) },
      error => { if (live) setState({ error: errorText(error) }) },
    )
    return () => { live = false }
  }, [repoId, change])

  const { diff, error } = state
  const reading = <p className="text-xs text-muted-foreground">Reading changes…</p>
  return <AppDialog wide title={change.path} onClose={onClose}>
    {error ? <Notice notice={{ message: error, error: true }} />
      : !diff ? reading
      : diff.unavailable ? <p className="text-xs">{unavailable[diff.unavailable]}</p>
      : diff.original === diff.modified ? <p className="text-xs">No differences.</p>
      : <Suspense fallback={reading}><ChangeDiff path={change.path} original={diff.original} modified={diff.modified} /></Suspense>}
  </AppDialog>
}
