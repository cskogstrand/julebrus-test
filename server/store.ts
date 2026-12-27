import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type {
  Entry,
  Product,
  ProductPhoto,
  Reveal,
  Score,
  SodaOptions,
  TasteTest,
  User,
} from '../shared/types.ts'
import { osloToday } from '../shared/date.ts'
import { defaultSodaOptions } from '../shared/options.ts'
import {
  brandsOf,
  productKey,
  productLabel,
  sameText,
  splitSodaName,
  tidy,
} from '../shared/products.ts'
import { jpegPrefix, maxPhotoBytes } from '../shared/photo.ts'
import { criteria, finished, missing, samePoints, standings, tenHolders, unsealed } from '../shared/ranking.ts'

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
  const message = 'Bildet kunne ikke brukes. Prøv et annet bilde.'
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
  const value = typeof input === 'string' ? input.trim() : ''
  requireValue(typeof input === 'string' && (optional || value), 400, `Skriv inn ${label}.`)
  requireValue(
    value.length <= limit,
    400,
    `${label[0].toUpperCase() + label.slice(1)} kan ha høyst ${limit} tegn.`,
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
    'Velg hva deltakerne kan se før dagen.',
  )
  return input
}

function singleTenField(input: unknown, fallback: boolean): boolean {
  if (input === undefined) return fallback
  requireValue(typeof input === 'boolean', 400, 'Velg om hver deltaker bare kan gi én tier per kategori.')
  return input
}

function christmasScoreField(input: unknown): boolean {
  requireValue(typeof input === 'boolean', 400, 'Velg om brusene skal få julescore.')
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
  // Every photo of a product, dated: a soda's photo by its date, one added on the product by the day
  // it was added. testId and entryId tell which soda a photo came from. Sodas point at a photo here;
  // the tests' own photos table keeps only the tests' header pictures. Earlier databases kept the
  // sodas' photos in their tests, and a development build one photo per product.
  const photoColumns = db.prepare('PRAGMA table_info(product_photos)').all()
  if (!photoColumns.some((column) => column.name === 'date')) {
    const legacy = photoColumns.length > 0
    db.exec(`
      BEGIN;
      ${legacy ? 'ALTER TABLE product_photos RENAME TO legacy_product_photos;' : ''}
      CREATE TABLE product_photos (
        productId TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        id TEXT NOT NULL, jpeg BLOB NOT NULL, date TEXT NOT NULL, testId TEXT, entryId TEXT,
        PRIMARY KEY(productId, id)
      );
      INSERT OR IGNORE INTO product_photos (productId, id, jpeg, date, testId, entryId)
        SELECT json_extract(e.value,'$.productId'), p.id, p.jpeg, json_extract(e.value,'$.date'),
          t.id, json_extract(e.value,'$.id')
        FROM tests t, json_each(t.document,'$.entries') AS e
        JOIN photos p ON p.testId = t.id AND p.id = json_extract(e.value,'$.photoId')
        WHERE json_extract(e.value,'$.productId') IN (SELECT id FROM products);
      ${
        legacy
          ? `INSERT OR IGNORE INTO product_photos (productId, id, jpeg, date)
        SELECT l.productId, l.id, l.jpeg, coalesce((SELECT max(json_extract(e.value,'$.date'))
          FROM tests, json_each(tests.document,'$.entries') AS e
          WHERE json_extract(e.value,'$.photoId') = l.id), date('now'))
        FROM legacy_product_photos l;
      DROP TABLE legacy_product_photos;`
          : ''
      }
      DELETE FROM photos WHERE NOT EXISTS (
        SELECT 1 FROM tests t WHERE t.id = photos.testId AND (
          json_extract(t.document,'$.photoId') = photos.id OR EXISTS (
            SELECT 1 FROM json_each(t.document,'$.entries') AS e
            WHERE json_extract(e.value,'$.photoId') = photos.id
              AND coalesce(json_extract(e.value,'$.productId'),'') NOT IN (SELECT id FROM products))));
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

// Replaces the lists. Sodas keep values that are no longer listed; saveOptions renames them.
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
  const rows = db.prepare('SELECT id, brand, name, color, sugar, container FROM products').all()
  return new Map(rows.map((row) => [String(row.id), { ...row } as unknown as Product]))
}

// Each product's photos that a viewer of `tests` (as forViewer gives them) may see, newest first. A
// photo from a soda is left out while that soda is hidden from the viewer, or sits in a test the
// viewer cannot read, unless one of the viewer's own sodas shows it. One from a deleted test waits for
// its date, except for administrators (`admin`), who see every photo.
export function productPhotos(db: DatabaseSync, tests: TasteTest[], admin = false) {
  const today = osloToday()
  const readable = new Set(tests.map((test) => test.id))
  const hidden = new Set<string>()
  const shown = new Set<string>()
  for (const test of tests) {
    for (const entry of test.entries) {
      if (entry.hidden) hidden.add(test.id + '/' + entry.id)
      else if (entry.productId && entry.photoId) shown.add(entry.productId + '/' + entry.photoId)
    }
  }
  const rows = db
    .prepare(
      `SELECT productId, id, date, testId, entryId,
        EXISTS (SELECT 1 FROM tests WHERE tests.id = f.testId) AS live
      FROM product_photos f ORDER BY date DESC, rowid DESC`,
    )
    .all()
  const index = new Map<string, ProductPhoto[]>()
  for (const row of rows) {
    const productId = String(row.productId)
    const id = String(row.id)
    const testId = row.live ? String(row.testId) : undefined
    const secret =
      (testId
        ? !readable.has(testId) || hidden.has(testId + '/' + row.entryId)
        : !admin && String(row.date) > today) && !shown.has(productId + '/' + id)
    if (secret) continue
    const photo: ProductPhoto = { id, date: String(row.date) }
    if (testId) Object.assign(photo, { testId, entryId: String(row.entryId) })
    index.set(productId, [...(index.get(productId) ?? []), photo])
  }
  return index
}

export function productPhoto(db: DatabaseSync, productId: string, id: string) {
  const row = db
    .prepare('SELECT jpeg FROM product_photos WHERE productId=? AND id=?')
    .get(productId, id)
  return row?.jpeg as Uint8Array | undefined
}

// The photo a soda shows: its own, or else its product's newest that the viewer may see. `tests` are
// the viewer's tests as forViewer gives them.
export function sodaPhoto(db: DatabaseSync, test: TasteTest, entry: Entry, tests: TasteTest[]) {
  if (!entry.productId) {
    const row =
      entry.photoId &&
      db.prepare('SELECT jpeg FROM photos WHERE testId=? AND id=?').get(test.id, entry.photoId)
    return row ? (row.jpeg as Uint8Array) : undefined
  }
  const id = sodaPhotoId(db, entry, tests)
  return id ? productPhoto(db, entry.productId, id) : undefined
}

export const sodaPhotoId = (db: DatabaseSync, entry: Entry, tests: TasteTest[]) =>
  entry.photoId ?? (entry.productId && productPhotos(db, tests).get(entry.productId)?.[0]?.id)

// Adds a photo to the product's photos. From a soda it is dated by the soda and remembers it.
export function addProductPhoto(
  db: DatabaseSync,
  productId: string,
  photo: { id: string; bytes: Uint8Array },
  date: string,
  from?: { testId: string; entryId: string },
) {
  db.prepare(
    'INSERT OR IGNORE INTO product_photos (productId, id, jpeg, date, testId, entryId) VALUES (?,?,?,?,?,?)',
  ).run(productId, photo.id, photo.bytes, date, from?.testId ?? null, from?.entryId ?? null)
}

// A linked soda points at one of its product's photos. When the soda is linked to a product without that
// photo, the photo is copied along, so the pointer still holds.
export function placePhoto(db: DatabaseSync, testId: string, entry: Entry) {
  if (!entry.photoId || !entry.productId) return
  if (productPhoto(db, entry.productId, entry.photoId)) return
  const row = db
    .prepare(
      'SELECT jpeg FROM product_photos WHERE id=? UNION ALL SELECT jpeg FROM photos WHERE id=? LIMIT 1',
    )
    .get(entry.photoId, entry.photoId)
  if (!row) return void delete entry.photoId
  addProductPhoto(
    db,
    entry.productId,
    { id: entry.photoId, bytes: row.jpeg as Uint8Array },
    entry.date,
    { testId, entryId: entry.id },
  )
}

// Gives a door the values in `entry`. Another product is another soda, so the old one's photo stays behind.
function replaceSoda(db: DatabaseSync, testId: string, saved: Entry, entry: Entry) {
  if (saved.productId && saved.productId !== entry.productId) delete saved.photoId
  unlinkEntry(saved)
  Object.assign(saved, entry)
  placePhoto(db, testId, saved)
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

// What the user may see: future sodas stay secret to participants while the test is hidden, others' points
// and notes until the whole table is done with the soda, and the log always.
// `manager` false gives a test leader or administrator the participants' view.
export function forViewer(
  test: TasteTest,
  user: User,
  today = osloToday(),
  manager = canManage(user, test),
): TasteTest {
  if (manager) return test
  const me = test.participants.find((p) => p.userId === user.id)?.id
  const open = new Set(test.entries.filter((e) => unsealed(test, e.id)).map((e) => e.id))
  // Who has scored stays, since the app shows who the table is waiting for.
  const scores = test.scores.map((score) => {
    const { entryId, participantId } = score
    if (participantId === me || open.has(entryId)) return score
    const blank = { entryId, participantId, taste: 0, texture: 0, positive: '', negative: '' }
    return test.christmasScore === false ? blank : { ...blank, christmas: 0 }
  })
  if (test.reveal !== 'hidden') return { ...test, scores, activity: [] }
  const ids = new Set(test.entries.filter((e) => e.date > today).map((e) => e.id))
  return {
    ...test,
    entries: test.entries.map((entry) => {
      if (!ids.has(entry.id)) return entry
      const { id, date, bonus } = entry
      return { id, date, bonus, name: '', color: '', sugar: '', container: '', hidden: true }
    }),
    scores: scores.filter((s) => !ids.has(s.entryId)),
    skips: test.skips?.filter((s) => !ids.has(s.entryId)),
    activity: [],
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

// Changes every calendar the account leads or takes part in.
export function changeTestsOf(db: DatabaseSync, userId: string, change: (test: TasteTest) => void) {
  const update = db.prepare('UPDATE tests SET document = ? WHERE id = ?')
  const rows = db
    .prepare(
      `SELECT id, document FROM tests WHERE json_extract(document,'$.ownerId') = ? OR EXISTS (
        SELECT 1 FROM json_each(tests.document,'$.participants') AS p WHERE json_extract(p.value,'$.userId') = ?)`,
    )
    .all(userId, userId)
  const products = catalog(db)
  for (const row of rows) {
    const test = storedTest(row.document, products)
    change(test)
    update.run(JSON.stringify(test), row.id)
  }
}

export function record(test: TasteTest, text: string) {
  test.activity.unshift({ id: randomUUID(), at: new Date().toISOString(), text })
}

export function createTest(user: User, data: Body): TasteTest {
  const name = field(data.name, 'navnet på kalenderen', 160)
  const startDate = dateField(data.startDate)
  const endDate = dateField(data.endDate)
  requireValue(startDate <= endDate, 400, 'Siste dag kan ikke være før første dag.')
  return {
    id: randomUUID(),
    name,
    startDate,
    endDate,
    reveal: revealField(data.reveal),
    singleTen: singleTenField(data.singleTen, true),
    // Stored only when off, so other calendars stay as they were.
    ...(data.christmasScore === undefined || christmasScoreField(data.christmasScore)
      ? {}
      : { christmasScore: false }),
    ownerId: user.id,
    participants: [{ id: randomUUID(), name: user.name, userId: user.id }],
    entries: [],
    scores: [],
    activity: [],
  }
}

// Points go for good along with what is deleted, so the request names how many the sender was warned about.
// `unnamed` answers a client that does not know of any.
function requireSeen(scores: unknown, count: number, unnamed: string) {
  requireValue(
    count === (scores ?? 0),
    409,
    scores == null ? unnamed : 'Poengene er endret i mellomtiden. Se over før du sletter.',
  )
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
    let skipped: number | undefined
    switch (action) {
      case '': {
        if (data.remove === true) {
          requireSeen(data.scores, test.scores.length, 'Kalenderen har poeng. Last siden på nytt før du sletter den.')
          // The sodas' photos stay with their products, dated by the door, so none shows before it would have opened.
          const redate = db.prepare('UPDATE product_photos SET date=? WHERE testId=? AND entryId=?')
          for (const e of test.entries) if (e.date > osloToday()) redate.run(e.date, id, e.id)
          db.prepare('DELETE FROM tests WHERE id=?').run(id)
          return { id, removed: true }
        }
        const name = field(data.name, 'navnet på kalenderen', 160)
        const startDate = dateField(data.startDate)
        const endDate = dateField(data.endDate)
        const reveal = revealField(data.reveal, test.reveal)
        requireValue(
          startDate <= endDate &&
            test.entries.every((e) => startDate <= e.date && e.date <= endDate),
          400,
          'Noen bruser ligger utenfor datoene. Flytt dem først, eller velg andre datoer.',
        )
        const before = { ...test }
        Object.assign(test, { name, startDate, endDate, reveal })
        if (data.singleTen !== undefined) test.singleTen = singleTenField(data.singleTen, false)
        if (data.christmasScore !== undefined) {
          const on = christmasScoreField(data.christmasScore)
          requireValue(
            on === (test.christmasScore !== false) || !test.scores.length,
            409,
            'Kalenderen har poeng, så julescore kan ikke slås av eller på.',
          )
          if (on) delete test.christmasScore
          else test.christmasScore = false
        }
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
        const rules = [
          { rule: 'Bare én tier per kategori', was: !!before.singleTen, on: !!test.singleTen },
          { rule: 'La deltakerne tjuvtitte', was: before.reveal !== 'hidden', on: reveal !== 'hidden' },
          { rule: 'Gi julescore', was: before.christmasScore !== false, on: test.christmasScore !== false },
        ].filter(({ was, on }) => was !== on)
        for (const { rule, on } of rules) record(test, `${user.name} slo ${on ? 'på' : 'av'} «${rule}».`)
        const fields = ['name', 'startDate', 'endDate', 'photoId'] as const
        if (!rules.length || fields.some((key) => before[key] !== test[key]))
          record(test, `${user.name} endret oppsettet.`)
        break
      }
      case 'entries': {
        const entry = entryFields(db, test, data)
        const previous = test.entries.find((e) => e.id === entry.id)
        requireValue(data.id == null || previous, 404, 'Fant ikke brusen. Last siden på nytt.')
        requireValue(
          !previous ||
            previous.date === entry.date ||
            !test.scores.some((s) => s.entryId === entry.id),
          409,
          `«${entry.name}» har poeng og kan ikke flyttes.`,
        )
        requireValue(
          entry.bonus ||
            !test.entries.some((e) => e.date === entry.date && e.id !== entry.id && !e.bonus),
          409,
          'Luken har allerede en brus. Velg en annen luke, eller gjør denne til bonusbrus.',
        )
        const saved: Entry = previous ?? entry
        if (previous) replaceSoda(db, id, previous, entry)
        else test.entries.push(saved)
        // A new photo joins the product's photos; removing it only stops the soda pointing at it.
        if (data.photo === null) delete saved.photoId
        else if (data.photo !== undefined) {
          const photo = decodePhoto(data.photo)
          addProductPhoto(db, saved.productId!, photo, saved.date, {
            testId: id,
            entryId: saved.id,
          })
          saved.photoId = photo.id
        }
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
          requireValue(row.id == null || previous, 404, 'Fant ikke brusen. Last siden på nytt.')
          if (!previous) {
            added++
            return entry
          }
          requireValue(
            previous.date === entry.date || !scored.has(entry.id),
            409,
            `«${entry.name}» har poeng og kan ikke flyttes.`,
          )
          const updated: Entry = { ...previous }
          replaceSoda(db, id, updated, entry)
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
            `Det er flere vanlige bruser på ${dayLabel(crowded)}. Gjør en av dem til bonusbrus.`,
          )
        }
        const removed = test.entries.filter((e) => !kept.has(e.id))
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
        if (test.winnerId && !kept.has(test.winnerId)) delete test.winnerId
        record(test, `${user.name} oppdaterte kalenderen: ${parts.join(', ')}.`)
        break
      }
      case 'participants': {
        const previous =
          data.id == null ? undefined : test.participants.find((p) => p.id === data.id)
        requireValue(data.id == null || previous, 404, 'Fant ikke deltakeren. Last siden på nytt.')
        if (data.remove === true) {
          requireValue(previous, 404, 'Fant ikke deltakeren. Last siden på nytt.')
          const others = test.scores.filter((s) => s.participantId !== previous.id)
          const count = test.scores.length - others.length
          requireSeen(data.scores, count, `${previous.name} har gitt poeng og kan ikke fjernes.`)
          test.scores = others
          test.participants.splice(test.participants.indexOf(previous), 1)
          test.skips = test.skips?.filter((s) => s.participantId !== previous.id)
          const points = count ? ` og poengene for ${count} ${count === 1 ? 'brus' : 'bruser'}` : ''
          record(test, `${user.name} fjernet deltakeren ${previous.name}${points}.`)
          resultId = previous.id
          break
        }
        const userId = data.userId == null ? null : field(data.userId, 'bruker-ID', 80)
        requireValue(
          !previous?.userId || previous.userId === userId,
          409,
          'Deltakeren har allerede en konto.',
        )
        const account = userId && db.prepare('SELECT name FROM users WHERE id=?').get(userId)
        requireValue(!userId || account, 400, 'Fant ikke kontoen. Last siden på nytt.')
        const name = account ? String(account.name) : field(data.name, 'navnet på deltakeren', 80)
        requireValue(
          !userId || !test.participants.some((p) => p.userId === userId && p.id !== previous?.id),
          409,
          'Denne kontoen er allerede med.',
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
          'En deltaker heter allerede det. Velg et annet navn.',
        )
        const participant = { id: previous?.id ?? randomUUID(), name, userId }
        if (previous) Object.assign(previous, participant)
        else {
          // Sodas the table is done with stay done: the newcomer sits them out, and only a manager can bring them in.
          const done = test.participants.length
            ? test.entries.filter((e) => !missing(test, e.id).length)
            : []
          if (done.length)
            (test.skips ??= []).push(
              ...done.map((e) => ({ entryId: e.id, participantId: participant.id })),
            )
          test.participants.push(participant)
        }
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
        requireValue(participant && entry, 404, 'Fant ikke brusen eller deltakeren. Last siden på nytt.')
        requireValue(
          manager || participant.userId === user.id,
          403,
          'Du kan bare gi poeng for deg selv.',
        )
        requireValue(
          manager || test.reveal !== 'hidden' || entry.date <= osloToday(),
          403,
          'Luken er ikke åpnet ennå.',
        )
        const previous = test.scores.find(
          (s) => s.participantId === participant.id && s.entryId === entry.id,
        )
        // Participants may change or clear their own points until the whole table is done and the others'
        // points show. After that only the notes; the points are the test leader's or an administrator's, and
        // so is bringing back someone who sat the soda out and has now seen the others' points.
        const requireOpen = () => {
          if (manager || !unsealed(test, entry.id)) return
          const leader = db.prepare('SELECT firstName FROM users WHERE id=?').get(test.ownerId)
          const name = leader?.firstName ? leader.firstName + ' ' : ''
          throw new HttpError(
            403,
            previous
              ? `Alle er ferdige med ${entry.name}, så poengene er låst. Du kan fortsatt endre notatet. Feil poeng? Be testlederen ${name}rette dem.`
              : `Alle er ferdige med ${entry.name}. Be testlederen ${name}ta deg med igjen.`,
          )
        }
        // Optional: the score as the sender last saw it, null for none. Stops a sheet opened before
        // someone else saved from replacing what they saved.
        if (data.previous !== undefined) {
          requireValue(typeof data.previous === 'object', 400, 'Ugyldige tidligere poeng.')
          const seen = data.previous as Partial<Score> | null
          requireValue(
            !previous === !seen && scoreFields.every((key) => previous?.[key] == seen?.[key]),
            409,
            seen
              ? `Poengene til ${participant.name} for ${entry.name} er endret i mellomtiden. Se over dem før du lagrer.`
              : `${participant.name} har fått poeng for ${entry.name} i mellomtiden. Se over dem før du lagrer.`,
          )
        }
        const skips = (test.skips ??= [])
        const seat = skips.findIndex(
          (s) => s.participantId === participant.id && s.entryId === entry.id,
        )
        resultId = entry.id
        // `skip` true or false marks the participant as sitting the soda out, or undoes it.
        if (data.skip !== undefined) {
          requireValue(typeof data.skip === 'boolean', 400, 'Ugyldig «står over».')
          // Sitting out clears saved points.
          requireValue(
            !previous || data.skip,
            409,
            `${participant.name} har allerede gitt poeng til ${entry.name}.`,
          )
          if (previous) requireOpen()
          if (previous) test.scores.splice(test.scores.indexOf(previous), 1)
          else if (data.skip === (seat >= 0)) break
          if (!data.skip) {
            requireOpen()
            skips.splice(seat, 1)
          } else if (seat < 0) skips.push({ entryId: entry.id, participantId: participant.id })
          record(
            test,
            previous
              ? `${user.name} slettet poengene til ${participant.name} for ${entry.name}, som står over.`
              : data.skip
              ? `${user.name} lot ${participant.name} stå over ${entry.name}.`
              : `${user.name} tok ${participant.name} med igjen for ${entry.name}.`,
          )
          break
        }
        const noChristmas = test.christmasScore === false
        // Refused rather than dropped, so nobody saves a number that then disappears.
        requireValue(
          !noChristmas || data.christmas == null,
          409,
          'Denne kalenderen har ikke julescore. Last siden på nytt, og lagre igjen.',
        )
        const score = {
          entryId: entry.id,
          participantId: participant.id,
          taste: points(data.taste),
          texture: points(data.texture),
          ...(noChristmas ? {} : { christmas: points(data.christmas) }),
          // Optional, so clients from before smell can still save. Left as it was when absent.
          ...(data.smell == null ? {} : { smell: points(data.smell) }),
          positive: field(data.positive, 'notatet om hva du likte', 1500, true),
          negative: field(data.negative, 'notatet om hva som trakk ned', 1500, true),
        }
        const pointsChanged =
          !!previous &&
          (['taste', 'texture', 'christmas', 'smell'] as const).some(
            (key) => score[key] !== undefined && score[key] !== previous[key],
          )
        if (previous ? pointsChanged : seat >= 0) requireOpen()
        const whose = participant.userId === user.id ? 'din' : 'til ' + participant.name
        const lowered = tensGivenUp(test, score, previous, data.lower, manager, whose)
        if (seat >= 0) skips.splice(seat, 1)
        if (previous) Object.assign(previous, score)
        else test.scores.push(score)
        const did = !previous ? 'ga poeng til' : `endret ${pointsChanged ? 'poengene' : 'notatet'} for`
        const behalf = user.id === participant.userId ? '' : ' på vegne av ' + participant.name
        record(test, `${user.name} ${did} ${entry.name}${behalf}.`)
        // A lowered ten is always in the log, since it passes the lock on a finished soda. A sealed soda's
        // points stay out of it: neither what it had nor that it is the one that takes the ten.
        const taker = unsealed(test, entry.id) ? `, for å gi tieren til ${entry.name}` : ''
        const sealed = new Set<string>()
        for (const { other, key, label, saved, to } of lowered) {
          saved[key] = to
          if (!unsealed(test, other.id)) sealed.add(other.name)
          else
            record(
              test,
              `${user.name} satte ned ${label.toLowerCase()} for ${other.name} fra 10 til ${decimal(to)}${behalf}${taker}.`,
            )
        }
        for (const name of sealed) record(test, `${user.name} endret poengene for ${name}${behalf}.`)
        break
      }
      // Whoever lacks points on a soda up to today sits it out. A soda nobody tasted gets no score, so it
      // stays out of the standings, and nobody is missing on it any more.
      case 'finish': {
        const today = osloToday()
        const added = test.entries
          .filter((e) => e.date <= today)
          .flatMap((e) =>
            missing(test, e.id).map((p) => ({ entryId: e.id, participantId: p.id })),
          )
        if (!added.length) return { id, skipped: 0 }
        ;(test.skips ??= []).push(...added)
        skipped = added.length
        record(
          test,
          `${user.name} avsluttet kalenderen. De som manglet poeng, står over (${added.length} ${added.length === 1 ? 'gang' : 'ganger'}).`,
        )
        break
      }
      // Picks the winner among the sodas sharing first place, or with null undoes it.
      case 'winner': {
        if (data.entryId === null) {
          if (!test.winnerId) return { id }
          delete test.winnerId
          record(test, `${user.name} angret valget av vinner.`)
          break
        }
        const tied = standings({ ...test, winnerId: undefined }).filter((row) => row.rank === 1)
        const winner = tied.find((row) => row.entryId === data.entryId)
        requireValue(
          winner && tied.length > 1 && finished(test),
          409,
          'Stillingen er endret. Se over den før du velger vinner.',
        )
        if (test.winnerId === winner.entryId) return { id }
        test.winnerId = winner.entryId
        record(test, `${user.name} valgte ${winner.name} som vinner.`)
        break
      }
      default:
        throw new HttpError(404, 'Appen er oppdatert. Last siden på nytt.')
    }
    db.prepare('UPDATE tests SET document = ? WHERE id = ?').run(JSON.stringify(test), id)
    return { id: resultId, ids, skipped }
  })
}

// Deletes the header picture once the test no longer uses it.
function dropPhoto(db: DatabaseSync, test: TasteTest, photoId: string) {
  if (test.photoId === photoId) return
  db.prepare('DELETE FROM photos WHERE testId=? AND id=?').run(test.id, photoId)
}

const scoreFields = ['taste', 'texture', 'christmas', 'smell', 'positive', 'negative'] as const

const decimal = (n: number) => String(n).replace('.', ',')

// With one ten per criterion, a new ten takes over from every soda the person already gave one. The sender
// says what those get instead; anything else in `lower` is refused, since this passes the lock on finished sodas.
// A number that already was ten is not checked, so older tens never stop a note from being saved.
function tensGivenUp(
  test: TasteTest,
  score: Score,
  previous: Score | undefined,
  lower: unknown,
  manager: boolean,
  whose: string,
) {
  const bad = 'Ugyldig flytting av tier.'
  const fresh = criteria.filter(([key]) => score[key] === 10 && previous?.[key] !== 10)
  const moves = fresh.flatMap(([key, label]) =>
    tenHolders(test, score.participantId, score.entryId, key, manager).map((other) => {
      const saved = test.scores.find(
        (s) => s.entryId === other.id && s.participantId === score.participantId,
      )!
      return { other, key, label, saved }
    }),
  )
  requireValue(lower === undefined || Array.isArray(lower), 400, bad)
  const targets = new Map<string, number>()
  for (const item of (lower ?? []) as Body[]) {
    requireValue(item && typeof item === 'object' && item.values && typeof item.values === 'object', 400, bad)
    for (const [key, to] of Object.entries(item.values)) {
      requireValue(
        fresh.some(([name]) => name === key) &&
          typeof to === 'number' &&
          to >= 0 &&
          to <= 9.5 &&
          Number.isInteger(to * 2),
        400,
        bad,
      )
      const move = moves.find((m) => m.other.id === item.entryId && m.key === key)
      // The same answer for a soda that is unknown, changed or behind a closed door.
      requireValue(
        move && samePoints(move.saved, item.previous as Partial<Score> | null),
        409,
        'Poengene er endret på brusen som hadde tieren. Se over og lagre på nytt.',
      )
      targets.set(move.other.id + '/' + key, to)
    }
  }
  return moves.map((move) => {
    const to = targets.get(move.other.id + '/' + move.key)
    const { name } = move.other
    requireValue(
      to !== undefined,
      409,
      `${name} har alt tieren ${whose} for ${move.label.toLowerCase()}. Velg hva ${name} skal få i stedet.`,
    )
    return { ...move, to }
  })
}

const byDate = (a: Entry, b: Entry) =>
  a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus)

const dayLabel = (date: string) =>
  new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  )

// The soda is linked to the product with these five values, created when it is new. Without a brand
// the free-text `name` is split into brand and name, as for imported sodas.
function entryFields(db: DatabaseSync, test: TasteTest, data: Body): Entry {
  const typed = data.brand == null ? typedName(field(data.name, 'navnet på brusen', 160), db) : undefined
  const entry = {
    id: data.id == null ? randomUUID() : field(data.id, 'brus-ID', 80),
    name: '',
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
    'Velg en dato i kalenderen.',
  )
  const result: Entry = { ...entry, bonus: entry.bonus }
  const { color, sugar, container } = entry
  const brand = typed ? typed.brand : productField(data.brand, 'merke')
  const name = typed ? typed.name : productField(data.productName, 'navnet på brusen')
  linkEntry(result, findOrCreateProduct(db, { brand, name, color, sugar, container }))
  return result
}

// Brand and name from free text, in the case they were typed when the split reads the same.
function typedName(text: string, db: DatabaseSync) {
  const split = splitSodaName(text, brandsOf([...catalog(db).values()]))
  const clean = tidy(text)
  return sameText(split.brand + ' ' + split.name, clean)
    ? { ...split, name: clean.slice(clean.length - split.name.length) }
    : split
}

export function productField(input: unknown, label: string) {
  return field(input, label, 80).replace(/\s+/g, ' ')
}

function points(value: unknown): number {
  requireValue(
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10,
    400,
    'Gi poeng fra 0 til 10 på alle.',
  )
  return value
}
