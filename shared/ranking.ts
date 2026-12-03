import type { Score, TasteTest } from './types.ts'

// The mean of the criteria the score has: four with smell, three on scores from before it.
export function scoreAverage(score: Pick<Score, 'taste' | 'texture' | 'christmas' | 'smell'>) {
  const values = [score.taste, score.texture, score.christmas]
  if (score.smell != null) values.push(score.smell)
  return values.reduce((a, b) => a + b, 0) / values.length
}

// A soda's points stay sealed until everyone at the table who is not sitting it out has scored it,
// so nobody is swayed by the others. Unsealed means at least one score and nobody waiting.
export function unsealed(test: Pick<TasteTest, 'participants' | 'scores' | 'skips'>, entryId: string) {
  const scored = new Set(test.scores.filter((s) => s.entryId === entryId).map((s) => s.participantId))
  const out = new Set(test.skips?.filter((s) => s.entryId === entryId).map((s) => s.participantId))
  return scored.size > 0 && test.participants.every((p) => scored.has(p.id) || out.has(p.id))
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
