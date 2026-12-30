import type { ProjectBoard, ProjectCard, ProjectIteration, ProjectOption } from '@/api'
import { dateText, dayOf, pickFields, type SavedFields } from './project-timeline'

/* What the chosen GitHub project says about an item: its status, its sprint, when it is due and how much it matters. */

/** The names of the project's fields GitDeck uses, null for one the project does not have. */
export type PlanFields = { status: string; iteration: string | null; deadline: string | null; priority: string | null }

/** `saved` is what the user chose in the timeline's Fields menu, so both go by the same deadline and sprint. */
export function planFields(board: ProjectBoard, saved?: SavedFields): PlanFields {
  const { iteration, end } = pickFields(board.fields, saved)
  return { status: board.field, iteration, deadline: end, priority: board.fields.selects.find(select => /priority/i.test(select.name))?.name ?? null }
}

export type Due = { text: string; tone: 'late' | 'soon' | 'later' }

/** A deadline in words; the year only when it is more than half a year away. */
export function dueOf(deadline: string, today: number): Due {
  const day = dayOf(deadline)
  const days = day - today
  return { text: days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dateText(day, Math.abs(days) > 180), tone: days < 0 ? 'late' : days < 2 ? 'soon' : 'later' }
}

export const lastDay = (iteration: ProjectIteration) => dayOf(iteration.startDate) + iteration.duration - 1

export type Plan = {
  /** The id of its group in Assigned to me. */
  section: string
  status?: ProjectOption
  priority?: ProjectOption
  /** The place of its priority among the field's options, the first being the most urgent. */
  rank: number
  deadline?: string
  /** Its deadline, or the sprint it was left in. */
  due?: Due
}
export type PlanSection = { id: string; title: string; hint?: string; late?: boolean }

/** The plan of each item by URL, and the groups of Assigned to me: none in a project without a deadline or a sprint. */
export function planItems(board: ProjectBoard, fields: PlanFields, today: number): { plans: Map<string, Plan>; sections?: PlanSection[] } {
  const iterations = board.fields.iterations.find(field => field.name === fields.iteration)?.iterations ?? []
  const current = iterations.find(iteration => dayOf(iteration.startDate) <= today && lastDay(iteration) >= today)
  const next = iterations.find(iteration => dayOf(iteration.startDate) > today)
  const options = (name: string | null) => board.fields.selects.find(select => select.name === name)?.options ?? []
  const statuses = options(fields.status)
  const priorities = options(fields.priority)

  const planOf = (card: ProjectCard): Plan => {
    const deadline = fields.deadline ? card.dates[fields.deadline] : undefined
    const iteration = fields.iteration ? card.iterations[fields.iteration] : undefined
    const due = deadline ? dueOf(deadline, today)
      : iteration && lastDay(iteration) < today ? { text: `${iteration.title} ended`, tone: 'late' as const } : undefined
    const rank = priorities.findIndex(option => option.id === card.options[fields.priority ?? ''])
    return {
      section: due?.tone === 'late' ? 'overdue' : iteration && iteration.id === current?.id ? 'current' : iteration && iteration.id === next?.id ? 'next' : 'unscheduled',
      status: statuses.find(option => option.id === card.options[fields.status]),
      priority: priorities[rank], rank: rank < 0 ? priorities.length : rank, deadline, due,
    }
  }
  const name = fields.iteration?.toLowerCase()
  return {
    plans: new Map(board.cards.flatMap(card => card.url ? [[card.url, planOf(card)]] : [])),
    sections: fields.deadline || fields.iteration ? [
      { id: 'overdue', title: 'Overdue', late: true },
      { id: 'current', title: `This ${name}`, hint: current && `${current.title} · until ${dateText(lastDay(current))}` },
      { id: 'next', title: `Next ${name}`, hint: next && `${next.title} · from ${dateText(dayOf(next.startDate))}` },
      { id: 'unscheduled', title: 'Everything else' },
    ] : undefined,
  }
}
