export function relativeTime(date: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`
  const days = Math.floor(minutes / 1440)
  if (days < 60) return `${days}d ago`
  // Twelve months of 30 days end before the year does.
  if (days < 365) return `${Math.min(11, Math.floor(days / 30))}mo ago`
  return `${Math.floor(days / 365)}y ago`
}

/** Compact age for list rows: "now", "4m", "1h", "2d", then the date, with the year when it is not this one. */
export function shortTime(date: string) {
  const time = new Date(date)
  const minutes = Math.max(0, Math.floor((Date.now() - time.getTime()) / 60_000))
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`
  if (minutes < 14 * 1440) return `${Math.floor(minutes / 1440)}d`
  return shortDate(time)
}

function shortDate(time: Date) {
  const thisYear = time.getFullYear() === new Date().getFullYear()
  return time.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: thisYear ? undefined : 'numeric' })
}

/** The time of day: "17:00". */
export function clockTime(date: string) {
  return new Date(date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/** A future moment in words: "17:00", "Tomorrow 09:00", "Mon 09:00", then the date as in `shortTime`. */
export function untilTime(date: string) {
  const time = new Date(date)
  const now = new Date()
  const clock = clockTime(date)
  const days = Math.round((startOfDay(time) - startOfDay(now)) / 86_400_000)
  if (days <= 0) return clock
  if (days === 1) return `Tomorrow ${clock}`
  if (days < 7) return `${time.toLocaleDateString(undefined, { weekday: 'short' })} ${clock}`
  return shortDate(time)
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** A count with its noun: "1 file", "3 files". */
export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

/** The repository part of a slug, or the whole slug when another one of `slugs` has the same repository part. */
export function repoName(slug: string, slugs: readonly string[]) {
  const name = slug.slice(slug.indexOf('/') + 1)
  return slugs.some(other => other !== slug && other.endsWith(`/${name}`)) ? slug : name
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
