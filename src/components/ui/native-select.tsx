import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { controlStyles } from './input'

export function NativeSelect({ className, children, ...props }: ComponentProps<'select'>) {
  return <span data-slot="native-select-wrapper" className="relative block min-w-0">
    <select data-slot="native-select" className={cn(controlStyles, 'appearance-none pr-7', className)} {...props}>{children}</select>
    <ChevronDown size={13} aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
  </span>
}
