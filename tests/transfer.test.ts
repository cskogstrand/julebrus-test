import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { TasteTest, User } from '../shared/types.ts'
import { createAccount } from '../server/auth.ts'
import { exportDatabase, importDatabase } from '../server/database-transfer.ts'
import { createTest, HttpError, openStore, updateTest, visibleTests } from '../server/store.ts'

function addUser(
  db: DatabaseSync,
  id: string,
  username: string,
  role: User['role'] = 'user',
  name = username,
): User {
  db.prepare(
    'INSERT INTO users (id,name,firstName,lastName,username,role,passwordHash) VALUES (?,?,?,?,?,?,?)',
  ).run(id, name, name, '', username, role, 'private-hash-fixture')
  return { id, name, firstName: name, lastName: '', username, role }
}

// A calendar with a source, as the import of 2025 in earlier versions left it: guests only, and scores
// without smell.
function addWorkbook(db: DatabaseSync, owner: User | null) {
  const id = randomUUID()
  const test: TasteTest = {
    id,
    ownerId: owner?.id ?? null,
    name: 'Gammel smaking',
    startDate: '2025-12-01',
    endDate: '2025-12-01',
    reveal: 'hidden',
    participants: [{ id: 'gjest', name: 'Gjest', userId: null }],
    entries: [
      { id: 'brus', name: 'Fjellbrus julebrus', date: '2025-12-01', bonus: false, color: 'Rød', sugar: 'Ja', container: '' },
    ],
    scores: [
      { entryId: 'brus', participantId: 'gjest', taste: 6.5, texture: 5, christmas: 4, positive: 'God', negative: '' },
    ],
    activity: [],
  }
  db.prepare("INSERT INTO tests (id,source,document) VALUES (?,'workbook-2025',?)").run(id, JSON.stringify(test))
  return id
}

function isStatus(status: number) {
  return (error: unknown) => error instanceof HttpError && error.status === status
}

function sourceFixture() {
  const db = openStore(':memory:')
  try {
    const admin = addUser(db, 'owner', 'kildeadmin', 'admin')
    const user = addUser(db, 'source-user', 'samme.bruker')
    const missing = addUser(db, 'unmatched-user', 'ukjent', 'user', 'Jon')
    addUser(db, 'unused', 'privatubrukt')
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
      'private-session-fixture',
      admin.id,
      Date.now() + 3000,
    )
    db.prepare('INSERT INTO tokens (id,userId,name,hash,createdAt) VALUES (?,?,?,?,?)').run(
      's',
      admin.id,
      'private-token-fixture',
      'secret-hash',
      new Date().toISOString(),
    )
    const tasting = createTest(admin, {
      name: 'Smaking',
      startDate: '2026-12-01',
      endDate: '2026-12-02',
    })
    db.prepare('INSERT INTO tests (id,document) VALUES (?,?)').run(
      tasting.id,
      JSON.stringify(tasting),
    )
    const mutate = (path: string, body: Record<string, unknown>) =>
      updateTest(db, admin, tasting.id, path, body).id
    const account = mutate('participants', { userId: user.id })
    const unmatched = mutate('participants', { userId: missing.id })
    const guest = mutate('participants', { name: 'Jon' })
    const ordinary = mutate('entries', { name: 'Rød', date: tasting.startDate })
    const bonus = mutate('entries', { name: 'Brun', date: tasting.startDate, bonus: true })
    for (const participantId of [account, unmatched, guest]) {
      mutate('scores', {
        entryId: ordinary,
        participantId,
        taste: 7.2,
        texture: 10,
        christmas: 0,
        positive: 'Fin smak',
      })
      mutate('scores', {
        entryId: bonus,
        participantId,
        taste: 4,
        texture: 8.1,
        christmas: 3,
        negative: 'Lite kullsyre',
      })
    }
    const workbookId = addWorkbook(db, admin)
    const backup = JSON.parse(JSON.stringify(exportDatabase(db))) as ReturnType<
      typeof exportDatabase
    >
    return { backup, testId: tasting.id, workbookId, account, unmatched, guest }
  } finally {
    db.close()
  }
}

test('portabel eksport bevarer vurderinger, 2025-kilde, logg og lokale eller navngitte deltakere', () => {
  const { backup, testId, workbookId, account, unmatched, guest } = sourceFixture()
  const json = JSON.stringify(backup)
  for (const sensitive of [
    'private-hash-fixture',
    'private-session-fixture',
    'private-token-fixture',
    'secret-hash',
    'privatubrukt',
  ]) {
    assert.ok(!json.includes(sensitive))
  }
  assert.ok(backup.users.every((u) => Object.keys(u).sort().join(',') === 'id,username'))
  const db = openStore(':memory:')
  try {
    const local = addUser(db, 'destination-owner', 'lokaladmin', 'admin')
    const linked = addUser(db, 'local-user', 'samme.bruker')
    assert.throws(() => importDatabase(db, backup, linked), isStatus(403))
    assert.deepEqual(importDatabase(db, backup, local), { importedTests: 2, skippedTests: 0 })
    assert.deepEqual(importDatabase(db, backup, local), { importedTests: 0, skippedTests: 2 })
    const after = exportDatabase(db)
    const workbook = (file: typeof backup) => file.tests.find(({ source }) => source === 'workbook-2025')!.test
    assert.equal(workbook(after).id, workbookId)
    assert.equal(workbook(after).ownerId, local.id)
    assert.deepEqual(workbook(after).scores, workbook(backup).scores)
    assert.deepEqual(workbook(after).participants, workbook(backup).participants)
    assert.equal(workbook(after).entries[0].name, 'Fjellbrus Julebrus')
    const original = backup.tests.find(({ test }) => test.id === testId)!.test
    const restored = after.tests.find(({ test }) => test.id === testId)!.test
    assert.equal(restored.ownerId, local.id)
    assert.equal(restored.participants.find((p) => p.id === account)?.userId, linked.id)
    for (const id of [unmatched, guest]) {
      assert.deepEqual(
        restored.participants.find((p) => p.id === id),
        { id, name: 'Jon', userId: null },
      )
    }
    assert.deepEqual(restored.scores, original.scores)
    assert.deepEqual(restored.activity, original.activity)
    assert.deepEqual(restored.entries, original.entries)
    assert.deepEqual(importDatabase(db, after, local), { importedTests: 0, skippedTests: 2 })
    assert.equal(db.prepare('SELECT count(*) n FROM users').get()?.n, 2)
    const other = addUser(db, 'other-admin', 'andreadmin', 'admin')
    assert.deepEqual(importDatabase(db, backup, other), { importedTests: 0, skippedTests: 2 })
    assert.equal(
      exportDatabase(db).tests.find(({ test }) => test.id === testId)!.test.ownerId,
      local.id,
    )
  } finally {
    db.close()
  }
})

test('ugyldige relasjoner, struktur, poeng og duplikater avvises uten delvis import', () => {
  const { backup, testId } = sourceFixture()
  type Copy = typeof backup
  const tasting = (copy: Copy) => copy.tests.find(({ test }) => test.id === testId)!.test
  const invalid: ((copy: Copy) => void)[] = [
    (b) => {
      Object.assign(b, { version: 4 })
    },
    (b) => {
      Object.assign(b.users[0], { passwordHash: 'unwanted' })
    },
    (b) => {
      b.tests.push(b.tests[0])
    },
    (b) => {
      tasting(b).ownerId = 'unknown-user'
    },
    (b) => {
      tasting(b).participants[0].userId = 'unknown-user'
    },
    (b) => {
      tasting(b).participants[1].userId = tasting(b).participants[0].userId
    },
    (b) => {
      tasting(b).entries[0].date = '2026-02-30'
    },
    (b) => {
      tasting(b).entries[0].date = '2026-12-31'
    },
    (b) => {
      tasting(b).entries[1].bonus = false
    },
    (b) => {
      tasting(b).entries[1].id = tasting(b).entries[0].id
    },
    (b) => {
      tasting(b).scores[0].entryId = 'missing'
    },
    (b) => {
      tasting(b).scores[0].participantId = 'missing'
    },
    (b) => {
      Object.assign(tasting(b).scores[0], { taste: '8' })
    },
    (b) => {
      tasting(b).scores[0].texture = -0.1
    },
    (b) => {
      tasting(b).scores[0].christmas = 10.01
    },
    (b) => {
      tasting(b).scores.push(tasting(b).scores[0])
    },
    (b) => {
      tasting(b).activity[0].at = 'i går'
    },
    (b) => {
      tasting(b).activity.push(tasting(b).activity[0])
    },
  ]
  const db = openStore(':memory:')
  try {
    const actor = addUser(db, 'admin', 'lokal', 'admin')
    assert.throws(() => importDatabase(db, { ...backup, version: 4 }, actor), /ikke en fil fra Brusklubben/)
    assert.throws(() => importDatabase(db, { ...backup, users: null }, actor), /Filen er skadet/)
    for (const change of invalid) {
      const copy = structuredClone(backup)
      change(copy)
      assert.throws(() => importDatabase(db, copy, actor), isStatus(400))
      assert.equal(db.prepare('SELECT count(*) n FROM tests').get()?.n, 0)
    }
  } finally {
    db.close()
  }
})

test('kilde-, ID- og brukerkonflikter bevarer alle eksisterende data', () => {
  const { backup, testId } = sourceFixture()
  const db = openStore(':memory:')
  try {
    const actor = addUser(db, 'admin', 'lokal', 'admin')
    addWorkbook(db, actor)
    const ordered = structuredClone(backup)
    ordered.tests.sort((a, b) => Number(b.test.id === testId) - Number(a.test.id === testId))
    const before = exportDatabase(db).tests
    assert.throws(() => importDatabase(db, ordered, actor), isStatus(409))
    assert.deepEqual(exportDatabase(db).tests, before)
    const onlyTasting = {
      ...ordered,
      tests: ordered.tests.filter(({ test }) => test.id === testId),
    }
    importDatabase(db, onlyTasting, actor)
    const baseline = exportDatabase(db).tests
    const changed = structuredClone(onlyTasting)
    changed.tests[0].test.scores[0].taste = 1
    assert.throws(() => importDatabase(db, changed, actor), isStatus(409))
    addUser(db, 'source-user', 'annen.bruker')
    assert.throws(() => importDatabase(db, onlyTasting, actor), isStatus(409))
    assert.deepEqual(exportDatabase(db).tests, baseline)
  } finally {
    db.close()
  }
})

test('reveal følger eksporten, og eldre filer uten feltet leses som hidden', () => {
  const { backup, testId } = sourceFixture()
  type Copy = typeof backup
  const tasting = (copy: Copy) => copy.tests.find(({ test }) => test.id === testId)!.test
  const allHidden = (copy: Copy) => copy.tests.every(({ test }) => test.reveal === 'hidden')
  assert.ok(allHidden(backup))
  const older = structuredClone(backup)
  for (const { test } of older.tests) delete (test as Partial<TasteTest>).reveal
  const peek = structuredClone(backup)
  tasting(peek).reveal = 'peek'
  const unchanged = { importedTests: 0, skippedTests: 2 }
  const db = openStore(':memory:')
  try {
    const actor = addUser(db, 'admin', 'lokal', 'admin')
    for (const invalid of [
      (b: Copy) => Object.assign(tasting(b), { reveal: 'synlig' }),
      (b: Copy) => Object.assign(tasting(b), { reveal: null }),
      (b: Copy) => Object.assign(tasting(b).entries[0], { hidden: true }),
    ]) {
      const copy = structuredClone(backup)
      invalid(copy)
      assert.throws(() => importDatabase(db, copy, actor), isStatus(400))
    }
    assert.deepEqual(importDatabase(db, older, actor), { importedTests: 2, skippedTests: 0 })
    // With or without the field the test is the same, also when the stored document lacks it.
    for (const legacy of [false, true]) {
      if (legacy) db.exec("UPDATE tests SET document = json_remove(document, '$.reveal')")
      assert.ok(allHidden(exportDatabase(db)))
      assert.deepEqual(importDatabase(db, older, actor), unchanged)
      assert.deepEqual(importDatabase(db, backup, actor), unchanged)
      assert.throws(() => importDatabase(db, peek, actor), isStatus(409))
    }
    const withField = "SELECT count(*) n FROM tests WHERE document LIKE '%reveal%'"
    assert.equal(db.prepare(withField).get()?.n, 0)
  } finally {
    db.close()
  }
  const other = openStore(':memory:')
  try {
    const actor = addUser(other, 'admin', 'lokal', 'admin')
    importDatabase(other, peek, actor)
    const restored = exportDatabase(other)
    assert.equal(tasting(restored).reveal, 'peek')
    assert.deepEqual(importDatabase(other, JSON.parse(JSON.stringify(restored)), actor), unchanged)
  } finally {
    other.close()
  }
})

test('valgt vinner og regelen om én tier følger eksporten, og eldre filer uten dem virker', () => {
  const { backup, testId } = sourceFixture()
  const tasting = backup.tests.find(({ test }) => test.id === testId)!.test
  assert.ok(!('winnerId' in tasting))
  assert.equal(tasting.singleTen, true)
  tasting.winnerId = tasting.entries[1].id
  const db = openStore(':memory:')
  try {
    const local = addUser(db, 'destination-owner', 'lokaladmin', 'admin')
    const bad = structuredClone(backup)
    Object.assign(bad.tests.find(({ test }) => test.id === testId)!.test, { winnerId: 7 })
    assert.throws(() => importDatabase(db, bad, local), isStatus(400))
    const text = structuredClone(backup)
    Object.assign(text.tests.find(({ test }) => test.id === testId)!.test, { singleTen: 'ja' })
    assert.throws(() => importDatabase(db, text, local), isStatus(400))
    importDatabase(db, backup, local)
    const saved = exportDatabase(db).tests
    const after = saved.find(({ test }) => test.id === testId)!.test
    assert.equal(after.singleTen, true)
    assert.ok(!('singleTen' in saved.find(({ test }) => test.id !== testId)!.test))
    assert.equal(after.winnerId, tasting.winnerId)
  } finally {
    db.close()
  }
  // A file where the picked soda is gone loses the pick and nothing else.
  const other = openStore(':memory:')
  try {
    const local = addUser(other, 'destination-owner', 'lokaladmin', 'admin')
    tasting.winnerId = 'fjernet'
    importDatabase(other, backup, local)
    const after = exportDatabase(other).tests.find(({ test }) => test.id === testId)!.test
    assert.ok(!('winnerId' in after))
    assert.equal(after.entries.length, tasting.entries.length)
    assert.equal(after.scores.length, tasting.scores.length)
  } finally {
    other.close()
  }
})

test('valget om julescore følger eksporten, og poengene i filen må passe til det', () => {
  const { backup, testId } = sourceFixture()
  const find = (file: typeof backup) => file.tests.find(({ test }) => test.id === testId)!.test
  assert.ok(!('christmasScore' in find(backup)))
  const without = structuredClone(backup)
  find(without).christmasScore = false
  const db = openStore(':memory:')
  try {
    const local = addUser(db, 'destination-owner', 'lokaladmin', 'admin')
    // Julescore points in a calendar without it, none in one with it, and a setting that is not yes or no.
    assert.throws(() => importDatabase(db, without, local), isStatus(400))
    for (const score of find(without).scores) delete score.christmas
    const missing = structuredClone(without)
    delete find(missing).christmasScore
    assert.throws(() => importDatabase(db, missing, local), isStatus(400))
    const text = structuredClone(without)
    Object.assign(find(text), { christmasScore: 'nei' })
    assert.throws(() => importDatabase(db, text, local), isStatus(400))

    importDatabase(db, without, local)
    const saved = JSON.parse(JSON.stringify(exportDatabase(db))) as typeof backup
    assert.equal(find(saved).christmasScore, false)
    assert.deepEqual(find(saved).scores, find(without).scores)
    assert.ok(saved.tests.every(({ test }) => test.id === testId || !('christmasScore' in test)))
    // The same file again changes nothing.
    importDatabase(db, saved, local)
    assert.deepEqual(exportDatabase(db).tests, saved.tests)
  } finally {
    db.close()
  }
})

test('kontoer fra før fornavn og etternavn får navnet delt ved første mellomrom', (t) => {
  const path = join(mkdtempSync(join(tmpdir(), 'julebrus-names-')), 'db.sqlite')
  t.after(() => rmSync(dirname(path), { recursive: true, force: true }))
  const old = new DatabaseSync(path)
  old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL, passwordHash TEXT NOT NULL);
    INSERT INTO users VALUES ('a','Ann Kristin Hansen','ann','user','x'), ('b','Ola','ola','user','x');`)
  old.close()
  const db = openStore(path)
  assert.deepEqual(
    db.prepare('SELECT id, name, firstName, lastName FROM users ORDER BY id').all().map((r) => ({ ...r })),
    [
      { id: 'a', name: 'Ann Kristin Hansen', firstName: 'Ann', lastName: 'Kristin Hansen' },
      { id: 'b', name: 'Ola', firstName: 'Ola', lastName: '' },
    ],
  )
  db.close()
  // Opening again leaves corrected names alone.
  const again = openStore(path)
  again.prepare("UPDATE users SET firstName='Ann Kristin', lastName='Hansen' WHERE id='a'").run()
  again.close()
  assert.equal(openStore(path).prepare("SELECT firstName FROM users WHERE id='a'").get()?.firstName, 'Ann Kristin')
})

test('den første administratoren overtar en kalender med kilde som mangler eier', async () => {
  const db = openStore(':memory:')
  try {
    const id = addWorkbook(db, null)
    const admin = await createAccount(
      db,
      { name: 'Første', username: 'lokal', password: 'testpassord til oppsett' },
      true,
    )
    assert.deepEqual(visibleTests(db, admin).map((t) => [t.id, t.ownerId]), [[id, admin.id]])
  } finally {
    db.close()
  }
})
