import assert from 'node:assert/strict'
import test from 'node:test'
import { editable, following, mergeText, toSave, withOptions } from '../src/pages/register.ts'

const options = {
  colors: [
    { name: 'Rød', hex: '#e5484d' },
    { name: 'Brun', hex: '#9a5b2e' },
  ],
  sugars: [{ name: 'Ja', sugarFree: false }],
  containers: [{ name: 'Boks', shape: 'can' as const }],
}
const soda = (id: string, color: string) => ({
  id,
  brand: 'Tindebrus',
  name: 'Julebrus',
  color,
  sugar: 'Ja',
  container: 'Boks',
})
const products = [soda('a', 'rød'), soda('b', 'Brun')]

test('et nytt navn på en farge sendes med det gamle, og teller brusene', () => {
  const draft = editable(options)
  assert.deepEqual(JSON.parse(JSON.stringify(toSave(draft))), options)
  draft.colors[0].name = 'Rubin '
  assert.equal(following(products, 'colors', draft.colors[0]), 1)
  assert.equal(following(products, 'colors', draft.colors[1]), 0)
  assert.equal(toSave(draft).colors[0].from, 'Rød')
  assert.equal(toSave(draft).colors[1].from, undefined)
  assert.deepEqual(
    withOptions(products, draft).map((p) => p.color),
    ['Rubin', 'Brun'],
  )
  assert.equal(mergeText(withOptions(products, draft)), '')
})

test('to farger kan bytte navn uten at brusene slås sammen', () => {
  const draft = editable(options)
  draft.colors[0].name = 'Brun'
  draft.colors[1].name = 'Rød'
  assert.equal(mergeText(withOptions(products, draft)), '')
})

test('bruser som blir like, gir et spørsmål om sammenslåing', () => {
  const draft = editable(options)
  draft.colors = [{ ...draft.colors[0], name: 'Brun' }]
  assert.match(mergeText(withOptions(products, draft)), /^2 bruser blir til 1, .*Tindebrus Julebrus/)
})
