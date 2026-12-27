import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { build } from 'vite'

// Licenses read and found fine to ship inside an MIT app. Read a new one before adding it here.
const accepted = ['MIT', 'ISC', 'OFL-1.1']

test('alt som følger med appen, har en godkjent lisens med tekst', async () => {
  const built = await build({ logLevel: 'error', build: { write: false } })
  assert.ok('output' in built)
  const file = built.output.find((item) => item.fileName === 'licenses.txt')
  assert.ok(file?.type === 'asset')
  const [, ...sections] = String(file.source).split(/^## (?=\S+ - \d)/m)
  const names = sections.map((section) => {
    const [, name, license] = section.match(/^(\S+) - \S+(?: \((.+)\))?\n/) ?? []
    assert.ok(accepted.includes(license), `${name}: ${license}`)
    assert.match(section, /copyright/i, name)
    return name
  })
  const { dependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const name of Object.keys(dependencies)) assert.ok(names.includes(name), name)
})
