import assert from 'node:assert/strict'
import test from 'node:test'
import type { Entry, TasteTest } from '../shared/types.ts'
import { editable, shownSugar, storedSugar, toSave } from '../src/pages/register.ts'
import { defaultSodaOptions } from '../shared/options.ts'
import {
  filled,
  guestsNamed,
  movedEnd,
  namesakes,
  nextStep,
  parseList,
  randomPassword,
  rearranged,
  suggestUsername,
  suggestedPeriod,
} from '../src/pages/setup-data.ts'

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

test('a new calendar runs to Christmas Eve, from today when December has begun', () => {
  const days = (today: string) => Object.values(suggestedPeriod(today))
  assert.deepEqual(days('2030-11-30'), ['2030-12-01', '2030-12-24'])
  assert.deepEqual(days('2030-12-01'), ['2030-12-01', '2030-12-24'])
  assert.deepEqual(days('2030-12-02'), ['2030-12-02', '2030-12-24'])
  assert.deepEqual(days('2030-12-24'), ['2030-12-24', '2030-12-24'])
  assert.deepEqual(days('2030-12-25'), ['2031-12-01', '2031-12-24'])
})

test('a new first day keeps Christmas Eve in the same December, and otherwise the number of doors', () => {
  const december = { startDate: '2030-12-10', endDate: '2030-12-24' }
  assert.equal(movedEnd(december, '2030-12-01'), '2030-12-24')
  assert.equal(movedEnd(december, '2030-12-24'), '2030-12-24')
  assert.equal(movedEnd(december, '2030-11-10'), '2030-11-24')
  assert.equal(movedEnd(december, '2030-12-26'), '2031-01-09')
  assert.equal(movedEnd({ startDate: '2030-12-01', endDate: '2030-12-05' }, '2030-12-10'), '2030-12-14')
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

test('an account with a guest\'s name is matched with the guest, never with another account', () => {
  const people = [
    { id: 'g', name: 'Tante Mia', userId: null },
    { id: 'k', name: 'Kari', userId: null },
    { id: 'o', name: 'Ola', userId: 'u2' },
  ]
  const ids = (name: string, firstName?: string) =>
    guestsNamed(people, { name, firstName }).map((person) => person.id)
  assert.deepEqual(ids('tante  mia', 'Tante'), ['g'])
  assert.deepEqual(ids('Kari Nordmann', 'Kari'), ['k'])
  assert.deepEqual(ids('Ola'), [])
  assert.deepEqual(ids('Mia'), [])
})

test('sodas with the same brand and name are found, the closest first, and keep their values when merged', () => {
  const mine = { ...values('Fjellbrus'), container: '' }
  const list = [
    { id: 'far', ...values('Fjellbrus'), color: 'Brun', sugar: 'Nei' },
    { id: 'near', ...values('fjellbrus'), color: '' },
    { id: 'same', ...mine },
    { id: 'other', ...values('Solvik') },
  ]
  assert.deepEqual(namesakes(list, mine).map(({ id }) => id), ['near', 'far'])
  assert.deepEqual(namesakes(list, mine, 'near').map(({ id }) => id), ['far'])
  assert.deepEqual(filled(list[0], mine), { ...values('Fjellbrus'), color: 'Brun', sugar: 'Nei' })
  assert.deepEqual(filled(list[1], mine), { ...values('fjellbrus') })
})

test('the default sugar values are shown in words and saved as they were', () => {
  const draft = editable(defaultSodaOptions)
  const shown = draft.sugars.map(shownSugar)
  assert.deepEqual(shown.map(({ name }) => name), ['Med sukker', 'Sukkerfri'])
  assert.deepEqual(toSave({ ...draft, sugars: shown.map(storedSugar) }), toSave(draft))
  assert.equal(storedSugar({ ...shown[0], name: 'Lite sukker' }).name, 'Lite sukker')
})

test('a new test leader is led from sodas to participants to the doors, until someone gives points', () => {
  const person = (id: string) => ({ id, name: id, userId: null })
  const alone = { ...calendar, participants: [person('kari')] }
  const table = { ...calendar, participants: [person('kari'), person('ola')] }
  assert.equal(nextStep({ ...alone, entries: [] }, 'bruser'), undefined)
  assert.equal(nextStep(alone, 'bruser'), 'deltakere')
  assert.equal(nextStep(alone, 'deltakere'), undefined)
  assert.equal(nextStep({ ...table, entries: [] }, 'deltakere'), 'bruser')
  assert.equal(nextStep(table, 'deltakere'), 'luker')
  assert.equal(nextStep(table, 'bruser'), 'luker')
  assert.equal(nextStep(table, 'test'), undefined)
  const scores = [{ entryId: 'a', participantId: 'kari' }] as TasteTest['scores']
  assert.equal(nextStep({ ...table, scores }, 'bruser'), undefined)
})
