import type { Route } from './model'

export type Direction = 'in' | 'out' | 'next' | 'previous'

// How deep a page lies. Login and the entry page are left out: nothing leads into or out of them.
const depths: Partial<Record<Route['page'], number>> = {
  home: 0,
  sodas: 0,
  account: 0,
  admin: 0,
  new: 1,
  calendar: 1,
  results: 1,
  setup: 1,
  day: 2,
  people: 2,
}
const tabs: Route['page'][] = ['calendar', 'results', 'setup']

// Which way a page change goes, told from the two pages alone, so going back is always the reverse.
export function direction(from: Route, to: Route): Direction | null {
  const [a, b] = [depths[from.page], depths[to.page]]
  if (a === undefined || b === undefined) return null
  if (from.testId && to.testId && from.testId !== to.testId) return null
  if (a !== b) return a < b ? 'in' : 'out'
  const step =
    from.date && to.date
      ? to.date.localeCompare(from.date)
      : tabs.includes(from.page) && tabs.includes(to.page)
        ? tabs.indexOf(to.page) - tabs.indexOf(from.page)
        : 0
  return step ? (step > 0 ? 'next' : 'previous') : null
}
