import { useRef, type ReactNode } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

export function AppDialog({ title, children, onClose, side, wide, busy = false }: {
  title: string
  children: ReactNode
  onClose: () => void
  side?: 'right'
  /** For content that needs the width, such as a diff. */
  wide?: boolean
  busy?: boolean
}) {
  const previousFocus = useRef<HTMLElement | null>(null)
  const content = useRef<HTMLDivElement>(null)

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent side={side} className={wide ? 'max-w-[1400px]' : undefined} closeDisabled={busy} aria-describedby={undefined}
      onOpenAutoFocus={event => {
        const active = document.activeElement
        previousFocus.current = active instanceof HTMLElement ? active : null
        const firstField = content.current?.querySelector<HTMLElement>('[data-initial-focus]')
        if (firstField) {
          event.preventDefault()
          firstField.focus()
        }
      }}
      onCloseAutoFocus={event => {
        if (previousFocus.current?.isConnected) {
          event.preventDefault()
          previousFocus.current.focus()
        }
      }}>
      <header className="flex min-h-12 shrink-0 items-center border-b px-4 py-2.5 pr-12">
        <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
      </header>
      <div ref={content} className="min-h-0 overflow-y-auto overscroll-contain p-4">{children}</div>
    </DialogContent>
  </Dialog>
}
