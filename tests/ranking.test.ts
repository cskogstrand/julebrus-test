import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Score, TasteTest } from '../shared/types.ts'
import { criteria, criteriaOf, scoreAverage, standings } from '../shared/ranking.ts'
import { aheadText } from '../src/model.ts'

// Points as [taste, christmas, texture, smell], one list per person.
type Given = [number, number, number, number?]
const calendar = (sodas: Record<string, Given[]>, extra: Partial<TasteTest> = {}): TasteTest => ({
  id: 't',
  name: 'Jul',
  startDate: '2026-12-01',
  endDate: '2026-12-24',
  reveal: 'hidden',
  ownerId: null,
  participants: [],
  entries: Object.keys(sodas).map((id) => ({
    id,
    name: id,
    date: '2026-12-01',
    bonus: true,
    color: '',
    sugar: '',
    container: '',
  })),
  scores: Object.entries(sodas).flatMap(([entryId, people]) =>
    people.map(([taste, christmas, texture, smell], i): Score => ({
      entryId,
      participantId: 'p' + i,
      taste,
      christmas,
      texture,
      ...(smell == null ? {} : { smell }),
      positive: '',
      negative: '',
    })),
  ),
  activity: [],
  ...extra,
})
const over = '2026-12-25'
const places = (test: TasteTest, today = over) => {
  const rows = standings(test, today)
  return rows.map((row) => [row.entryId, row.rank, aheadText(row, rows)])
}

test('likt snitt avgjøres av smak, så julescore, konsistens og lukt', () => {
  assert.deepEqual(places(calendar({ a: [[6, 8, 6, 6]], b: [[8, 6, 6, 6]] })), [
    ['b', 1, 'Foran på smak'],
    ['a', 2, undefined],
  ])
  assert.deepEqual(places(calendar({ a: [[6, 6, 8, 6]], b: [[6, 8, 6, 6]] })), [
    ['b', 1, 'Foran på julescore'],
    ['a', 2, undefined],
  ])
  assert.deepEqual(places(calendar({ a: [[6, 6, 6, 8]], b: [[6, 6, 8, 6]] })), [
    ['b', 1, 'Foran på konsistens'],
    ['a', 2, undefined],
  ])
  // Only smell differs when one soda's average is over three criteria for some of its ratings.
  assert.deepEqual(places(calendar({ a: [[6, 6, 6], [6, 6, 6, 6]], b: [[6, 6, 6, 6], [6, 6, 6, 6]] })), [
    ['a', 1, undefined],
    ['b', 1, undefined],
  ])
})

test('tre med likt snitt får hver sin grunn, og neste plass teller alle foran', () => {
  assert.deepEqual(
    places(calendar({ a: [[7, 5, 7, 5]], b: [[7, 7, 5, 5]], c: [[8, 4, 6, 6]], d: [[1, 1, 1, 1]] })),
    [
      ['c', 1, 'Foran på smak'],
      ['b', 2, 'Foran på julescore'],
      ['a', 3, undefined],
      ['d', 4, undefined],
    ],
  )
})

test('lukt avgjør bare når alle brusene på plassen har lukt', () => {
  // The extra rating moves smell without moving the average or the other criteria.
  const strong: Given[] = [[6, 6, 6, 8], [6, 6, 6, 4], [7, 7, 7, 7], [5, 5, 5, 5]]
  const weak: Given[] = [[6, 6, 6, 6], [6, 6, 6, 6], [6, 6, 6, 6], [6, 6, 6, 6]]
  const old: Given[] = [[6, 6, 6]]
  assert.deepEqual(places(calendar({ strong, weak, old })).map((row) => row[1]), [1, 1, 1])
  // Averages of 6 with 6 on the other three only differ in smell when older ratings are mixed in.
  const mixed: Given[] = [[5, 5, 5], [7, 7, 7, 7]]
  assert.deepEqual(places(calendar({ mixed, weak })), [
    ['mixed', 1, 'Foran på lukt'],
    ['weak', 2, undefined],
  ])
  assert.deepEqual(places(calendar({ mixed, weak, old })).map((row) => row[1]), [1, 1, 1])
})

test('avrundingsstøy skiller ikke bruser, men et snitt som bare ser likt ut, forklares', () => {
  const noisy: Given[] = [[0.1, 0.1, 0.1], [0.2, 0.2, 0.2], [0.3, 0.3, 0.3]]
  assert.deepEqual(places(calendar({ noisy, flat: [[0.2, 0.2, 0.2]] })).map((row) => row[1]), [1, 1])
  const close: Given[] = Array.from({ length: 4 }, (_, i) => [i ? 7 : 7.5, 7, 7, 7])
  assert.deepEqual(places(calendar({ close, even: [[7, 7, 7, 7]] })), [
    ['close', 1, 'Foran på desimalene'],
    ['even', 2, undefined],
  ])
  assert.equal(places(calendar({ a: [[9, 9, 9]], b: [[8, 8, 8]] }))[0][2], undefined)
})

test('uten julescore regnes snittet av resten, og likt snitt hopper over den', () => {
  assert.deepEqual(criteriaOf({}), criteria)
  assert.deepEqual(criteriaOf({ christmasScore: true }), criteria)
  assert.deepEqual(criteriaOf({ christmasScore: false }).map(([key]) => key), ['smell', 'taste', 'texture'])
  assert.equal(scoreAverage({ taste: 6, texture: 9, smell: 3 }), 6)
  assert.equal(scoreAverage({ taste: 6, texture: 9 }), 7.5)
  const plain = calendar({ a: [[6, 0, 6, 9]], b: [[6, 0, 8, 7]] }, { christmasScore: false })
  for (const score of plain.scores) delete score.christmas
  assert.deepEqual(places(plain), [
    ['b', 1, 'Foran på konsistens'],
    ['a', 2, undefined],
  ])
  assert.deepEqual(standings(plain, over).map((row) => [row.average, row.christmas]), [[7, null], [7, null]])
})

test('valgt vinner teller bare i en ferdig kalender og så lenge brusen deler førsteplassen', () => {
  const same: Given[] = [[7, 7, 7, 7]]
  const tied = { a: same, b: same, c: same, d: [[5, 5, 5, 5]] as Given[] }
  const picked = calendar(tied, { winnerId: 'b' })
  assert.deepEqual(places(picked), [
    ['b', 1, 'Valgt av testlederen'],
    ['a', 2, undefined],
    ['c', 2, undefined],
    ['d', 4, undefined],
  ])
  assert.deepEqual(places(picked, '2026-12-24').map((row) => row[1]), [1, 1, 1, 4])
  assert.deepEqual(places(calendar({ ...tied, a: [[8, 8, 8, 8]] }, { winnerId: 'b' })).map((row) => row.slice(0, 2)), [
    ['a', 1],
    ['b', 2],
    ['c', 2],
    ['d', 4],
  ])
  // Someone brought back in: no winner until they are done.
  const waiting = { ...picked, participants: [{ id: 'ny', name: 'Ny', userId: null }] }
  const skips = Object.keys(tied).map((entryId) => ({ entryId, participantId: 'ny' }))
  assert.equal(places({ ...waiting, skips })[0][0], 'b')
  assert.deepEqual(places({ ...waiting, skips: skips.slice(0, 3) }).map((row) => row[1]), [1, 1, 1])
})
