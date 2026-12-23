import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { AppDialog } from './app-dialog'
import { Notice } from './notice'

export type FormDialogState = {
  busy: boolean
  error: string
  onClose: () => void
  onSave: (fields: FormData) => void
}

export function FormDialog({ title, submitLabel = 'Save', busyLabel = 'Saving…', danger, children, busy, error, onClose, onSave }: FormDialogState & {
  title: string
  /** The form removes something, so its button is not the filled one. */
  danger?: boolean
  submitLabel?: string
  busyLabel?: string
  children: ReactNode
}) {
  return <AppDialog title={title} onClose={onClose} busy={busy}>
    <form className="grid gap-3.5" onSubmit={event => {
      event.preventDefault()
      if (!busy) onSave(new FormData(event.currentTarget))
    }}>
      {children}
      {error && <Notice notice={{ message: error, error: true }} />}
      <DialogFooter className="mt-1">
        <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant={danger ? 'outline' : 'default'} className={danger ? 'text-destructive' : undefined} disabled={busy}>{busy ? busyLabel : submitLabel}</Button>
      </DialogFooter>
    </form>
  </AppDialog>
}
