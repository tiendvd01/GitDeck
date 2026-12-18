import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/utils'

export const controlStyles = 'h-7 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive'

export const Input = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<'input'>>(function Input(
  { className, ...props }, ref,
) {
  return <input ref={ref} data-slot="input" className={cn(controlStyles, className)} {...props} />
})
