import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { LoaderCircle, Search } from 'lucide-react'
import { cn } from '@/lib/utils'

type SearchInputProps = ComponentPropsWithoutRef<'input'> & {
  shortcut?: string
  busy?: boolean
  containerClassName?: string
}

/** A search field with an optional key hint and progress indicator. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { className, containerClassName, shortcut, busy, ...props }, ref,
) {
  const Icon = busy ? LoaderCircle : Search
  return <div className={cn('group relative flex h-[26px] min-w-0 items-center rounded-md bg-secondary text-xs focus-within:ring-2 focus-within:ring-ring', containerClassName)}>
    <Icon size={14} aria-hidden="true" className={cn('pointer-events-none absolute left-2', busy ? 'text-primary motion-safe:animate-spin' : 'text-muted-foreground')} />
    <input ref={ref} type="search" className={cn('h-full w-full min-w-0 rounded-md bg-transparent pl-[26px] pr-2 text-foreground outline-none [&::-webkit-search-cancel-button]:hidden', shortcut && 'pr-9', className)} {...props} />
    {shortcut && <kbd aria-hidden="true" className="kbd pointer-events-none absolute right-1.5 group-focus-within:hidden">{shortcut}</kbd>}
  </div>
})
