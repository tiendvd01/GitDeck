import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cn } from '@/lib/utils'

export function Card({ asChild, className, ...props }: ComponentProps<'div'> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'div'
  return <Component data-slot="card" className={cn('rounded-lg border bg-card text-card-foreground', className)} {...props} />
}
