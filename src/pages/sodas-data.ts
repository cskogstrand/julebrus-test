import type { Entry, Score, TasteTest } from '../../shared/types.ts'
import { sameText } from '../../shared/products.ts'
import { criteriaOf, mean } from '../format.ts'
import type { Criterion } from '../format.ts'
import { placed } from '../../shared/ranking.ts'
import type { Ahead } from '../../shared/ranking.ts'
import { scoreAverage, splitName, unsealed, visibleEntries } from '../model.ts'

export type Level = 'produkt' | 'navn' | 'merke'

// One soda on one door, with its ratings.
export interface Tasting {
  test: TasteTest
  entry: Entry
  brand: string
  name: string
  scores: Score[]
  // The viewer's own.
  mine?: Score
}

export interface CalendarPoint {
  test: TasteTest
  average: number
  count: number
}

export interface SodaRow {
  key: string
  brand: string
  // Empty at brand level.
  name: string
  // The latest tasting: its portrait and facts stand for the row.
  latest: Tasting
  tastings: Tasting[]
  // Distinct products (or unlinked sodas) behind the row.
  products: number
  // One per calendar the row appeared in, oldest first.
  calendars: CalendarPoint[]
  ratings: number
  smell: number | null
  taste: number | null
  texture: number | null
  christmas: number | null
  average: number | null
  mine: number | null
  rank: number | null
  ahead?: Ahead
}

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLocaleLowerCase('nb')

// Whether a calendar's sodas are scored on this criterion.
export const uses = (test: TasteTest, key: Criterion) => criteriaOf(test).some(([own]) => own === key)

export const chronological = (a: TasteTest, b: TasteTest) =>
  a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name, 'nb')

// Every soda the viewer may see that has at least one rating, oldest calendar and door first.
// `manage` says whether the viewer leads the calendar; hidden and closed doors never count.
export function tastings(
  tests: TasteTest[],
  manage: (test: TasteTest) => boolean,
  today: string,
  userId?: string,
) {
  return [...tests].sort(chronological).flatMap((test) => {
    const me = userId && test.participants.find((person) => person.userId === userId)?.id
    return visibleEntries(test, manage(test), today)
      .sort((a, b) => a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus))
      .flatMap((entry): Tasting[] => {
        const scores = test.scores.filter((score) => score.entryId === entry.id)
        // Sealed sodas wait until the whole table has scored them.
        if (!scores.length || !unsealed(test, entry.id)) return []
        const [brand, name] = splitName(entry)
        return [{ test, entry, brand, name, scores, mine: scores.find((s) => s.participantId === me) }]
      })
  })
}

const productOf = (t: Tasting) =>
  t.entry.productId
    ? 'p.' + t.entry.productId
    : 'u.' + [t.entry.name, t.entry.color, t.entry.sugar, t.entry.container].map(fold).join('\n')

export function rowKey(t: Tasting, level: Level) {
  if (level === 'produkt') return productOf(t)
  if (level === 'navn') return 'n.' + fold(t.brand) + '\n' + fold(t.name)
  return 'm.' + fold(t.brand)
}

const pointsOf = (scores: Score[]) =>
  scores.length ? scores.reduce((sum, s) => sum + scoreAverage(s), 0) / scores.length : null

// Means are over every single rating, so a tasting with more ratings weighs more.
export function group(list: Tasting[], level: Level): SodaRow[] {
  const byKey = new Map<string, Tasting[]>()
  for (const t of list) {
    const key = rowKey(t, level)
    byKey.set(key, [...(byKey.get(key) ?? []), t])
  }
  const rows = [...byKey].map(([key, items]): SodaRow => {
    const scores = items.flatMap((t) => t.scores)
    const tests = [...new Set(items.map((t) => t.test))].sort(chronological)
    const calendars = tests.map((test) => {
      const own = items.filter((t) => t.test === test).flatMap((t) => t.scores)
      return { test, average: pointsOf(own)!, count: own.length }
    })
    const latest = items[items.length - 1]
    return {
      key,
      brand: latest.brand,
      name: level === 'merke' ? '' : latest.name,
      latest,
      tastings: items,
      products: new Set(items.map(productOf)).size,
      calendars,
      ratings: scores.length,
      smell: mean(scores, 'smell'),
      taste: mean(scores, 'taste'),
      texture: mean(scores, 'texture'),
      christmas: mean(scores, 'christmas'),
      average: pointsOf(scores),
      mine: pointsOf(items.flatMap((t) => t.mine ?? [])),
      rank: null,
    }
  })
  return ranked(rows)
}

// The same rule as the calendar standings, over every rating behind the row.
export function ranked(rows: SodaRow[]) {
  const order = placed(
    rows
      .flatMap((row) => (row.average == null ? [] : [{ ...row, average: row.average }]))
      .sort((a, b) => label(a).localeCompare(label(b), 'nb')),
  )
  const places = new Map(order.map((row) => [row.key, row]))
  return rows.map((row) => ({
    ...row,
    rank: places.get(row.key)?.rank ?? null,
    ahead: places.get(row.key)?.ahead,
  }))
}

export const label = (row: Pick<SodaRow, 'brand' | 'name'>) =>
  row.name ? row.brand + ' ' + row.name : row.brand

// ---- Filters ----

export interface Filters {
  query: string
  // Calendar ids to include; null means all.
  calendars: string[] | null
  brand: string
  color: string
  sugar: string
  container: string
  minRatings: number
}

export const noFilters: Filters = {
  query: '',
  calendars: null,
  brand: '',
  color: '',
  sugar: '',
  container: '',
  minRatings: 1,
}

// Calendar and soda facts narrow the tastings; the search and the minimum narrow the rows built from them.
export function filtered(list: Tasting[], level: Level, f: Filters) {
  const keep = (value: string, wanted: string) => !wanted || sameText(value, wanted)
  const narrowed = list.filter(
    (t) =>
      (!f.calendars || f.calendars.includes(t.test.id)) &&
      keep(t.brand, f.brand) &&
      keep(t.entry.color, f.color) &&
      keep(t.entry.sugar, f.sugar) &&
      keep(t.entry.container, f.container),
  )
  const needle = fold(f.query)
  // Ranked before the search, so a soda keeps its place while you look it up.
  const rows = ranked(group(narrowed, level).filter((row) => row.ratings >= f.minRatings)).filter(
    (row) =>
      !needle ||
      row.tastings.some((t) => fold(t.brand + ' ' + t.name + ' ' + t.entry.name).includes(needle)),
  )
  return { tastings: rows.flatMap((row) => row.tastings), rows }
}

// ---- Sorting ----

export type SortKey =
  | 'rank'
  | 'name'
  | 'calendars'
  | 'ratings'
  | 'smell'
  | 'taste'
  | 'texture'
  | 'christmas'
  | 'average'
  | 'mine'
export interface Sort {
  key: SortKey
  dir: 'asc' | 'desc'
}

// Stable: equal rows keep their order, and rows without a value come last in both directions.
export function sorted(rows: SodaRow[], { key, dir }: Sort) {
  const pick = (row: SodaRow) =>
    key === 'name' ? label(row) : key === 'calendars' ? row.calendars.length : row[key]
  return [...rows].sort((a, b) => {
    const x = pick(a)
    const y = pick(b)
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    const order = typeof x === 'string' ? x.localeCompare(String(y), 'nb') : x - Number(y)
    return dir === 'asc' ? order : -order
  })
}

// ---- Calendar names ----

// Calendar names, shortened to their year when that is all that tells them apart.
export function calendarLabels(tests: TasteTest[]) {
  const years = tests.map((test) => /\b(?:19|20)\d{2}\b/.exec(test.name)?.[0])
  const rest = tests.map((test) => fold(test.name.replace(/\b(?:19|20)\d{2}\b/, '')))
  const byYear =
    tests.length > 1 &&
    years.every(Boolean) &&
    new Set(years).size === tests.length &&
    rest.every((r) => r === rest[0])
  return new Map(tests.map((test, i) => [test.id, byYear ? years[i]! : test.name]))
}

// ---- The view in the link ----

export const sortNames: Record<SortKey, string> = {
  rank: 'plass',
  name: 'brus',
  calendars: 'kalendere',
  ratings: 'vurderinger',
  smell: 'lukt',
  taste: 'smak',
  texture: 'konsistens',
  christmas: 'julescore',
  average: 'poeng',
  mine: 'du',
}

// Reads every parameter a link has ever had. The page has fields for `q` and `kalender` only.
export function readView(query: Record<string, string>) {
  const level: Level = query.vis === 'navn' || query.vis === 'merke' ? query.vis : 'produkt'
  const filters: Filters = {
    query: query.q ?? '',
    calendars: 'kalender' in query ? query.kalender.split(',').filter(Boolean) : null,
    brand: query.merke ?? '',
    color: query.farge ?? '',
    sugar: query.sukker ?? '',
    container: query.emballasje ?? '',
    minRatings: Math.max(1, Number.parseInt(query.min ?? '', 10) || 1),
  }
  const key = (Object.keys(sortNames) as SortKey[]).find((k) => sortNames[k] === query.sorter)
  const sort: Sort = key
    ? { key, dir: query.retning === 'synkende' ? 'desc' : 'asc' }
    : { key: 'rank', dir: 'asc' }
  const selected = (query.valgt ?? '')
    .split(',')
    .filter(Boolean)
    .map((key) => {
      try {
        return decodeURIComponent(key)
      } catch {
        return key
      }
    })
  return { level, filters, sort, selected }
}
