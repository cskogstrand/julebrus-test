import assert from 'node:assert/strict'
import test from 'node:test'
import type { TasteTest } from '../shared/types.ts'
import { catchUp, firstRows, leftHeading, names, nextFor, through, whoIsMissing } from '../src/pages/left.ts'

const people = [
  { id: 'kari', name: 'Kari', userId: 'u1' },
  { id: 'ola', name: 'Ola', userId: 'u2' },
  { id: 'gjest', name: 'Bestemor', userId: null },
]
const entry = (day: number, bonus = false) => ({
  id: `${day}${bonus ? 'b' : ''}`,
  date: `2026-12-${String(day).padStart(2, '0')}`,
  name: 'Brus ' + day,
  bonus,
})
const table = (entries: object[], done: string[]) =>
  ({
    id: 't',
    startDate: '2026-12-01',
    endDate: '2026-12-24',
    reveal: 'hidden',
    participants: people,
    entries,
    skips: [],
    scores: done.map((key) => {
      const [entryId, participantId] = key.split('/')
      return { entryId, participantId, taste: 5, texture: 5, christmas: 5, smell: 5 }
    }),
  }) as unknown as TasteTest
const today = '2026-12-10'
const viewer = (t: TasteTest, me?: string, canManage = false) => ({
  test: t,
  today,
  me: t.participants.find((p) => p.id === me),
  canManage,
})
const ids = (rows: { entry: { id: string } }[] = []) => rows.map((row) => row.entry.id)

test('names people up to three, then counts the rest', () => {
  assert.equal(names(people.slice(0, 1)), 'Kari')
  assert.equal(names(people), 'Kari, Ola og Bestemor')
  assert.equal(names([...people, { name: 'Per' }]), 'Kari, Ola og 2 til')
})

test('the card holds the oldest soda the viewer is missing, the list the others', () => {
  const t = table([entry(8), entry(9), entry(10), entry(11)], ['8/ola', '8/gjest'])
  const kari = catchUp(viewer(t, 'kari'))
  assert.equal(kari?.card?.entry.id, '8')
  assert.deepEqual(ids(kari?.rest), ['9', '10'])
  assert.equal(whoIsMissing(viewer(t, 'kari'), kari!.card!), 'Mangler deg')
  assert.equal(whoIsMissing(viewer(t, 'ola'), kari!.card!), 'Mangler Kari')
  const ola = catchUp(viewer(t, 'ola'))
  assert.equal(ola?.card?.entry.id, '9')
  assert.deepEqual(ids(ola?.rest), ['8', '10'])
  assert.equal(whoIsMissing(viewer(t, 'ola'), ola!.card!), 'Ingen har smakt')
})

test('without an older soda of their own the viewer keeps today’s card', () => {
  const t = table([entry(8), entry(10)], ['8/kari'])
  const kari = catchUp(viewer(t, 'kari'))
  assert.equal(kari?.left.length, 2)
  assert.equal(kari?.card, undefined)
  assert.deepEqual(ids(kari?.rest), ['8'])
  assert.equal(catchUp(viewer(table([entry(10)], []), 'kari')), undefined, 'only today is not behind')
})

test('today’s soda stays among the first five rows', () => {
  const rows = [3, 4, 5, 6, 7, 8, 10].map((day) => ({ entry: entry(day), missing: people }))
  assert.deepEqual(ids(firstRows(rows as never, today)), ['3', '4', '5', '6', '10'])
  assert.equal(firstRows(rows.slice(0, 3) as never, today).length, 3)
})

test('a leader outside the table goes forward through the sodas, not back and forth', () => {
  const t = table([entry(8), entry(9), entry(9, true), entry(10)], ['8/gjest', '9/gjest'])
  const leader = viewer(t, undefined, true)
  assert.equal(nextFor(leader)?.id, '8')
  assert.equal(nextFor(leader, entry(8) as never)?.id, '9')
  assert.equal(nextFor(leader, entry(9) as never)?.id, '9b')
  assert.equal(nextFor(leader, entry(10) as never)?.id, '8')
  assert.equal(nextFor(viewer(t)), undefined, 'a visitor has nothing to score')
})

test('the way on shows once the viewer is through with the soda', () => {
  const t = table([entry(8), entry(9)], ['8/kari', '9/gjest'])
  const [first, second] = t.entries
  assert.equal(through(viewer(t, 'kari'), first), true)
  assert.equal(through(viewer(t, 'ola'), first), false)
  assert.equal(through(viewer(t, undefined, true), first), false, 'the guest is still missing')
  assert.equal(through(viewer(t, undefined, true), second), true, 'the rest have their own phones')
})

test('the heading tells what the viewer is missing from what the others are', () => {
  const t = table([entry(8), entry(9)], ['8/kari', '9/kari', '8/ola'])
  const heading = (...who: [string?, boolean?]) => leftHeading(viewer(t, ...who), catchUp(viewer(t, ...who))!.left)
  assert.deepEqual(heading('kari'), { title: 'Du er ferdig', note: '2 bruser venter på andre' })
  assert.deepEqual(heading('ola'), { title: '2 bruser igjen', note: 'Du mangler 1 av dem' })
  assert.deepEqual(heading('gjest'), { title: '2 bruser igjen', note: undefined })
  assert.deepEqual(heading(undefined, true), { title: '2 bruser igjen', note: undefined })
})
