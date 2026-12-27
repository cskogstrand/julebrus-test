import { osloToday } from './date.ts'
import type { Entry, Participant, Score, TasteTest } from './types.ts'

export const criteria = [
  ['smell', 'Lukt'],
  ['taste', 'Smak'],
  ['texture', 'Konsistens'],
  ['christmas', 'Julescore'],
] as const
export type Criterion = (typeof criteria)[number][0]

// The criteria a calendar's sodas are scored on.
export const criteriaOf = (test: Pick<TasteTest, 'christmasScore'>) =>
  criteria.filter(([key]) => key !== 'christmas' || test.christmasScore !== false)

// The mean of the criteria the score has: older scores have no smell, and some calendars no julescore.
export function scoreAverage(score: Pick<Score, 'taste' | 'texture' | 'christmas' | 'smell'>) {
  const values = [score.taste, score.texture, score.christmas, score.smell].filter((n) => n != null)
  return values.reduce((a, b) => a + b, 0) / values.length
}

// Over the scores that have the criterion.
export function mean(scores: Score[], key: Criterion) {
  const values = scores.flatMap((score) => score[key] ?? [])
  return values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null
}

type Table = Pick<TasteTest, 'participants' | 'scores' | 'skips'>

// Everyone at the table who has neither scored the soda nor sits it out.
export function missing(test: Table, entryId: string): Participant[] {
  const done = new Set(
    [...test.scores, ...(test.skips ?? [])]
      .filter((s) => s.entryId === entryId)
      .map((s) => s.participantId),
  )
  return test.participants.filter((p) => !done.has(p.id))
}

// The sodas up to today that someone at the table is missing on, oldest first and the main soda before
// bonus sodas, so today's come last. The read API answers with the same list.
export function unscored(test: TasteTest, today: string): { entry: Entry; missing: Participant[] }[] {
  return test.entries
    .filter((entry) => entry.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus))
    .map((entry) => ({ entry, missing: missing(test, entry.id) }))
    .filter((row) => row.missing.length)
}

// A soda's points stay sealed until everyone at the table who is not sitting it out has scored it,
// so nobody is swayed by the others. Unsealed means at least one score and nobody missing.
export function unsealed(test: Table, entryId: string) {
  return test.scores.some((s) => s.entryId === entryId) && !missing(test, entryId).length
}

export const samePoints = (a?: Partial<Score> | null, b?: Partial<Score> | null) =>
  !a === !b && criteria.every(([key]) => a?.[key] == b?.[key])

// The other sodas where the person already has a ten. Without `all`, one behind a door after today is left out:
// saying that it is there would give the door away.
export function tenHolders(
  test: TasteTest,
  participantId: string,
  entryId: string,
  key: Criterion,
  all: boolean,
  today = osloToday(),
) {
  if (!test.singleTen) return []
  return test.entries.filter(
    (entry) =>
      entry.id !== entryId &&
      (all || test.reveal === 'open' || entry.date <= today) &&
      test.scores.some(
        (s) => s.entryId === entry.id && s.participantId === participantId && s[key] === 10,
      ),
  )
}

// Past its last day with nobody missing on any soda: the winner is final. Until then someone only leads.
export const finished = (test: TasteTest, today = osloToday()) =>
  today > test.endDate && !unscored(test, today).length

type Averages = { average: number } & Record<Criterion, number | null>

// What put a row ahead of the next place: the average, a criterion when the averages are equal, or the
// test leader's pick. Absent on the last place.
export type Ahead = 'average' | Criterion | 'pick'

// Equal averages are told apart by the first of these that differs.
const order = ['average', 'taste', 'christmas', 'texture', 'smell'] as const

// Ignore floating-point noise when equal averages come from a different number of ratings.
const even = (n: number) => Number(n.toFixed(10))

// Whole groups are split, not pairs compared: a soda without smell would equal both of two that differ.
function split<T extends Averages>(rows: T[], step = 0): { rows: T[]; ahead?: Ahead }[] {
  const key = order[step]
  if (!key || rows.length < 2) return [{ rows }]
  if (rows.some((row) => row[key] == null)) return split(rows, step + 1)
  const values = [...new Set(rows.map((row) => even(row[key]!)))].sort((a, b) => b - a)
  return values.flatMap((value, i) => {
    const parts = split(rows.filter((row) => even(row[key]!) === value), step + 1)
    if (i < values.length - 1) parts.at(-1)!.ahead = key
    return parts
  })
}

// Best first. Rows that nothing tells apart share a place, in the order they came.
export function placed<T extends Averages>(rows: T[]): (T & { rank: number; ahead?: Ahead })[] {
  let rank = 1
  return split(rows).flatMap((part) => {
    const place = rank
    rank += part.rows.length
    return part.rows.map((row) => ({ ...row, rank: place, ahead: part.ahead }))
  })
}

// Ranks over the unsealed sodas only: a soda gets its place once the whole table has scored it. In a finished
// calendar the leader's pick wins a shared first place, as long as the soda is still on it.
export function standings(test: TasteTest, today = osloToday()) {
  const rows = placed(
    test.entries
      .filter((entry) => unsealed(test, entry.id))
      .map((entry) => {
        const scores = test.scores.filter((score) => score.entryId === entry.id)
        return {
          entryId: entry.id,
          name: entry.name,
          average: even(scores.reduce((sum, s) => sum + scoreAverage(s), 0) / scores.length),
          count: scores.length,
          taste: mean(scores, 'taste'),
          christmas: mean(scores, 'christmas'),
          texture: mean(scores, 'texture'),
          smell: mean(scores, 'smell'),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'nb')),
  )
  const winner = rows.find((row) => row.rank === 1 && row.entryId === test.winnerId)
  if (!winner || rows[1]?.rank !== 1 || !finished(test, today)) return rows
  return [
    { ...winner, ahead: 'pick' as const },
    ...rows.filter((row) => row !== winner).map((row) => (row.rank === 1 ? { ...row, rank: 2 } : row)),
  ]
}
