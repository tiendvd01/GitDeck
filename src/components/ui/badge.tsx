import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/** Status badges and chips: 18px, colored text on a see-through tint of its color. */
const badgeVariants = cva(
  'inline-flex h-[18px] max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-[7px] text-[11px] leading-4 font-medium [&>svg]:size-[11px] [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        chip: 'bg-secondary text-foreground',
        neutral: 'bg-secondary text-subtle-foreground',
        // theme.ts measures the contrast of these tints (CHIP_TINT): keep the percentage the same in both.
        accent: 'bg-primary/12 font-semibold text-primary',
        success: 'bg-success/12 text-success',
        danger: 'bg-destructive/12 text-destructive',
        warning: 'bg-warning/12 text-warning',
        violet: 'bg-violet/12 text-violet',
        draft: 'bg-draft/12 text-draft',
        count: 'min-w-[18px] justify-center bg-primary-solid px-1.5 font-semibold text-primary-foreground',
      },
    },
    defaultVariants: { variant: 'chip' },
  },
)

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>

export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
