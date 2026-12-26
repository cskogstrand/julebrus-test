import type { Entry, Participant, Score, TasteTest } from './types.ts'

// The mean of the criteria the score has: four with smell, three on scores from before it.
export function scoreAverage(score: Pick<Score, 'taste' | 'texture' | 'christmas' | 'smell'>) {
  const values = [score.taste, score.texture, score.christmas]
  if (score.smell != null) values.push(score.smell)
  return values.reduce((a, b) => a + b, 0) / values.length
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

// Ranks over the unsealed sodas only: a soda gets its place once the whole table has scored it.
export function standings(test: TasteTest) {
  const totals = new Map<string, { points: number; count: number }>()
  for (const score of test.scores) {
    const total = totals.get(score.entryId) ?? { points: 0, count: 0 }
    total.points += scoreAverage(score)
    total.count += 1
    totals.set(score.entryId, total)
  }
  const rows = test.entries.flatMap((entry) => {
    const total = totals.get(entry.id)
    if (!total || !unsealed(test, entry.id)) return []
    // Ignore floating-point noise when equal averages come from a different number of ratings.
    const average = Number((total.points / total.count).toFixed(10))
    return [{ entryId: entry.id, name: entry.name, average, count: total.count, rank: 0 }]
  })
  rows.sort((a, b) => b.average - a.average || a.name.localeCompare(b.name, 'nb'))
  rows.forEach((row, i) => {
    row.rank = i > 0 && row.average === rows[i - 1].average ? rows[i - 1].rank : i + 1
  })
  return rows
}
