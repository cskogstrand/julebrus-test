import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Entry, Score, TasteTest } from '../shared/types.ts'
import { links, parseRoute } from '../src/model.ts'
import {
  calendarLabels,
  filtered,
  group,
  noFilters,
  readView,
  sorted,
  tastings,
  uses,
} from '../src/pages/sodas-data.ts'

const entry = (id: string, date: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  name: id,
  date,
  bonus: false,
  color: 'Rød',
  sugar: 'Ja',
  container: 'Glassflaske',
  ...extra,
})

const linked = (id: string, date: string, productId: string, brand: string, name: string, extra: Partial<Entry> = {}) =>
  entry(id, date, { productId, brand, productName: name, name: brand + ' ' + name, ...extra })

const score = (entryId: string, participantId: string, value: number): Score => ({
  entryId,
  participantId,
  taste: value,
  texture: value,
  christmas: value,
  positive: '',
  negative: '',
})

const calendar = (id: string, year: string, entries: Entry[], scores: Score[], extra: Partial<TasteTest> = {}): TasteTest => ({
  id,
  name: 'Julebrustesten ' + year,
  startDate: year + '-12-01',
  endDate: year + '-12-24',
  reveal: 'hidden',
  ownerId: 'leader',
  participants: [],
  entries,
  scores,
  activity: [],
  ...extra,
})

const old = calendar(
  'old',
  '2025',
  [
    linked('a', '2025-12-01', 'p-ringnes', 'Ringnes', 'Julebrus'),
    linked('b', '2025-12-02', 'p-ringnes-free', 'Ringnes', 'Julebrus', { sugar: 'Nei' }),
    linked('c', '2025-12-03', 'p-ringnes-lett', 'Ringnes', 'Lett'),
    entry('d', '2025-12-04', { name: 'Aass Julebrus' }),
  ],
  [
    score('a', 'x', 8),
    score('b', 'x', 6),
    score('b', 'y', 6),
    score('b', 'z', 6),
    score('c', 'x', 4),
    score('d', 'x', 7),
  ],
)

const current = calendar(
  'now',
  '2026',
  [
    linked('e', '2026-12-01', 'p-ringnes', 'ringnes', 'julebrus'),
    entry('f', '2026-12-02', { name: 'Aass Julebrus' }),
    entry('planned', '2026-12-03', { name: 'Ingen poeng' }),
    entry('secret', '2026-12-20', { name: 'Hemmelig brus' }),
    entry('redacted', '2026-12-21', { name: '', hidden: true }),
  ],
  [score('e', 'x', 10), score('f', 'x', 7), score('secret', 'x', 9), score('redacted', 'x', 9)],
)

const today = '2026-12-10'
const viewer = tastings([current, old], () => false, today)

test('bare synlige bruser med poeng teller, eldste kalender først', () => {
  assert.deepEqual(
    viewer.map((t) => t.entry.id),
    ['a', 'b', 'c', 'd', 'e', 'f'],
  )
  const leader = tastings([current], () => true, today)
  assert.deepEqual(
    leader.map((t) => t.entry.id),
    ['e', 'f', 'secret'],
  )
})

test('produkt, merke og navn, og merke alene grupperer på hvert sitt nivå', () => {
  const product = group(viewer, 'produkt')
  assert.equal(product.length, 4)
  const ringnes = product.find((row) => row.key === 'p.p-ringnes')!
  assert.equal(ringnes.tastings.length, 2)
  assert.equal(ringnes.calendars.length, 2)
  // Unlinked sodas group by their name and facts, across calendars.
  assert.equal(product.find((row) => row.brand === 'Aass')!.tastings.length, 2)

  const named = group(viewer, 'navn')
  assert.equal(named.length, 3)
  assert.equal(named.find((row) => row.name.toLowerCase() === 'julebrus' && /ringnes/i.test(row.brand))!.products, 2)

  const brands = group(viewer, 'merke')
  assert.deepEqual(brands.map((row) => row.brand.toLowerCase()).sort(), ['aass', 'ringnes'])
  const brand = brands.find((row) => /ringnes/i.test(row.brand))!
  assert.equal(brand.name, '')
  assert.equal(brand.products, 3)
  assert.equal(brand.tastings.length, 4)
})

test('snittet er over alle vurderinger, ikke over smakingene', () => {
  const row = group(viewer, 'navn').find((r) => /ringnes/i.test(r.brand) && /julebrus/i.test(r.name))!
  // Ratings: 8, 6, 6, 6 (2025) and 10 (2026). Per tasting the mean would be (8 + 6 + 10) / 3 = 8.
  assert.equal(row.ratings, 5)
  assert.equal(row.average, 36 / 5)
  assert.deepEqual(
    row.calendars.map((c) => [c.test.id, c.average, c.count]),
    [
      ['old', 6.5, 4],
      ['now', 10, 1],
    ],
  )
})

test('julescore er snittet av kalenderne som har den, og mangler ellers', () => {
  const plain = (entryId: string, value: number): Score => {
    const { christmas: _, ...rest } = score(entryId, 'x', value)
    return rest
  }
  const summer = calendar(
    'summer',
    '2027',
    [linked('s', '2027-12-01', 'p-ringnes', 'Ringnes', 'Julebrus'), entry('t', '2027-12-02', { name: 'Solo Julebrus' })],
    [plain('s', 3), plain('t', 5)],
    { christmasScore: false },
  )
  assert.deepEqual([old, summer].map((test) => uses(test, 'christmas')), [true, false])
  const rows = group(tastings([old, summer], () => false, '2027-12-10'), 'produkt')
  const both = rows.find((row) => row.key === 'p.p-ringnes')!
  assert.deepEqual([both.taste, both.christmas, both.average], [5.5, 8, 5.5])
  const only = rows.find((row) => row.brand === 'Solo')!
  assert.deepEqual([only.taste, only.christmas, only.average], [5, null, 5])
})

test('like poeng deler plass, og plassen regnes blant radene som vises', () => {
  const rows = group(viewer, 'produkt')
  const aass = rows.find((row) => row.brand === 'Aass')!
  assert.equal(aass.average, 7)
  const tied = filtered(viewer, 'produkt', { ...noFilters, sugar: 'Nei' }).rows
  assert.deepEqual(
    tied.map((row) => row.rank),
    [1],
  )
  const tie = group(
    tastings(
      [calendar('t', '2026', [entry('x1', '2026-12-01'), entry('x2', '2026-12-02')], [score('x1', 'a', 5), score('x2', 'a', 4), score('x2', 'b', 6)])],
      () => false,
      today,
    ),
    'produkt',
  )
  assert.deepEqual(
    tie.map((row) => row.rank),
    [1, 1],
  )
})

test('filtrene snevrer inn, og minstekravet gjelder vurderinger per rad', () => {
  const some = filtered(viewer, 'produkt', { ...noFilters, minRatings: 2 }).rows
  assert.deepEqual(some.map((row) => row.key).sort(), ['p.p-ringnes', 'p.p-ringnes-free', some.find((r) => r.brand === 'Aass')!.key].sort())
  assert.equal(filtered(viewer, 'produkt', { ...noFilters, calendars: ['now'] }).rows.length, 2)
  assert.equal(filtered(viewer, 'produkt', { ...noFilters, query: 'lett' }).rows.length, 1)
  assert.equal(filtered(viewer, 'produkt', { ...noFilters, query: 'hemmelig' }).rows.length, 0)
  assert.equal(filtered(viewer, 'merke', { ...noFilters, brand: 'RINGNES' }).rows.length, 1)
})

test('en brus beholder plassen sin når du søker', () => {
  for (const level of ['produkt', 'merke'] as const) {
    const all = filtered(viewer, level, noFilters).rows
    for (const row of all) {
      const found = filtered(viewer, level, { ...noFilters, query: row.brand }).rows
      assert.equal(found.find((other) => other.key === row.key)?.rank, row.rank)
    }
    assert.ok(all.some((row) => row.rank! > 1))
  }
})

test('sortering er stabil og begge retninger', () => {
  const rows = group(viewer, 'produkt')
  const up = sorted(rows, { key: 'ratings', dir: 'asc' }).map((row) => row.ratings)
  const down = sorted(rows, { key: 'ratings', dir: 'desc' }).map((row) => row.ratings)
  assert.deepEqual(up, [...up].sort((a, b) => a - b))
  assert.deepEqual(down, [...up].reverse())
})

test('kalendernavn som bare skiller seg på året, forkortes til året', () => {
  assert.deepEqual([...calendarLabels([old, current]).values()], ['2025', '2026'])
  const other = { ...current, name: 'Romjulstesten 2026' }
  assert.deepEqual([...calendarLabels([old, other]).values()], ['Julebrustesten 2025', 'Romjulstesten 2026'])
})

test('bruser-siden har egen rute, og visningen ligger i lenken', () => {
  const route = parseRoute(links.sodas({ vis: 'merke', q: 'aass jul' }))
  assert.equal(route.page, 'sodas')
  assert.equal(route.query.vis, 'merke')
  assert.equal(route.query.q, 'aass jul')
  assert.equal(links.sodas(), '#/bruser')
})

test('mine poeng følger kontoen mellom kalendere, og bare for ferdige bruser', () => {
  const person = (id: string, userId: string) => ({ id, name: id, userId })
  const list = tastings(
    [
      calendar('t1', '2025', [linked('one', '2025-12-01', 'p', 'Aass', 'Julebrus')], [score('one', 'k1', 8), score('one', 'o1', 2)], {
        participants: [person('k1', 'kari'), person('o1', 'ola')],
      }),
      calendar(
        't2',
        '2026',
        [linked('two', '2026-12-01', 'p', 'Aass', 'Julebrus'), linked('open', '2026-12-02', 'q', 'Aass', 'Lett')],
        [score('two', 'k2', 5), score('two', 'o2', 9), score('open', 'k2', 10)],
        { participants: [person('k2', 'kari'), person('o2', 'ola')] },
      ),
    ],
    () => true,
    today,
    'kari',
  )
  assert.deepEqual(
    list.map((t) => [t.entry.id, t.mine?.taste]),
    [
      ['one', 8],
      ['two', 5],
    ],
  )
  const [row] = group(list, 'produkt')
  assert.equal(row.mine, 6.5)
  assert.equal(row.average, 6)
  // Without a place at the table there is nothing of your own.
  assert.equal(group(viewer, 'produkt')[0].mine, null)
})

test('alle parametre fra gamle lenker leses fortsatt', () => {
  const link =
    '#/bruser?vis=navn&q=jul&kalender=old,now&merke=Ringnes&farge=R%C3%B8d&sukker=Nei&emballasje=Boks&min=3' +
    '&sorter=vurderinger&retning=synkende&valgt=p.p-ringnes,n.aass%250Ajulebrus'
  const view = readView(parseRoute(link).query)
  assert.deepEqual(view, {
    level: 'navn',
    filters: {
      query: 'jul',
      calendars: ['old', 'now'],
      brand: 'Ringnes',
      color: 'Rød',
      sugar: 'Nei',
      container: 'Boks',
      minRatings: 3,
    },
    sort: { key: 'ratings', dir: 'desc' },
    selected: ['p.p-ringnes', 'n.aass\njulebrus'],
  })
  assert.deepEqual(readView({ sorter: 'kalendere' }).sort, { key: 'calendars', dir: 'asc' })
  assert.deepEqual(readView({ sorter: 'tull', min: 'x', vis: 'tull', valgt: '%' }), {
    level: 'produkt',
    filters: noFilters,
    sort: { key: 'rank', dir: 'asc' },
    selected: ['%'],
  })
})
