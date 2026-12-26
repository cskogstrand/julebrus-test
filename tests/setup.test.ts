import assert from 'node:assert/strict'
import test from 'node:test'
import type { Entry, TasteTest } from '../shared/types.ts'
import { defaultSodaOptions } from '../shared/options.ts'
import { parseList, randomPassword, rearranged, suggestUsername } from '../src/pages/setup-data.ts'

const soda = (id: string, brand: string, date: string, bonus = false): Entry => ({
  id,
  name: brand + ' Julebrus',
  brand,
  productName: 'Julebrus',
  date,
  bonus,
  color: 'Rød',
  sugar: 'Ja',
  container: 'Boks',
})
const calendar: TasteTest = {
  id: 't',
  name: 'Test',
  startDate: '2030-12-01',
  endDate: '2030-12-24',
  reveal: 'hidden',
  ownerId: 'u',
  participants: [],
  entries: [
    soda('a', 'Fjellbrus', '2030-12-01'),
    soda('b', 'Tindebrus', '2030-12-06'),
    soda('c', 'Solvik', '2030-12-06', true),
  ],
  scores: [],
  activity: [],
}
const brief = (rows: { id: string; brand: string; date: string }[]) =>
  rows.map((row) => `${row.id} ${row.brand} ${row.date.slice(8)}`)
const values = (brand: string) => ({
  brand,
  name: 'Julebrus',
  color: 'Rød',
  sugar: 'Ja',
  container: 'Boks',
})

test('a soda moved to a taken day trades places with its soda, and nothing else moves', () => {
  assert.deepEqual(brief(rearranged(calendar, 'a', [], { date: '2030-12-06' })), [
    'a Fjellbrus 06',
    'b Tindebrus 01',
    'c Solvik 06',
  ])
  assert.deepEqual(brief(rearranged(calendar, 'c', [], { date: '2030-12-01' })), [
    'a Fjellbrus 01',
    'b Tindebrus 06',
    'c Solvik 01',
  ])
})

test('a door swapped for a soda in another door leaves its own soda there', () => {
  assert.deepEqual(brief(rearranged(calendar, 'a', [], { soda: values('tindebrus') })), [
    'a tindebrus 01',
    'b Fjellbrus 06',
    'c Solvik 06',
  ])
  assert.deepEqual(brief(rearranged(calendar, 'a', [], { soda: values('Nordlys') })), [
    'a Nordlys 01',
    'b Tindebrus 06',
    'c Solvik 06',
  ])
})

const products = [
  { id: '1', ...values('Fjellbrus') },
  { id: '2', ...values('Solvik') },
  { id: '3', ...values('7 Up') },
]
const parse = (text: string) => parseList(text, { products, tests: [calendar], options: defaultSodaOptions })
const names = (text: string) => parse(text).map(({ soda }) => soda.brand + '|' + soda.name)

test('numbering in a pasted list is not part of the brand', () => {
  const both = ['Fjellbrus|Julebrus', 'Solvik|Julebrus']
  for (const list of [
    '1. Fjellbrus Julebrus\n2. Solvik Julebrus',
    '1) Fjellbrus Julebrus\n\n2) Solvik Julebrus',
    '1 Fjellbrus Julebrus\n2 Solvik Julebrus',
    '- Fjellbrus Julebrus\n- Solvik Julebrus',
    'Luke 1: Fjellbrus Julebrus\nLuke 2: Solvik Julebrus',
    '1. desember: Fjellbrus Julebrus\n2. des Solvik Julebrus',
    '1\tFjellbrus\tJulebrus\n2\tSolvik\tJulebrus',
    '1 - Fjellbrus Julebrus\n2 - Solvik Julebrus',
    'Merke\tNavn\nFjellbrus\tJulebrus\nSolvik\tJulebrus',
  ])
    assert.deepEqual(names(list), both, list)
  assert.deepEqual(names('7 Up Julebrus\nSolvik Julebrus'), ['7 Up|Julebrus', 'Solvik|Julebrus'])
})

test('a pasted soda is known, new, or close to a known brand', () => {
  const [known, typo] = parse('fjellbrus julebrus\nFjelbrus Julebrus')
  assert.equal(known.isNew, false)
  assert.equal(known.soda.color, 'Rød')
  assert.equal(typo.isNew, true)
  assert.deepEqual(typo.similar, ['Fjellbrus'])
})

test('pasted columns take the words the app shows, and name the ones it lacks', () => {
  const [a, b] = parse('Granli\tNissebrus\trød\tSukkerfri\tBoks\nGranli\tGløgg\tBlå\tMed sukker\tGlass')
  assert.deepEqual(a.soda, { brand: 'Granli', name: 'Nissebrus', color: 'Rød', sugar: 'Nei', container: 'Aluboks' })
  assert.deepEqual(b.unknown, ['Blå'])
  assert.deepEqual([b.soda.sugar, b.soda.container], ['Ja', 'Glassflaske'])
})

test('a new login has a free username and a password the server takes', () => {
  assert.equal(suggestUsername('Kari Nordmann', []), 'kari')
  assert.equal(suggestUsername('Kåre-Bjørn', ['kårebjørn']), 'kårebjørn2')
  assert.equal(suggestUsername('X', []), 'x2')
  assert.equal(suggestUsername('  ', []), '')
  assert.match(randomPassword(), /^[a-z2-9]{4}(-[a-z2-9]{4}){2}$/)
  assert.notEqual(randomPassword(), randomPassword())
})
