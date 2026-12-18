import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'

type SearchInputProps = ComponentPropsWithoutRef<'input'> & {
  shortcut?: string
  containerClassName?: string
}

/** The toolbar's filter field: a filled 26px field with a search icon and an optional key hint. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { className, containerClassName, shortcut, ...props }, ref,
) {
  return <div className={cn('group relative flex h-[26px] min-w-0 items-center rounded-md bg-secondary text-xs focus-within:ring-[3px] focus-within:ring-ring/30', containerClassName)}>
    <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-2 text-muted-foreground" />
    <input ref={ref} type="search" className={cn('h-full w-full min-w-0 rounded-md bg-transparent pl-[26px] pr-2 text-foreground outline-none [&::-webkit-search-cancel-button]:hidden', shortcut && 'pr-9', className)} {...props} />
    {shortcut && <kbd aria-hidden="true" className="kbd pointer-events-none absolute right-1.5 group-focus-within:hidden">{shortcut}</kbd>}
  </div>
})
