import assert from 'node:assert/strict'
import test from 'node:test'
import { links, parseRoute } from '../src/model.ts'
import { direction } from '../src/motion.ts'

const way = (from: string, to: string) => direction(parseRoute(from), parseRoute(to))

test('a page change knows its direction, and going back reverses it', () => {
  const door = links.day('t', '2026-12-05', { entryId: 'e', participantId: 'p' })
  for (const [from, to] of [
    [links.home, links.test('t')],
    [links.sodas(), links.day('t', '2026-12-05')],
    [links.test('t'), door],
    [links.results('t'), links.people('t', 'p')],
  ]) {
    assert.equal(way(from, to), 'in', from + ' to ' + to)
    assert.equal(way(to, from), 'out', to + ' to ' + from)
  }
  for (const [from, to] of [
    [links.test('t'), links.results('t')],
    [links.results('t'), links.setup('t')],
    [door, links.day('t', '2026-12-06')],
    [links.home, links.sodas()],
    [links.sodas(), links.account],
    [links.account, links.admin()],
  ]) {
    assert.equal(way(from, to), 'next', from + ' to ' + to)
    assert.equal(way(to, from), 'previous', to + ' to ' + from)
  }
})

test('pages that do not lie beside each other have no direction', () => {
  for (const [from, to] of [
    [links.login, links.home],
    [links.test('t'), links.login],
    ['#/', links.test('t')],
    [links.test('t'), links.results('other')],
    [links.setup('t'), links.setup('t', 'deltakere')],
    [links.day('t', '2026-12-05'), links.people('t', 'p')],
    [links.day('t', '2026-12-05'), links.day('t', '2026-12-05', true)],
  ])
    assert.equal(way(from, to), null, from + ' to ' + to)
})
