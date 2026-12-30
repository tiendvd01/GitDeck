import type { ComponentProps } from 'react'
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group'
import { cn } from '@/lib/utils'

/** Segmented control: a 28px track with raised 24px segments. */
export function ToggleGroup({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" className={cn('inline-flex max-w-full shrink-0 items-center gap-0.5 rounded-full bg-well p-0.5', className)} {...props} />
}

export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" className={cn(
    'inline-flex h-6 flex-1 items-center justify-center gap-[5px] whitespace-nowrap rounded-full px-[11px] text-xs font-medium text-subtle-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-control data-[state=on]:text-foreground data-[state=on]:shadow-[inset_0_1px_0_var(--glass-glint),0_1px_3px_rgba(0,0,0,.18)] [&_svg]:size-[13px] [&_svg]:shrink-0',
    className,
  )} {...props} />
}
