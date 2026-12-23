import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/** Status badges and chips: 18px, colored text on an opaque tint of its color, so it reads the same on any row or button. */
const badgeVariants = cva(
  'inline-flex h-[18px] max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-[5px] px-1.5 text-[11px] leading-4 font-medium [&>svg]:size-[11px] [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        chip: 'bg-secondary text-foreground',
        neutral: 'bg-secondary text-subtle-foreground',
        // theme.ts measures the contrast of these tints: keep the percentages the same in both.
        accent: 'bg-[color-mix(in_srgb,var(--primary)_13%,var(--background))] font-semibold text-primary',
        success: 'bg-[color-mix(in_srgb,var(--success)_13%,var(--background))] text-success',
        danger: 'bg-[color-mix(in_srgb,var(--destructive)_12%,var(--background))] text-destructive',
        warning: 'bg-[color-mix(in_srgb,var(--warning)_14%,var(--background))] text-warning',
        violet: 'bg-[color-mix(in_srgb,var(--violet)_13%,var(--background))] text-violet',
        draft: 'bg-[color-mix(in_srgb,var(--draft)_14%,var(--background))] text-draft',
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
