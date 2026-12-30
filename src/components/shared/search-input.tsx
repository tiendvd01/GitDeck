import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { LoaderCircle, Search, X } from 'lucide-react'
import { IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type SearchInputProps = ComponentPropsWithoutRef<'input'> & {
  shortcut?: string
  /** Clears the text; the button for it takes the place of the key hint while there is text. */
  onClear?: () => void
  busy?: boolean
  containerClassName?: string
}

/** A search field with an optional key hint and progress indicator. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { className, containerClassName, shortcut, onClear, busy, ...props }, ref,
) {
  const Icon = busy ? LoaderCircle : Search
  return <div className={cn('group relative flex h-[26px] min-w-0 items-center rounded-full bg-well text-xs shadow-[inset_0_0_0_0.5px_var(--line)] focus-within:ring-2 focus-within:ring-ring', containerClassName)}>
    <Icon size={14} aria-hidden="true" className={cn('pointer-events-none absolute left-2.5', busy ? 'text-primary motion-safe:animate-spin' : 'text-muted-foreground')} />
    <input ref={ref} type="search" className={cn('h-full w-full min-w-0 rounded-full bg-transparent pl-[30px] pr-2.5 text-foreground outline-none [&::-webkit-search-cancel-button]:hidden', (shortcut || onClear) && 'pr-9', className)} {...props} />
    {onClear && props.value ? <IconButton size="icon-sm" className="absolute right-0.5" label="Clear text" onClick={event => {
      event.currentTarget.parentElement?.querySelector('input')?.focus()
      onClear()
    }}><X size={13} /></IconButton>
      : shortcut && <kbd aria-hidden="true" className="kbd pointer-events-none absolute right-2.5 group-focus-within:hidden">{shortcut}</kbd>}
  </div>
})
