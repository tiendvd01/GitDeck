import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border border-primary-solid bg-primary-solid text-primary-foreground hover:brightness-110 [&_.kbd]:border-primary-foreground/55 [&_.kbd]:bg-transparent [&_.kbd]:text-primary-foreground',
        outline: 'border border-border bg-background text-foreground hover:bg-accent',
        ghost: 'text-subtle-foreground hover:bg-accent hover:text-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-[26px] px-[9px]',
        sm: 'h-6 px-2 text-[11.5px]',
        lg: 'h-8 px-3 text-[13px]',
        icon: 'size-7',
        'icon-sm': 'size-[22px]',
        inline: 'h-auto px-0',
      },
    },
    defaultVariants: { variant: 'outline', size: 'default' },
  },
)

type ButtonProps = ComponentPropsWithoutRef<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { asChild, className, variant, size, type = 'button', ...props }, ref,
) {
  const Component = asChild ? Slot : 'button'
  return <Component ref={ref} type={type} data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
})

type IconButtonProps = Omit<ComponentPropsWithoutRef<typeof Button>, 'variant' | 'aria-label' | 'title'> & { label: string; title?: string }

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, title, size = 'icon', ...props }, ref,
) {
  return <Button ref={ref} variant="ghost" size={size} aria-label={label} title={title ?? label} {...props} />
})
