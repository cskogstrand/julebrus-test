import type { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { Product, ProductPhoto, TasteTest, User } from '../shared/types.ts'
import { jpegPrefix } from '../shared/photo.ts'
import { knownBrands, linkUnlinked } from './products.ts'
import {
  addProductPhoto,
  catalog,
  dateField,
  decodePhoto,
  field,
  findOrCreateProduct,
  HttpError,
  linkEntry,
  placePhoto,
  requireValue,
  revealField,
  storedTest,
  storePhoto,
  transaction,
  unlinkEntry,
} from './store.ts'

function checked(value: unknown, message: string): asserts value {
  requireValue(value, 400, message)
}

function object(
  value: unknown,
  keys: string[],
  label: string,
  optional: string[] = [],
): Record<string, unknown> {
  checked(value && typeof value === 'object' && !Array.isArray(value), `Ugyldig ${label}.`)
  checked(
    keys.every((key) => Object.hasOwn(value, key)) &&
      Object.keys(value).length ===
        keys.length + optional.filter((key) => Object.hasOwn(value, key)).length,
    `Uventede eller manglende felter i ${label}.`,
  )
  return value as Record<string, unknown>
}

function array(value: unknown, label: string): unknown[] {
  checked(Array.isArray(value), `Mangler liste over ${label}.`)
  return value
}

function string(value: unknown, label: string, limit: number, optional = false): string {
  checked(typeof value === 'string', `Ugyldig ${label}.`)
  checked(field(value, label, limit, optional) === value, `Ugyldig mellomrom i ${label}.`)
  return value
}

function id(value: unknown): string {
  checked(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value), 'Ugyldig ID i filen.')
  return value
}

function date(value: unknown): string {
  const parsed = dateField(value)
  checked(parsed === value, 'Ugyldig dato i filen.')
  return parsed
}

function timestamp(value: unknown): string {
  checked(
    typeof value === 'string' &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString() === value,
    'Ugyldig tidspunkt i filen.',
  )
  return value
}

function unique(values: string[], label: string): Set<string> {
  const ids = new Set(values)
  checked(ids.size === values.length, `Duplikat i ${label}.`)
  return ids
}

function points(value: unknown): number {
  checked(
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10,
    'Alle poeng må være tall mellom 0 og 10.',
  )
  return value
}

function parseTest(raw: unknown, users: Set<string>, source: string | null): TasteTest {
  const t = object(
    raw,
    [
      'id',
      'ownerId',
      'name',
      'startDate',
      'endDate',
      'participants',
      'entries',
      'scores',
      'activity',
    ],
    'test',
    ['reveal', 'photoId', 'skips', 'winnerId', 'singleTen', 'christmasScore'],
  )
  const ownerId = t.ownerId === null ? null : id(t.ownerId)
  checked(
    ownerId === null ? source === 'workbook-2025' : users.has(ownerId),
    'Testeieren mangler i filen.',
  )
  const startDate = date(t.startDate)
  const endDate = date(t.endDate)
  checked(startDate <= endDate, 'Ugyldig testperiode.')

  const participants = array(t.participants, 'deltakere').map((raw) => {
    const p = object(raw, ['id', 'name', 'userId'], 'deltaker')
    const userId = p.userId === null ? null : id(p.userId)
    checked(!userId || users.has(userId), 'En tilknyttet brukerkonto mangler i filen.')
    return { id: id(p.id), name: string(p.name, 'deltakernavn', 80), userId }
  })
  const participantIds = unique(
    participants.map((p) => p.id),
    'deltaker-ID-er',
  )
  unique(
    participants.flatMap((p) => (p.userId ? [p.userId] : [])),
    'tilknyttede brukere i testen',
  )

  const entries = array(t.entries, 'bruser').map((raw) => {
    const e = object(raw, ['id', 'name', 'date', 'bonus', 'color', 'sugar', 'container'], 'brus', [
      'photoId',
      'productId',
      'brand',
      'productName',
    ])
    const scheduled = date(e.date)
    checked(startDate <= scheduled && scheduled <= endDate, 'En brus ligger utenfor testperioden.')
    checked(typeof e.bonus === 'boolean', 'Ugyldig bonusmarkering.')
    return {
      id: id(e.id),
      name: string(e.name, 'brusnavn', 160),
      date: scheduled,
      bonus: e.bonus,
      color: string(e.color, 'farge', 80, true),
      sugar: string(e.sugar, 'sukker', 80, true),
      container: string(e.container, 'emballasje', 80, true),
      ...(e.photoId === undefined ? {} : { photoId: id(e.photoId) }),
      ...(e.productId === undefined ? {} : { productId: id(e.productId) }),
      ...(e.brand === undefined ? {} : { brand: string(e.brand, 'merke', 80) }),
      ...(e.productName === undefined
        ? {}
        : { productName: string(e.productName, 'navn på brusen', 80) }),
    }
  })
  const entryIds = unique(
    entries.map((e) => e.id),
    'brus-ID-er',
  )
  unique(
    entries.filter((e) => !e.bonus).map((e) => e.date),
    'ordinære smaksdatoer',
  )

  const { christmasScore } = t
  checked(christmasScore === undefined || typeof christmasScore === 'boolean', 'Ugyldig valg for julescore.')

  const scores = array(t.scores, 'vurderinger').map((raw) => {
    const s = object(
      raw,
      [
        'entryId',
        'participantId',
        'taste',
        'texture',
        'positive',
        'negative',
        ...(christmasScore === false ? [] : ['christmas']),
      ],
      'vurdering',
      ['smell'],
    )
    const entryId = id(s.entryId)
    const participantId = id(s.participantId)
    checked(
      entryIds.has(entryId) && participantIds.has(participantId),
      'En vurdering tilhører en ukjent brus eller deltaker.',
    )
    return {
      entryId,
      participantId,
      taste: points(s.taste),
      texture: points(s.texture),
      ...(christmasScore === false ? {} : { christmas: points(s.christmas) }),
      ...(s.smell === undefined ? {} : { smell: points(s.smell) }),
      positive: string(s.positive, 'positiv kommentar', 1500, true),
      negative: string(s.negative, 'negativ kommentar', 1500, true),
    }
  })
  unique(
    scores.map((s) => s.entryId + ':' + s.participantId),
    'vurderinger for samme deltaker og brus',
  )

  const skips =
    t.skips === undefined
      ? undefined
      : array(t.skips, 'står over').map((raw) => {
          const s = object(raw, ['entryId', 'participantId'], 'står over')
          const entryId = id(s.entryId)
          const participantId = id(s.participantId)
          checked(
            entryIds.has(entryId) && participantIds.has(participantId),
            'En «står over» tilhører en ukjent brus eller deltaker.',
          )
          return { entryId, participantId }
        })
  if (skips)
    unique(
      skips.map((s) => s.entryId + ':' + s.participantId),
      '«står over» for samme deltaker og brus',
    )

  // A pick whose soda is gone counts for nothing, so it must not stop the whole backup.
  const picked = t.winnerId === undefined ? undefined : id(t.winnerId)
  const winnerId = picked && entryIds.has(picked) ? picked : undefined

  const singleTen = t.singleTen
  checked(singleTen === undefined || typeof singleTen === 'boolean', 'Ugyldig valg for tiere.')

  const activity = array(t.activity, 'logghendelser').map((raw) => {
    const a = object(raw, ['id', 'at', 'text'], 'logghendelse')
    return { id: id(a.id), at: timestamp(a.at), text: string(a.text, 'loggtekst', 1500) }
  })
  unique(
    activity.map((a) => a.id),
    'hendelses-ID-er',
  )
  return {
    id: id(t.id),
    name: string(t.name, 'navnet på kalenderen', 160),
    ownerId,
    startDate,
    endDate,
    reveal: revealField(t.reveal),
    ...(t.photoId === undefined ? {} : { photoId: id(t.photoId) }),
    participants,
    entries,
    scores,
    ...(skips && { skips }),
    ...(winnerId && { winnerId }),
    ...(singleTen === undefined ? {} : { singleTen }),
    ...(christmasScore === false && { christmasScore }),
    activity,
  }
}

type StoredTest = { source: 'workbook-2025' | null; test: TasteTest }
type FilePhoto = ProductPhoto & { productId: string; jpeg: string }

// The products' photos, by file product ID. Absent in files from before version 3.
function parseProductPhotos(value: unknown, products: Map<string, Product>) {
  const photos = new Map<string, (ProductPhoto & { bytes: Buffer })[]>()
  for (const raw of array(value, 'produktbilder')) {
    const p = object(raw, ['productId', 'id', 'date', 'jpeg'], 'produktbilde', [
      'testId',
      'entryId',
    ])
    const productId = id(p.productId)
    checked(products.has(productId), 'Et produktbilde hører til et ukjent produkt.')
    const photo = decodePhoto(p.jpeg)
    checked(photo.id === p.id, 'Bildet stemmer ikke med bilde-ID-en.')
    checked((p.testId === undefined) === (p.entryId === undefined), 'Ugyldig kilde for produktbilde.')
    photos.set(productId, [
      ...(photos.get(productId) ?? []),
      {
        id: photo.id,
        bytes: photo.bytes,
        date: date(p.date),
        ...(p.testId === undefined ? {} : { testId: id(p.testId), entryId: id(p.entryId) }),
      },
    ])
  }
  return photos
}

function parseProducts(value: unknown): Map<string, Product> {
  const products = array(value, 'produkter').map((raw) => {
    const p = object(raw, ['id', 'brand', 'name', 'color', 'sugar', 'container'], 'produkt')
    return {
      id: id(p.id),
      brand: string(p.brand, 'merke', 80),
      name: string(p.name, 'navn på brusen', 80),
      color: string(p.color, 'farge', 80, true),
      sugar: string(p.sugar, 'sukker', 80, true),
      container: string(p.container, 'emballasje', 80, true),
    }
  })
  unique(
    products.map((p) => p.id),
    'produkt-ID-er',
  )
  return new Map(products.map((p) => [p.id, p]))
}

// The same test, whatever product its sodas were linked to on the way. A linked soda's name and
// details come from its product, which may have been renamed since the export.
function sameTest(saved: TasteTest, incoming: TasteTest) {
  const linked = new Set(
    [...saved.entries, ...incoming.entries].filter((e) => e.productId).map((e) => e.id),
  )
  const plain = (test: TasteTest) => ({
    ...test,
    entries: test.entries.map(({ productId, brand, productName, ...entry }) =>
      linked.has(entry.id) ? { ...entry, name: '', color: '', sugar: '', container: '' } : entry,
    ),
  })
  return isDeepStrictEqual(plain(saved), plain(incoming))
}

// A linked soda's photo is in the product photos, or in older files with the test's own photos.
function parseTests(
  value: unknown,
  userIds: Set<string>,
  productPhotos: Map<string, { id: string }[]>,
) {
  const tests = array(value, 'tester').map((raw) => {
    const item = object(raw, ['source', 'test'], 'testoppføring', ['photos'])
    const source = item.source
    checked(source === null || source === 'workbook-2025', 'Ukjent testkilde.')
    const test = parseTest(item.test, userIds, source)
    const covered = (entry: TasteTest['entries'][number]) =>
      productPhotos.get(entry.productId ?? '')?.some((photo) => photo.id === entry.photoId)
    const ids = new Set(
      [test, ...test.entries.filter((entry) => !covered(entry))].flatMap((item) =>
        item.photoId ? [item.photoId] : [],
      ),
    )
    const photos = object(item.photos === undefined ? {} : item.photos, [...ids], 'brusbilder')
    const decoded = [...ids].map((id) => {
      const photo = decodePhoto(photos[id])
      checked(photo.id === id, 'Bildet stemmer ikke med brusens bilde-ID.')
      return photo
    })
    return { source, test, photos: decoded }
  })
  unique(
    tests.map(({ test }) => test.id),
    'test-ID-er',
  )
  unique(
    tests.flatMap(({ source }) => (source === null ? [] : [source])),
    'testkilder',
  )
  return tests
}

// `products` are the file's products. Without any, every soda is linked like the stored ones were.
function storeTests(
  db: DatabaseSync,
  tests: ReturnType<typeof parseTests>,
  actorId: string,
  products: Map<string, Product>,
  productPhotos: ReturnType<typeof parseProductPhotos>,
) {
  const brands = knownBrands(db)
  const existingById = db.prepare('SELECT source, document FROM tests WHERE id = ?')
  const existingBySource = db.prepare('SELECT id FROM tests WHERE source = ?')
  const insert = db.prepare('INSERT INTO tests(id, source, document) VALUES (?, ?, ?)')
  let importedTests = 0
  for (const { source, test, photos } of tests) {
    const existing = existingById.get(test.id)
    if (existing) {
      const saved = storedTest(existing.document, catalog(db))
      // A retry by another administrator keeps the owner assigned during the first import.
      test.ownerId ??= saved.ownerId
      requireValue(
        existing.source === source && sameTest(saved, test),
        409,
        `«${test.name}» finnes her fra før, men er endret siden filen ble laget. Ingenting er hentet inn.`,
      )
      continue
    }
    requireValue(
      source === null || !existingBySource.get(source),
      409,
      'Kalenderen fra 2025 finnes her fra før. Ingenting er hentet inn.',
    )
    test.ownerId ??= actorId
    // The photos go in first, so linking can point at them, or move an older file's into the
    // products. Of the test's own photos only the header picture is kept.
    insert.run(test.id, source, '{}')
    for (const photo of photos) storePhoto(db, test.id, photo.id, photo.bytes)
    for (const entry of test.entries) {
      const product = entry.productId ? products.get(entry.productId) : undefined
      unlinkEntry(entry)
      if (product) {
        const { id: fileId, ...values } = product
        const local = findOrCreateProduct(db, values, fileId)
        for (const { testId, entryId, ...photo } of productPhotos.get(fileId) ?? []) {
          const from = testId ? { testId, entryId: entryId! } : undefined
          addProductPhoto(db, local.id, photo, photo.date, from)
        }
        linkEntry(entry, local)
        placePhoto(db, test.id, entry)
      } else linkUnlinked(db, test.id, entry, brands)
    }
    db.prepare('DELETE FROM photos WHERE testId = ? AND id IS NOT ?').run(
      test.id,
      test.photoId ?? null,
    )
    db.prepare('UPDATE tests SET document = ? WHERE id = ?').run(JSON.stringify(test), test.id)
    importedTests++
  }
  return { importedTests, skippedTests: tests.length - importedTests }
}

interface DatabaseExport {
  format: 'brusklubben'
  version: 1 | 2 | 3
  exportedAt: string
  users: Pick<User, 'id' | 'username'>[]
  // The products behind the exported sodas. Absent in files from before products existed.
  products?: Product[]
  // Every photo of those products. Absent before version 3.
  productPhotos?: FilePhoto[]
  tests: (StoredTest & { photos?: Record<string, string> })[]
}

export function exportDatabase(db: DatabaseSync): DatabaseExport {
  return transaction(db, () => {
    const products = catalog(db)
    const tests: DatabaseExport['tests'] = db
      .prepare('SELECT source, document FROM tests ORDER BY id')
      .all()
      .map((row) => ({
        source: row.source as StoredTest['source'],
        test: storedTest(row.document, products),
      }))
    const referenced = new Set<string>()
    const getPhotos = db.prepare('SELECT id, jpeg FROM photos WHERE testId=?')
    for (const item of tests) {
      const test = item.test
      const photos = getPhotos.all(test.id)
      if (photos.length) {
        item.photos = Object.fromEntries(
          photos.map(({ id, jpeg }) => [
            id,
            jpegPrefix + Buffer.from(jpeg as Uint8Array).toString('base64'),
          ]),
        )
      }
      if (test.ownerId) referenced.add(test.ownerId)
      for (const participant of test.participants) {
        if (participant.userId) referenced.add(participant.userId)
      }
    }
    const users = db
      .prepare('SELECT id, username FROM users ORDER BY id')
      .all()
      .map((row) => ({ id: String(row.id), username: String(row.username) }))
      .filter((user) => referenced.has(user.id))
    const used = new Set(tests.flatMap((item) => item.test.entries.map((e) => e.productId)))
    const productPhotos: FilePhoto[] = db
      .prepare(
        'SELECT productId, id, date, testId, entryId, jpeg FROM product_photos ORDER BY productId, date, id',
      )
      .all()
      .filter((row) => used.has(String(row.productId)))
      .map(({ productId, id, date, testId, entryId, jpeg }) => ({
        productId: String(productId),
        id: String(id),
        date: String(date),
        ...(testId == null ? {} : { testId: String(testId), entryId: String(entryId) }),
        jpeg: jpegPrefix + Buffer.from(jpeg as Uint8Array).toString('base64'),
      }))
    const version = productPhotos.length ? 3 : tests.some((item) => item.photos) ? 2 : 1
    return {
      format: 'brusklubben',
      version,
      exportedAt: new Date().toISOString(),
      users,
      products: [...products.values()]
        .filter((product) => used.has(product.id))
        .sort((a, b) => a.id.localeCompare(b.id)),
      ...(productPhotos.length ? { productPhotos } : {}),
      tests,
    }
  })
}

function parseFile(backup: unknown) {
  const data = object(backup, ['format', 'version', 'exportedAt', 'users', 'tests'], 'eksportfil', [
    'products',
    'productPhotos',
  ])
  timestamp(data.exportedAt)
  const users = array(data.users, 'brukerreferanser').map((raw) => {
    const account = object(raw, ['id', 'username'], 'brukerreferanse')
    const username = string(account.username, 'brukernavn', 64)
    checked(/^[a-z0-9æøå_.@-]{2,64}$/u.test(username), 'Ugyldig brukernavn i filen.')
    return { id: id(account.id), username }
  })
  const userIds = unique(
    users.map((u) => u.id),
    'bruker-ID-er',
  )
  unique(
    users.map((u) => u.username),
    'brukernavn',
  )
  const products = parseProducts(data.products ?? [])
  const productPhotos = parseProductPhotos(data.productPhotos ?? [], products)
  const tests = parseTests(data.tests, userIds, productPhotos)
  return { users, products, productPhotos, tests }
}

// What is wrong inside the file only helps in the server's log; the administrator does the same whatever it is.
function readFile(backup: unknown) {
  const { format, version } = (backup ?? {}) as Partial<DatabaseExport>
  checked(
    format === 'brusklubben' && [1, 2, 3].includes(version!),
    'Dette er ikke en fil fra Brusklubben, eller den er fra en nyere versjon.',
  )
  try {
    return parseFile(backup)
  } catch (error) {
    if (!(error instanceof HttpError)) throw error
    console.error('Filen kunne ikke hentes inn:', error.message)
    throw new HttpError(400, 'Filen er skadet eller endret. Last den ned på nytt fra Brusklubben.')
  }
}

export function importDatabase(db: DatabaseSync, backup: unknown, actor: User) {
  requireValue(actor.role === 'admin', 403, 'Bare en administrator kan hente inn kalendere.')
  const { users, products, productPhotos, tests } = readFile(backup)

  return transaction(db, () => {
    requireValue(
      db.prepare("SELECT id FROM users WHERE id=? AND role='admin'").get(actor.id),
      403,
      'Kontoen din finnes ikke lenger.',
    )
    const byId = db.prepare('SELECT username FROM users WHERE id=?')
    const byName = db.prepare('SELECT id FROM users WHERE username=?')
    const localIds = new Map<string, string>()
    for (const user of users) {
      const bySameId = byId.get(user.id)
      requireValue(
        !bySameId || bySameId.username === user.username,
        409,
        `«${user.username}» i filen er en annen konto her. Ingenting er hentet inn.`,
      )
      const local = byName.get(user.username)
      if (local) localIds.set(user.id, String(local.id))
    }
    // Independent installations can have different IDs for the same username.
    for (const { test } of tests) {
      test.ownerId = test.ownerId ? (localIds.get(test.ownerId) ?? null) : null
      for (const person of test.participants) {
        if (person.userId) person.userId = localIds.get(person.userId) ?? null
      }
    }
    return storeTests(db, tests, actor.id, products, productPhotos)
  })
}
