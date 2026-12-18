import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const alertVariants = cva('flex items-center gap-2 rounded-md border px-3 py-2 text-xs leading-relaxed wrap-anywhere', {
  variants: {
    variant: {
      default: 'bg-background text-foreground',
      accent: 'border-primary/20 bg-primary/8 text-foreground',
      success: 'border-success/25 bg-background text-success',
      warning: 'border-warning/30 bg-warning/10 text-foreground',
      destructive: 'border-destructive/25 bg-destructive/8 text-destructive',
    },
  },
  defaultVariants: { variant: 'default' },
})

export function Alert({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props} />
}
