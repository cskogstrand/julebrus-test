import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Entry, Product, Reveal, SodaOptions, TasteTest, User } from '../shared/types.ts'
import { osloToday } from '../shared/date.ts'
import { defaultSodaOptions } from '../shared/options.ts'
import { productKey, productLabel } from '../shared/products.ts'
import { jpegPrefix, maxPhotoBytes } from '../shared/photo.ts'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function requireValue(
  condition: unknown,
  status: number,
  message: string,
): asserts condition {
  if (!condition) throw new HttpError(status, message)
}

export type Body = Record<string, unknown>

export function decodePhoto(input: unknown) {
  const message = 'Bildet må være et JPEG-bilde på opptil 384 KiB.'
  requireValue(typeof input === 'string' && input.startsWith(jpegPrefix), 400, message)
  const encoded = input.slice(jpegPrefix.length)
  requireValue(encoded.length <= 4 * Math.ceil(maxPhotoBytes / 3), 413, message)
  const bytes = Buffer.from(encoded, 'base64')
  requireValue(
    bytes.length >= 5 &&
      bytes.readUIntBE(0, 3) === 0xffd8ff &&
      bytes.readUInt16BE(bytes.length - 2) === 0xffd9 &&
      bytes.toString('base64') === encoded,
    400,
    message,
  )
  return { id: createHash('sha256').update(bytes).digest('hex'), bytes }
}

export function storePhoto(db: DatabaseSync, testId: string, id: string, bytes: Buffer) {
  db.prepare('INSERT OR IGNORE INTO photos (testId, id, jpeg) VALUES (?,?,?)').run(
    testId,
    id,
    bytes,
  )
}

export function field(input: unknown, label: string, limit: number, optional = false): string {
  if (optional && input == null) return ''
  requireValue(typeof input === 'string', 400, `Mangler ${label}.`)
  const value = input.trim()
  requireValue(
    value.length <= limit && (optional || value.length > 0),
    400,
    `Ugyldig ${label}. Maks ${limit} tegn.`,
  )
  return value
}

export function dateField(input: unknown): string {
  const date = field(input, 'dato', 10)
  const parsed = new Date(date + 'T00:00:00Z')
  requireValue(
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === date,
    400,
    'Velg en gyldig dato.',
  )
  return date
}

export function revealField(input: unknown, fallback: Reveal = 'hidden'): Reveal {
  if (input === undefined) return fallback
  requireValue(
    input === 'hidden' || input === 'peek' || input === 'open',
    400,
    'Velg om kommende bruser skal være skjult, kunne kikkes på eller vises åpent.',
  )
  return input
}

export function openStore(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('user','admin')), passwordHash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL,
      hash TEXT NOT NULL UNIQUE, createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tests (
      id TEXT PRIMARY KEY, source TEXT UNIQUE, document TEXT NOT NULL CHECK(json_valid(document))
    );
    CREATE TABLE IF NOT EXISTS photos (
      testId TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      id TEXT NOT NULL, jpeg BLOB NOT NULL, PRIMARY KEY(testId, id)
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK(json_valid(value))
    );
    CREATE TABLE IF NOT EXISTS avatars (
      userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, jpeg BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, brand TEXT NOT NULL, name TEXT NOT NULL,
      color TEXT NOT NULL, sugar TEXT NOT NULL, container TEXT NOT NULL
    );
  `)
  // Photos of linked sodas were kept per test before. Each product gets the newest one its sodas
  // had; the test copies stay where they were.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='product_photos'").get()) {
    db.exec(`
      BEGIN;
      CREATE TABLE product_photos (
        productId TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
        id TEXT NOT NULL, jpeg BLOB NOT NULL
      );
      INSERT OR IGNORE INTO product_photos (productId, id, jpeg)
        SELECT json_extract(e.value,'$.productId'), p.id, p.jpeg
        FROM tests t, json_each(t.document,'$.entries') AS e
        JOIN photos p ON p.testId = t.id AND p.id = json_extract(e.value,'$.photoId')
        WHERE json_extract(e.value,'$.productId') IN (SELECT id FROM products)
        ORDER BY json_extract(t.document,'$.startDate') DESC, json_extract(e.value,'$.date') DESC;
      COMMIT;
    `)
  }
  // Names were one field before. Split at the first space; administrators correct the rest.
  const columns = db.prepare('PRAGMA table_info(users)').all()
  if (!columns.some((column) => column.name === 'firstName')) {
    db.exec(`
      ALTER TABLE users ADD COLUMN firstName TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN lastName TEXT NOT NULL DEFAULT '';
      UPDATE users SET firstName = substr(name, 1, instr(name || ' ', ' ') - 1),
        lastName = trim(substr(name, instr(name || ' ', ' ') + 1));
    `)
  }
  // Keys from before access levels read as much as their account.
  if (!db.prepare('PRAGMA table_info(tokens)').all().some((column) => column.name === 'access')) {
    db.exec(
      "ALTER TABLE tokens ADD COLUMN access TEXT NOT NULL DEFAULT 'full' CHECK(access IN ('full','participant'))",
    )
  }
  return db
}

// First and last name from `firstName`/`lastName`, or from a single `name` split at its first space.
// Null when the body has none of them.
export function nameFields(data: Body) {
  let firstName: string
  let lastName: string
  if (data.firstName !== undefined) {
    firstName = field(data.firstName, 'fornavn', 80)
    lastName = field(data.lastName ?? '', 'etternavn', 80, true)
  } else if (data.name !== undefined) {
    const name = field(data.name, 'navn', 80).replace(/\s+/g, ' ')
    const space = name.indexOf(' ')
    firstName = space < 0 ? name : name.slice(0, space)
    lastName = space < 0 ? '' : name.slice(space + 1)
  } else return null
  return { firstName, lastName, name: (firstName + ' ' + lastName).trim() }
}

// No asynchronous work inside a mutation. BEGIN IMMEDIATE serializes writers across processes.
export function transaction<T>(db: DatabaseSync, action: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = action()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function sodaOptions(db: DatabaseSync): SodaOptions {
  const row = db.prepare("SELECT value FROM settings WHERE key='sodaOptions'").get()
  return row ? JSON.parse(String(row.value)) : defaultSodaOptions
}

// Replaces the lists. Sodas keep the values they already have, whether or not they are still listed.
export function saveSodaOptions(db: DatabaseSync, data: Body) {
  function list<T>(input: unknown, label: string, rest: (item: Body, name: string) => T) {
    requireValue(
      Array.isArray(input) && input.length >= 1 && input.length <= 40,
      400,
      `Listen over ${label} må ha mellom 1 og 40 valg.`,
    )
    const seen = new Set<string>()
    return input.map((item: unknown) => {
      requireValue(
        item && typeof item === 'object' && !Array.isArray(item),
        400,
        `Ugyldig valg i listen over ${label}.`,
      )
      const row = item as Body
      const name = typeof row.name === 'string' ? row.name.trim() : ''
      requireValue(
        name.length >= 1 && name.length <= 80,
        400,
        `Alle ${label} må ha et navn på opptil 80 tegn.`,
      )
      const folded = name.toLocaleLowerCase('nb')
      requireValue(!seen.has(folded), 400, `«${name}» står flere ganger i listen over ${label}.`)
      seen.add(folded)
      return { name, ...rest(row, name) }
    })
  }
  const options: SodaOptions = {
    colors: list(data.colors, 'farger', ({ hex }, name) => {
      requireValue(
        typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex),
        400,
        `Fargen «${name}» må ha en fargekode på formen #rrggbb.`,
      )
      return { hex: hex.toLowerCase() }
    }),
    sugars: list(data.sugars, 'sukkervalg', ({ sugarFree }, name) => {
      requireValue(typeof sugarFree === 'boolean', 400, `Velg om «${name}» er sukkerfri.`)
      return { sugarFree }
    }),
    containers: list(data.containers, 'emballasjer', ({ shape }, name) => {
      requireValue(
        shape === 'glass' || shape === 'plastic' || shape === 'can',
        400,
        `Velg form for emballasjen «${name}»: glassflaske, plastflaske eller boks.`,
      )
      return { shape }
    }),
  }
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('sodaOptions', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(JSON.stringify(options))
}

export function canManage(user: User, test: TasteTest) {
  return user.role === 'admin' || test.ownerId === user.id
}

export function canRead(user: User, test: TasteTest) {
  return canManage(user, test) || test.participants.some((person) => person.userId === user.id)
}

export function catalog(db: DatabaseSync): Map<string, Product> {
  const rows = db
    .prepare(
      `SELECT p.id, brand, name, color, sugar, container, f.id AS photoId
      FROM products p LEFT JOIN product_photos f ON f.productId = p.id`,
    )
    .all()
  return new Map(
    rows.map(({ photoId, ...row }) => [
      String(row.id),
      { ...row, ...(photoId == null ? {} : { photoId }) } as unknown as Product,
    ]),
  )
}

// The JPEG with this ID, wherever it is stored. IDs are content hashes, so any copy will do.
function anyPhoto(db: DatabaseSync, id: string) {
  const row = db
    .prepare(
      'SELECT jpeg FROM photos WHERE id=? UNION ALL SELECT jpeg FROM product_photos WHERE id=? LIMIT 1',
    )
    .get(id, id)
  return row?.jpeg as Uint8Array | undefined
}

// A photo the test shows: its own, or the product photo of one of its sodas.
export function testPhoto(db: DatabaseSync, test: TasteTest, id: string) {
  const own = db.prepare('SELECT jpeg FROM photos WHERE testId=? AND id=?').get(test.id, id)
  if (own) return own.jpeg as Uint8Array
  const entry = test.entries.find((e) => e.productId && e.photoId === id)
  const row =
    entry &&
    db
      .prepare('SELECT jpeg FROM product_photos WHERE productId=? AND id=?')
      .get(entry.productId!, id)
  return row?.jpeg as Uint8Array | undefined
}

// Keeps `photoId`, the soda's photo before it was (re)linked, where the soda now reads it: on its
// product when that has no photo yet, in the test's photos when the soda is free text.
export function placePhoto(db: DatabaseSync, testId: string, entry: Entry, photoId?: string) {
  const jpeg = photoId && anyPhoto(db, photoId)
  if (entry.productId) {
    if (jpeg) {
      db.prepare('INSERT OR IGNORE INTO product_photos (productId, id, jpeg) VALUES (?,?,?)').run(
        entry.productId,
        photoId,
        jpeg,
      )
    }
    const row = db.prepare('SELECT id FROM product_photos WHERE productId=?').get(entry.productId)
    if (row) entry.photoId = String(row.id)
    else delete entry.photoId
  } else if (jpeg) {
    storePhoto(db, testId, photoId, Buffer.from(jpeg))
    entry.photoId = photoId
  } else delete entry.photoId
}

// Uniqueness is checked here rather than by SQLite, whose NOCASE does not fold æøå.
export function findOrCreateProduct(
  db: DatabaseSync,
  values: Omit<Product, 'id'>,
  preferredId?: string,
): Product {
  const key = productKey(values)
  const products = catalog(db)
  for (const product of products.values()) if (productKey(product) === key) return product
  const id = preferredId && !products.has(preferredId) ? preferredId : randomUUID()
  const product = { id, ...values }
  db.prepare(
    'INSERT INTO products (id, brand, name, color, sugar, container) VALUES (?,?,?,?,?,?)',
  ).run(id, values.brand, values.name, values.color, values.sugar, values.container)
  return product
}

export function linkEntry(entry: Entry, product: Product) {
  Object.assign(entry, {
    productId: product.id,
    name: productLabel(product),
    brand: product.brand,
    productName: product.name,
    color: product.color,
    sugar: product.sugar,
    container: product.container,
  })
  // The photo belongs to the product too.
  if (product.photoId) entry.photoId = product.photoId
  else delete entry.photoId
}

export function unlinkEntry(entry: Entry) {
  delete entry.productId
  delete entry.brand
  delete entry.productName
}

// The only place stored documents are parsed. Tests saved before reveal existed read as hidden.
// Linked entries get the product's current values.
export function storedTest(document: unknown, products: Map<string, Product>): TasteTest {
  const test: TasteTest = JSON.parse(String(document))
  test.reveal ??= 'hidden'
  for (const entry of test.entries) {
    if (!entry.productId) continue
    const product = products.get(entry.productId)
    if (product) linkEntry(entry, product)
    else unlinkEntry(entry)
  }
  return test
}

// What the user may see: future sodas stay secret to participants while the test is hidden.
// `manager` false gives a test leader or administrator the participants' view.
export function forViewer(
  test: TasteTest,
  user: User,
  today = osloToday(),
  manager = canManage(user, test),
): TasteTest {
  if (manager || test.reveal !== 'hidden') return test
  const secret = test.entries.filter((e) => e.date > today)
  const ids = new Set(secret.map((e) => e.id))
  return {
    ...test,
    entries: test.entries.map((entry) => {
      if (!ids.has(entry.id)) return entry
      const { id, date, bonus } = entry
      return { id, date, bonus, name: '', color: '', sugar: '', container: '', hidden: true }
    }),
    scores: test.scores.filter((s) => !ids.has(s.entryId)),
    skips: test.skips?.filter((s) => !ids.has(s.entryId)),
    activity: test.activity.filter((a) => {
      const text = a.text.toLocaleLowerCase('nb')
      return !secret.some((e) => text.includes(e.name.toLocaleLowerCase('nb')))
    }),
  }
}

export function visibleTests(db: DatabaseSync, user: User): TasteTest[] {
  const rows = db
    .prepare(
      `SELECT document FROM tests WHERE ? = 'admin'
    OR json_extract(document,'$.ownerId') = ?
    OR EXISTS (SELECT 1 FROM json_each(tests.document,'$.participants') AS p WHERE json_extract(p.value,'$.userId') = ?)
    ORDER BY json_extract(document,'$.startDate') DESC, rowid DESC`,
    )
    .all(user.role, user.id, user.id)
  const products = catalog(db)
  return rows.map((row) => storedTest(row.document, products))
}

export function readTest(db: DatabaseSync, user: User, id: string): TasteTest {
  const row = db.prepare('SELECT document FROM tests WHERE id=?').get(id)
  const test = row && storedTest(row.document, catalog(db))
  requireValue(test && canRead(user, test), 404, 'Fant ikke kalenderen.')
  return test
}

// Participants store a copy of their account's name.
export function renameParticipants(db: DatabaseSync, userId: string, name: string) {
  const update = db.prepare('UPDATE tests SET document = ? WHERE id = ?')
  const rows = db
    .prepare(
      `SELECT id, document FROM tests WHERE EXISTS (
        SELECT 1 FROM json_each(tests.document,'$.participants') AS p WHERE json_extract(p.value,'$.userId') = ?)`,
    )
    .all(userId)
  const products = catalog(db)
  for (const row of rows) {
    const test = storedTest(row.document, products)
    for (const person of test.participants) if (person.userId === userId) person.name = name
    update.run(JSON.stringify(test), row.id)
  }
}

export function record(test: TasteTest, text: string) {
  test.activity.unshift({ id: randomUUID(), at: new Date().toISOString(), text })
}

export function createTest(user: User, data: Body): TasteTest {
  const name = field(data.name, 'testnavn', 160)
  const startDate = dateField(data.startDate)
  const endDate = dateField(data.endDate)
  requireValue(startDate <= endDate, 400, 'Sluttdato må være på eller etter startdato.')
  return {
    id: randomUUID(),
    name,
    startDate,
    endDate,
    reveal: revealField(data.reveal),
    ownerId: user.id,
    participants: [{ id: randomUUID(), name: user.name, userId: user.id }],
    entries: [],
    scores: [],
    activity: [],
  }
}

export function updateTest(db: DatabaseSync, user: User, id: string, action: string, data: Body) {
  return transaction(db, () => {
    const test = readTest(db, user, id)
    const manager = canManage(user, test)
    requireValue(
      manager || action === 'scores',
      403,
      'Bare testlederen eller en administrator kan endre kalenderen.',
    )
    let resultId = id
    let ids: string[] | undefined
    switch (action) {
      case '': {
        const name = field(data.name, 'testnavn', 160)
        const startDate = dateField(data.startDate)
        const endDate = dateField(data.endDate)
        const reveal = revealField(data.reveal, test.reveal)
        requireValue(
          startDate <= endDate &&
            test.entries.every((e) => startDate <= e.date && e.date <= endDate),
          400,
          'Perioden må dekke alle planlagte bruser.',
        )
        Object.assign(test, { name, startDate, endDate, reveal })
        if (data.photo !== undefined) {
          const old = test.photoId
          if (data.photo === null) delete test.photoId
          else {
            const photo = decodePhoto(data.photo)
            storePhoto(db, id, photo.id, photo.bytes)
            test.photoId = photo.id
          }
          if (old && old !== test.photoId) dropPhoto(db, test, old)
        }
        record(test, `${user.name} endret oppsettet.`)
        break
      }
      case 'entries': {
        const entry = entryFields(db, test, data)
        const previous = test.entries.find((e) => e.id === entry.id)
        requireValue(data.id == null || previous, 404, 'Fant ikke brusen.')
        requireValue(
          !previous ||
            previous.date === entry.date ||
            !test.scores.some((s) => s.entryId === entry.id),
          409,
          `«${entry.name}» har poeng og er låst til datoen.`,
        )
        requireValue(
          entry.bonus ||
            !test.entries.some((e) => e.date === entry.date && e.id !== entry.id && !e.bonus),
          409,
          'Dagen har allerede en brus. Velg bonusbrus eller en annen dato.',
        )
        const saved: Entry = previous ?? entry
        const oldPhoto = previous?.photoId
        if (previous) {
          unlinkEntry(previous)
          Object.assign(previous, entry)
          placePhoto(db, id, previous, oldPhoto)
        } else test.entries.push(saved)
        if (data.photo !== undefined) {
          const photo = data.photo === null ? undefined : decodePhoto(data.photo)
          // A linked soda's photo is its product's, in every calendar.
          if (saved.productId) {
            db.prepare('DELETE FROM product_photos WHERE productId=?').run(saved.productId)
            if (photo) {
              db.prepare('INSERT INTO product_photos (productId, id, jpeg) VALUES (?,?,?)').run(
                saved.productId,
                photo.id,
                photo.bytes,
              )
            }
          } else if (photo) storePhoto(db, id, photo.id, photo.bytes)
          if (photo) saved.photoId = photo.id
          else delete saved.photoId
        }
        if (oldPhoto && oldPhoto !== saved.photoId) dropPhoto(db, test, oldPhoto)
        test.entries.sort(byDate)
        record(
          test,
          `${user.name} ${previous ? 'endret' : 'la til'} ${entry.name}${entry.bonus ? ' (bonusbrus)' : ''}.`,
        )
        resultId = entry.id
        break
      }
      // The submitted list is the whole calendar: rows with an id are updated, the rest are new,
      // and entries left out are removed.
      case 'calendar': {
        const rows = data.entries
        requireValue(
          Array.isArray(rows) && rows.length <= 400,
          400,
          'Kalenderen må være en liste med opptil 400 bruser.',
        )
        const scored = new Set(test.scores.map((s) => s.entryId))
        let added = 0
        let changed = 0
        const entries: Entry[] = rows.map((row) => {
          requireValue(
            row && typeof row === 'object' && !Array.isArray(row),
            400,
            'Ugyldig brus i kalenderen.',
          )
          const entry = entryFields(db, test, row)
          const previous = test.entries.find((e) => e.id === entry.id)
          requireValue(row.id == null || previous, 404, 'Fant ikke brusen.')
          if (!previous) {
            added++
            return entry
          }
          requireValue(
            previous.date === entry.date || !scored.has(entry.id),
            409,
            `«${entry.name}» har poeng og er låst til datoen.`,
          )
          const updated: Entry = { ...previous }
          unlinkEntry(updated)
          Object.assign(updated, entry)
          placePhoto(db, id, updated, previous.photoId)
          if (!isDeepStrictEqual(previous, updated)) changed++
          return updated
        })
        ids = entries.map((e) => e.id)
        const kept = new Set(ids)
        requireValue(kept.size === ids.length, 400, 'Samme brus står flere ganger i kalenderen.')
        const ordinary = entries.filter((e) => !e.bonus).map((e) => e.date)
        const crowded = ordinary.find((date, i) => ordinary.indexOf(date) !== i)
        if (crowded) {
          throw new HttpError(
            409,
            `Flere ordinære bruser er lagt på ${dayLabel(crowded)}. Marker en av dem som bonusbrus.`,
          )
        }
        const before = test.entries
        const removed = before.filter((e) => !kept.has(e.id))
        for (const entry of removed) {
          requireValue(!scored.has(entry.id), 409, `«${entry.name}» har poeng og kan ikke fjernes.`)
        }
        const parts = [
          [added, added === 1 ? 'ny' : 'nye'],
          [changed, 'endret'],
          [removed.length, 'fjernet'],
        ].flatMap(([count, word]) => (count ? [`${count} ${word}`] : []))
        if (!parts.length) return { id, ids }
        test.entries = entries.sort(byDate)
        test.skips = test.skips?.filter((s) => kept.has(s.entryId))
        for (const { photoId } of before) if (photoId) dropPhoto(db, test, photoId)
        record(test, `${user.name} oppdaterte kalenderen: ${parts.join(', ')}.`)
        break
      }
      case 'participants': {
        const previous =
          data.id == null ? undefined : test.participants.find((p) => p.id === data.id)
        requireValue(data.id == null || previous, 404, 'Fant ikke deltakeren.')
        if (data.remove === true) {
          requireValue(previous, 404, 'Fant ikke deltakeren.')
          requireValue(
            !test.scores.some((s) => s.participantId === previous.id),
            409,
            `${previous.name} har gitt poeng og kan ikke fjernes.`,
          )
          test.participants.splice(test.participants.indexOf(previous), 1)
          test.skips = test.skips?.filter((s) => s.participantId !== previous.id)
          record(test, `${user.name} fjernet deltakeren ${previous.name}.`)
          resultId = previous.id
          break
        }
        const userId = data.userId == null ? null : field(data.userId, 'bruker-ID', 80)
        requireValue(
          !previous?.userId || previous.userId === userId,
          409,
          'En tilknyttet brukerkonto kan ikke erstattes.',
        )
        const account = userId && db.prepare('SELECT name FROM users WHERE id=?').get(userId)
        requireValue(!userId || account, 400, 'Fant ikke brukerkontoen.')
        const name = account ? String(account.name) : field(data.name, 'deltakernavn', 80)
        requireValue(
          !userId || !test.participants.some((p) => p.userId === userId && p.id !== previous?.id),
          409,
          'Denne brukeren deltar allerede.',
        )
        requireValue(
          userId ||
            !test.participants.some(
              (p) =>
                !p.userId &&
                p.id !== previous?.id &&
                p.name.toLocaleLowerCase('nb') === name.toLocaleLowerCase('nb'),
            ),
          409,
          'En deltaker har allerede dette navnet.',
        )
        const participant = { id: previous?.id ?? randomUUID(), name, userId }
        if (previous) Object.assign(previous, participant)
        else test.participants.push(participant)
        record(
          test,
          `${user.name} ${previous ? 'endret deltakeren' : 'la til deltakeren'} ${name}.`,
        )
        resultId = participant.id
        break
      }
      case 'scores': {
        const participant = test.participants.find((p) => p.id === data.participantId)
        const entry = test.entries.find((e) => e.id === data.entryId)
        requireValue(participant && entry, 404, 'Fant ikke brusen eller deltakeren i denne kalenderen.')
        requireValue(
          manager || participant.userId === user.id,
          403,
          'Du kan bare føre dine egne poeng.',
        )
        requireValue(
          manager || test.reveal !== 'hidden' || entry.date <= osloToday(),
          403,
          'Luken er ikke åpnet ennå.',
        )
        const previous = test.scores.find(
          (s) => s.participantId === participant.id && s.entryId === entry.id,
        )
        const skips = (test.skips ??= [])
        const skipped = skips.findIndex(
          (s) => s.participantId === participant.id && s.entryId === entry.id,
        )
        resultId = entry.id
        // `skip` true or false marks the participant as sitting the soda out, or undoes it.
        if (data.skip !== undefined) {
          requireValue(typeof data.skip === 'boolean', 400, 'Ugyldig «står over».')
          requireValue(!previous, 409, `${participant.name} har allerede gitt poeng for ${entry.name}.`)
          if (data.skip === (skipped >= 0)) break
          if (data.skip) skips.push({ entryId: entry.id, participantId: participant.id })
          else skips.splice(skipped, 1)
          record(
            test,
            data.skip
              ? `${user.name} markerte at ${participant.name} står over ${entry.name}.`
              : `${user.name} angret at ${participant.name} står over ${entry.name}.`,
          )
          break
        }
        if (skipped >= 0) skips.splice(skipped, 1)
        const score = {
          entryId: entry.id,
          participantId: participant.id,
          taste: points(data.taste),
          texture: points(data.texture),
          christmas: points(data.christmas),
          // Optional, so clients from before smell can still save. Left as it was when absent.
          ...(data.smell == null ? {} : { smell: points(data.smell) }),
          positive: field(data.positive, 'positiv kommentar', 1500, true),
          negative: field(data.negative, 'negativ kommentar', 1500, true),
        }
        if (previous) Object.assign(previous, score)
        else test.scores.push(score)
        record(
          test,
          `${user.name} ${previous ? 'oppdaterte' : 'registrerte'} poeng for ${entry.name}${user.id === participant.userId ? '' : ' på vegne av ' + participant.name}.`,
        )
        break
      }
      default:
        throw new HttpError(404, 'Ukjent handling.')
    }
    db.prepare('UPDATE tests SET document = ? WHERE id = ?').run(JSON.stringify(test), id)
    return { id: resultId, ids }
  })
}

// Deletes the photo once neither the test nor any of its sodas uses it.
function dropPhoto(db: DatabaseSync, test: TasteTest, photoId: string) {
  if (test.photoId === photoId || test.entries.some((e) => e.photoId === photoId)) return
  db.prepare('DELETE FROM photos WHERE testId=? AND id=?').run(test.id, photoId)
}

const byDate = (a: Entry, b: Entry) =>
  a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus)

const dayLabel = (date: string) =>
  new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  )

// With a brand the soda is linked to the product with these five values, created when it is new,
// and `name` is ignored. Without one it is a free-text soda as before.
function entryFields(db: DatabaseSync, test: TasteTest, data: Body): Entry {
  const linked = data.brand != null
  const entry = {
    id: data.id == null ? randomUUID() : field(data.id, 'brus-ID', 80),
    name: linked ? '' : field(data.name, 'brusnavn', 160),
    date: dateField(data.date),
    bonus: data.bonus ?? false,
    color: field(data.color, 'farge', 80, true),
    sugar: field(data.sugar, 'sukker', 80, true),
    container: field(data.container, 'emballasje', 80, true),
  }
  requireValue(typeof entry.bonus === 'boolean', 400, 'Velg om dette er en bonusbrus.')
  requireValue(
    test.startDate <= entry.date && entry.date <= test.endDate,
    400,
    'Datoen må være innenfor testperioden.',
  )
  const result: Entry = { ...entry, bonus: entry.bonus }
  if (linked) {
    const { color, sugar, container } = entry
    const brand = productField(data.brand, 'merke')
    const name = productField(data.productName, 'navn på brusen')
    linkEntry(result, findOrCreateProduct(db, { brand, name, color, sugar, container }))
  }
  return result
}

export function productField(input: unknown, label: string) {
  return field(input, label, 80).replace(/\s+/g, ' ')
}

function points(value: unknown): number {
  requireValue(
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10,
    400,
    'Alle kriteriene må ha poeng mellom 0 og 10.',
  )
  return value
}
