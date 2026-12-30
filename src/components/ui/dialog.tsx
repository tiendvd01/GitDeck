import type { ComponentProps } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '@/lib/utils'
import { IconButton } from './button'

export const Dialog = DialogPrimitive.Root

const spring = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 } as const
const fade = { duration: 0.18, ease: 'easeOut' } as const

/**
 * Animated with motion. Callers render it inside AnimatePresence and unmount
 * it to close, so the exit animation plays before it leaves.
 */
export function DialogContent({ className, children, side, closeDisabled, ...props }: ComponentProps<typeof DialogPrimitive.Content> & {
  side?: 'right'
  closeDisabled?: boolean
}) {
  const sheet = side === 'right'
  return <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay asChild>
      <motion.div data-slot="dialog-overlay" className="fixed inset-0 z-50 bg-scrim/30"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} />
    </DialogPrimitive.Overlay>
    <DialogPrimitive.Content asChild {...props}>
      <motion.div data-slot={sheet ? 'sheet-content' : 'dialog-content'} className={cn(
        'glass-float fixed z-50 flex flex-col overflow-hidden bg-glass-float text-popover-foreground outline-none',
        sheet
          ? 'inset-y-0 right-0 w-full max-w-[440px]'
          : 'left-1/2 top-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-[20px]',
        className,
      )}
        initial={sheet ? { x: '100%' } : { opacity: 0, scale: 0.96, y: 8 }}
        animate={sheet ? { x: 0 } : { opacity: 1, scale: 1, y: 0 }}
        exit={sheet ? { x: '100%', transition: { duration: 0.2, ease: 'easeIn' } } : { opacity: 0, scale: 0.97, y: 4, transition: fade }}
        transition={spring}>
        {children}
        <DialogPrimitive.Close asChild>
          <IconButton className="absolute top-2.5 right-2.5" label="Close" disabled={closeDisabled}><X size={16} /></IconButton>
        </DialogPrimitive.Close>
      </motion.div>
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="dialog-title" className={cn('text-sm font-semibold', className)} {...props} />
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="dialog-footer" className={cn('flex flex-wrap justify-end gap-2', className)} {...props} />
}
