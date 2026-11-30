import type { Entry, Score, TasteTest } from '../shared/types.ts'

export { osloToday } from '../shared/date.ts'
export const dateLabel = (
  date: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) =>
  new Intl.DateTimeFormat('nb-NO', { ...options, timeZone: 'Europe/Oslo' }).format(
    new Date(date.length === 10 ? date + 'T12:00:00Z' : date),
  )
export const longDate = (date: string) =>
  dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })
export const points = (n: number) =>
  n.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many)
export const criteria = [
  ['taste', 'Smak'],
  ['texture', 'Konsistens'],
  ['christmas', 'Julescore'],
] as const
export function mean(scores: Score[], key: 'taste' | 'texture' | 'christmas') {
  return scores.length ? scores.reduce((sum, row) => sum + row[key], 0) / scores.length : null
}
// "1.–24. desember", with the year when asked for or when it is not this year.
export function periodLabel(test: Pick<TasteTest, 'startDate' | 'endDate'>, year = false) {
  const thisYear = String(new Date().getFullYear())
  const withYear =
    year || !test.startDate.startsWith(thisYear) || !test.endDate.startsWith(thisYear)
  return new Intl.DateTimeFormat('nb-NO', {
    day: 'numeric',
    month: 'long',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).formatRange(new Date(test.startDate), new Date(test.endDate))
}
