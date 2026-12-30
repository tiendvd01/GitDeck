import type { ComponentProps } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { cn } from '@/lib/utils'

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger
export const PopoverClose = PopoverPrimitive.Close

export function PopoverContent({ className, align = 'center', sideOffset = 6, collisionPadding = 10, ...props }: ComponentProps<typeof PopoverPrimitive.Content>) {
  return <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content data-slot="popover-content" align={align} sideOffset={sideOffset} collisionPadding={collisionPadding} className={cn(
      'z-40 w-64 origin-(--radix-popover-content-transform-origin) rounded-float glass-float p-3 text-popover-foreground outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95',
      className,
    )} {...props} />
  </PopoverPrimitive.Portal>
}

/** A command in a popover menu: full width, 28px, icon then label then an optional key. */
export function MenuItem({ className, ...props }: ComponentProps<'button'>) {
  return <PopoverPrimitive.Close asChild>
    <button type="button" className={cn(
      'flex h-7 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] text-foreground outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-[14px] [&_svg]:shrink-0 [&_svg]:text-subtle-foreground [&_.kbd]:ml-auto',
      className,
    )} {...props} />
  </PopoverPrimitive.Close>
}
