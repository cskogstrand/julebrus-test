import type { Score } from '../shared/types'

export const osloToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(new Date())
export const dateLabel = (
  date: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) =>
  new Intl.DateTimeFormat('nb-NO', { ...options, timeZone: 'Europe/Oslo' }).format(
    new Date(date.length === 10 ? date + 'T12:00:00Z' : date),
  )
export const points = (n: number) =>
  n.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const criteria = [
  ['taste', 'Smak'],
  ['texture', 'Konsistens'],
  ['christmas', 'Julescore'],
] as const
export function mean(scores: Score[], key: 'taste' | 'texture' | 'christmas') {
  return scores.length ? scores.reduce((sum, row) => sum + row[key], 0) / scores.length : null
}
