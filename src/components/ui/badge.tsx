import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/** Status badges and chips: 18px, colored text on the same color at 13%. */
const badgeVariants = cva(
  'inline-flex h-[18px] max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-[5px] px-1.5 text-[11px] leading-none font-medium [&>svg]:size-[11px] [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        chip: 'bg-secondary text-foreground',
        neutral: 'bg-secondary text-subtle-foreground',
        accent: 'bg-primary/13 font-semibold text-primary',
        success: 'bg-success/13 text-success',
        danger: 'bg-destructive/12 text-destructive',
        warning: 'bg-warning/14 text-warning',
        violet: 'bg-violet/13 text-violet',
        draft: 'bg-draft/14 text-draft',
        count: 'min-w-[18px] justify-center rounded-full bg-primary-solid px-1.5 font-semibold text-primary-foreground',
      },
    },
    defaultVariants: { variant: 'chip' },
  },
)

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>

export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
