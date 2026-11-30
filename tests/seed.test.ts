import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createAccount, needsSetup } from '../server/auth.ts'
import { importArchive } from '../server/archive.ts'
import { openStore, visibleTests } from '../server/store.ts'

const cli = fileURLToPath(new URL('../scripts/seed-2025.ts', import.meta.url))

function workspace(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'julebrus-seed-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  return {
    cwd,
    seed: (databasePath = '') =>
      execFileSync(process.execPath, [cli], {
        cwd,
        env: { ...process.env, JULEBRUS_DB: databasePath },
        encoding: 'utf8',
      }),
  }
}

test('seed på tom database lar første administrator overta 2025-testen', async (t) => {
  const { cwd, seed } = workspace(t)
  assert.match(seed(), /Importerte/)
  const db = openStore(join(cwd, 'data/julebrus.sqlite'))
  try {
    assert.equal(needsSetup(db), true)
    assert.equal(db.prepare('SELECT 1 FROM sessions').get(), undefined)
    assert.equal(db.prepare('SELECT 1 FROM tokens').get(), undefined)
    const row = db.prepare('SELECT id,document FROM tests').get()!
    assert.equal(JSON.parse(String(row.document)).ownerId, null)
    assert.match(seed(), /finnes allerede/)
    assert.deepEqual(db.prepare('SELECT id,document FROM tests').all(), [row])
    const admin = await createAccount(
      db,
      { name: 'Første', username: 'lokal', password: 'testpassord til oppsett' },
      true,
    )
    const [archive] = visibleTests(db, admin)
    assert.equal(archive.ownerId, admin.id)
    assert.equal(archive.entries.length, 25)
    assert.equal(archive.scores.length, 100)
    assert.ok(archive.participants.every((person) => person.userId === null))
    assert.deepEqual(importArchive(db, admin), { id: row.id })
    assert.match(seed(), /finnes allerede/)
    assert.deepEqual(visibleTests(db, admin), [archive])
  } finally {
    db.close()
  }
})

test('seed bruker JULEBRUS_DB og den først opprettede administratoren', async (t) => {
  const { cwd, seed } = workspace(t)
  const path = join(cwd, 'annen.sqlite')
  const db = openStore(path)
  try {
    const credentials = { name: 'Administrator', password: 'testpassord til oppsett' }
    const first = await createAccount(db, { ...credentials, username: 'z-først' }, true)
    await createAccount(db, { ...credentials, username: 'a-andre', role: 'admin' }, false)
    assert.match(seed(path), /Importerte/)
    const [archive] = visibleTests(db, first)
    assert.equal(archive.ownerId, first.id)
    assert.equal(archive.activity.length, 1)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get()?.n, 2)
  } finally {
    db.close()
  }
})
