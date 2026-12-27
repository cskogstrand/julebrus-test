import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import type { Score, TasteTest, User } from '../shared/types.ts'
import { dropDraft, forgetDrafts, keepDraft, loadDrafts } from '../src/pages/drafts.ts'
import type { Draft } from '../src/pages/drafts.ts'

// Like the browser's: the items are its own keys, the methods are not.
const storage = (methods: object = {}) =>
  Object.create({
    getItem(this: Record<string, string>, key: string) {
      return this[key] ?? null
    },
    setItem(this: Record<string, string>, key: string, value: string) {
      this[key] = value
    },
    removeItem(this: Record<string, string>, key: string) {
      delete this[key]
    },
    ...methods,
  })
const use = (value: unknown) =>
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true })
const stored = () => Object.keys(localStorage)
beforeEach(() => use(storage()))

const account = (id: string, role = 'user') => ({ id, role }) as User
const kari = account('u1')
const ola = account('u2')
const leader = account('leder')
const score = (participantId: string, entryId = 'cola'): Score => ({
  entryId,
  participantId,
  taste: 5,
  texture: 5,
  christmas: 5,
  smell: 5,
  positive: '',
  negative: '',
})
const calendar = (patch: Partial<TasteTest> = {}) =>
  ({
    id: 't',
    ownerId: 'leder',
    participants: [
      { id: 'kari', name: 'Kari', userId: 'u1' },
      { id: 'ola', name: 'Ola', userId: 'u2' },
      { id: 'gjest', name: 'Gjest', userId: null },
    ],
    entries: [{ id: 'cola' }, { id: 'solo' }],
    scores: [],
    ...patch,
  }) as unknown as TasteTest
const draft = (patch: Partial<Draft> = {}): Draft => ({
  values: { smell: 8, taste: null, texture: null, christmas: null },
  positive: '',
  negative: '',
  previous: null,
  lower: [],
  ...patch,
})
const found = (user: User, patch?: Partial<TasteTest>) => [...loadDrafts(user, [calendar(patch)], 't').keys()]

test('henter utkastet fram igjen, med poengene det bygger på', () => {
  const written = draft({ positive: 'Frisk', previous: score('kari') })
  keepDraft('u1/t/cola/kari', written)
  assert.deepEqual(loadDrafts(kari, [calendar({ scores: [score('kari')] })], 't').get('cola/kari'), written)
  dropDraft('u1/t/cola/kari')
  assert.deepEqual(found(kari), [])
})

test('viser aldri utkastet for en annen konto', () => {
  keepDraft('leder/t/cola/gjest', draft())
  keepDraft('leder/t/cola/ola', draft())
  assert.deepEqual(found(ola), [])
  assert.deepEqual(found(account('admin', 'admin')), [])
  assert.deepEqual(found(leader), ['cola/gjest', 'cola/ola'])
  // No longer the test leader: only their own points are left to give.
  assert.deepEqual(found(leader, { ownerId: 'u1' }), [])
  assert.deepEqual(stored(), [])
})

test('utlogging sletter bare utkastene til kontoen', () => {
  keepDraft('u1/t/cola/kari', draft())
  keepDraft('u2/t/cola/ola', draft())
  localStorage.setItem('brusklubben.theme', 'dark')
  forgetDrafts('u1')
  assert.deepEqual(stored(), ['brusklubben.draft.u2/t/cola/ola', 'brusklubben.theme'])
})

test('sletter utkast som ikke gjelder lenger', () => {
  const gone: [string, Partial<TasteTest>][] = [
    ['brusen', { entries: [] }],
    ['deltakeren', { participants: [] }],
    ['kalenderen', { id: 'en annen' }],
    [
      'låst uten egne poeng',
      {
        participants: calendar().participants.slice(0, 2),
        skips: [{ entryId: 'cola', participantId: 'kari' }],
        scores: [score('ola')],
      },
    ],
    ['alt er lagret', { scores: [{ ...score('kari'), smell: 8 }] }],
  ]
  for (const [what, patch] of gone) {
    keepDraft('u1/t/cola/kari', draft({ values: { smell: 8, taste: 5, texture: 5, christmas: 5 } }))
    assert.deepEqual(found(kari, patch), [], what)
    assert.deepEqual(stored(), [], what)
  }
})

test('når poengene er låst, er bare et endret notat igjen å lagre', () => {
  const locked = { participants: calendar().participants.slice(0, 1), scores: [score('kari')] }
  keepDraft('u1/t/cola/kari', draft({ positive: 'Frisk' }))
  assert.deepEqual(found(kari, locked), ['cola/kari'])
  keepDraft('u1/t/cola/kari', draft())
  assert.deepEqual(found(kari, locked), [])
  // The test leader may still change the points.
  keepDraft('leder/t/cola/kari', draft())
  assert.deepEqual(found(leader, locked), ['cola/kari'])
})

test('en julescore alene er ikke et utkast i en kalender uten julescore', () => {
  const none = { smell: null, taste: null, texture: null, christmas: 8 }
  keepDraft('u1/t/cola/kari', draft({ values: { ...none, smell: 7 } }))
  assert.deepEqual(found(kari, { christmasScore: false }), ['cola/kari'])
  keepDraft('u1/t/cola/kari', draft({ values: none }))
  assert.deepEqual(found(kari), ['cola/kari'])
  assert.deepEqual(found(kari, { christmasScore: false }), [])
})

test('nyere lagrede poeng sletter ikke utkastet, så arket kan spørre', () => {
  keepDraft('u1/t/cola/kari', draft())
  const kept = loadDrafts(kari, [calendar({ scores: [score('kari')] })], 't').get('cola/kari')
  assert.equal(kept?.previous, null)
})

test('utkast går ut etter en uke, også for andre kontoer', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T18:00:00Z') })
  keepDraft('u1/t/cola/kari', draft())
  t.mock.timers.setTime(Date.parse('2026-12-08T17:00:00Z'))
  assert.deepEqual(found(kari), ['cola/kari'])
  t.mock.timers.setTime(Date.parse('2026-12-08T18:00:00Z'))
  assert.deepEqual(found(ola), [])
  assert.deepEqual(stored(), [])
})

test('ødelagte utkast slettes, og resten hentes', () => {
  localStorage.setItem('brusklubben.draft.u1/t/solo/kari', '{')
  localStorage.setItem('brusklubben.draft.u1/t/x/kari', 'null')
  keepDraft('u1/t/cola/kari', draft())
  assert.deepEqual(found(kari), ['cola/kari'])
  assert.deepEqual(stored(), ['brusklubben.draft.u1/t/cola/kari'])
})

test('full eller manglende lagring stopper ingenting', () => {
  const full = () => {
    throw new Error('QuotaExceededError')
  }
  for (const value of [undefined, storage({ setItem: full })]) {
    use(value)
    keepDraft('u1/t/cola/kari', draft())
    dropDraft('u1/t/cola/kari')
    forgetDrafts('u1')
    assert.deepEqual(found(kari), [])
  }
})
