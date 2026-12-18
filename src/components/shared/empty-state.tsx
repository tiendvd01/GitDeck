import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Centered message for an empty pane: inbox zero, no matches, nothing selected. */
export function EmptyState({ icon: Icon, title, description, children }: {
  icon: LucideIcon
  title: string
  description: ReactNode
  children?: ReactNode
}) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
    <span className="mb-1 grid size-10 place-items-center rounded-full bg-secondary text-muted-foreground"><Icon size={19} aria-hidden="true" /></span>
    <h2 className="text-[13px] font-semibold">{title}</h2>
    <p className="max-w-72 text-xs leading-[17px] text-subtle-foreground">{description}</p>
    {children && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{children}</div>}
  </div>
}
