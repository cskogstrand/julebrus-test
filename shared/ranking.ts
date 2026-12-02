import type { Score, TasteTest } from './types.ts'

// The mean of the criteria the score has: four with smell, three on scores from before it.
export function scoreAverage(score: Pick<Score, 'taste' | 'texture' | 'christmas' | 'smell'>) {
  const values = [score.taste, score.texture, score.christmas]
  if (score.smell != null) values.push(score.smell)
  return values.reduce((a, b) => a + b, 0) / values.length
}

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
    if (!total) return []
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
