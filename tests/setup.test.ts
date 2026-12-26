import assert from 'node:assert/strict'
import test from 'node:test'
import type { Entry, TasteTest } from '../shared/types.ts'
import { rearranged } from '../src/pages/setup-data.ts'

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
