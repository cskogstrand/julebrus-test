import type { TasteTest } from './types.ts'

export function standings(test: TasteTest) {
  const totals = new Map<string, { points: number; count: number }>()
  for (const score of test.scores) {
    const total = totals.get(score.entryId) ?? { points: 0, count: 0 }
    total.points += score.taste + score.texture + score.christmas
    total.count += 1
    totals.set(score.entryId, total)
  }
  const rows = test.entries.flatMap((entry) => {
    const total = totals.get(entry.id)
    if (!total) return []
    // Ignore floating-point noise when equal averages come from a different number of ratings.
    const average = Number((total.points / (3 * total.count)).toFixed(10))
    return [{ entryId: entry.id, name: entry.name, average, count: total.count, rank: 0 }]
  })
  rows.sort((a, b) => b.average - a.average || a.name.localeCompare(b.name, 'nb'))
  rows.forEach((row, i) => {
    row.rank = i > 0 && row.average === rows[i - 1].average ? rows[i - 1].rank : i + 1
  })
  return rows
}
