import type { ComponentProps } from 'react'
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group'
import { cn } from '@/lib/utils'

/** Segmented control: a 26px track with raised 22px segments. */
export function ToggleGroup({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" className={cn('inline-flex max-w-full shrink-0 items-center gap-0.5 rounded-[7px] bg-secondary p-0.5', className)} {...props} />
}

export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" className={cn(
    'inline-flex h-[22px] flex-1 items-center justify-center gap-[5px] whitespace-nowrap rounded-[5px] px-[9px] text-xs font-medium text-subtle-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.14),0_0_0_.5px_var(--border)] [&_svg]:size-[13px] [&_svg]:shrink-0',
    className,
  )} {...props} />
}
