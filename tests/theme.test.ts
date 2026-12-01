import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// The dark tokens are written twice: for the manual switch and for the system preference.
// CSS cannot share one block between the two selectors, so this keeps the copies identical.
test('mørkt tema har like tokens for valgt og system-mørkt', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  const block = (start: string) => {
    const from = css.indexOf(start)
    assert.ok(from >= 0, start)
    const body = css.slice(from + start.length, css.indexOf('}', from))
    return body
      .split(';')
      .map((line) => line.trim())
      .filter(Boolean)
  }
  const chosen = block(":root[data-theme='dark'] {")
  const system = block(":root:not([data-theme='light']) {")
  assert.ok(chosen.length > 20)
  assert.deepEqual(system, chosen)
})
