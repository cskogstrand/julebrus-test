import type { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { TasteTest, User } from '../shared/types.ts'
import { jpegPrefix } from '../shared/photo.ts'
import { dateField, decodePhoto, field, requireValue, storePhoto, transaction } from './store.ts'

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

  const scores = array(t.scores, 'vurderinger').map((raw) => {
    const s = object(
      raw,
      ['entryId', 'participantId', 'taste', 'texture', 'christmas', 'positive', 'negative'],
      'vurdering',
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
      christmas: points(s.christmas),
      positive: string(s.positive, 'positiv kommentar', 1500, true),
      negative: string(s.negative, 'negativ kommentar', 1500, true),
    }
  })
  unique(
    scores.map((s) => s.entryId + ':' + s.participantId),
    'vurderinger for samme deltaker og brus',
  )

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
    name: string(t.name, 'testnavn', 160),
    ownerId,
    startDate,
    endDate,
    participants,
    entries,
    scores,
    activity,
  }
}

type StoredTest = { source: 'workbook-2025' | null; test: TasteTest }

function parseTests(value: unknown, userIds: Set<string>) {
  const tests = array(value, 'tester').map((raw) => {
    const item = object(raw, ['source', 'test'], 'testoppføring', ['photos'])
    const source = item.source
    checked(source === null || source === 'workbook-2025', 'Ukjent testkilde.')
    const test = parseTest(item.test, userIds, source)
    const ids = new Set(test.entries.flatMap((e) => (e.photoId ? [e.photoId] : [])))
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

function storeTests(db: DatabaseSync, tests: ReturnType<typeof parseTests>, actorId: string) {
  const existingById = db.prepare('SELECT source, document FROM tests WHERE id = ?')
  const existingBySource = db.prepare('SELECT id FROM tests WHERE source = ?')
  const insert = db.prepare('INSERT INTO tests(id, source, document) VALUES (?, ?, ?)')
  let importedTests = 0
  for (const { source, test, photos } of tests) {
    const existing = existingById.get(test.id)
    if (existing) {
      const saved: TasteTest = JSON.parse(String(existing.document))
      // A retry by another administrator keeps the owner assigned during the first import.
      test.ownerId ??= saved.ownerId
      requireValue(
        existing.source === source && isDeepStrictEqual(saved, test),
        409,
        `Testen «${test.name}» har samme ID og annet innhold i databasen.`,
      )
      continue
    }
    requireValue(
      source === null || !existingBySource.get(source),
      409,
      '2025-arkivet finnes allerede med en annen ID. Importen ble avbrutt.',
    )
    test.ownerId ??= actorId
    insert.run(test.id, source, JSON.stringify(test))
    for (const photo of photos) storePhoto(db, test.id, photo.id, photo.bytes)
    importedTests++
  }
  return { importedTests, skippedTests: tests.length - importedTests }
}

interface DatabaseExport {
  format: 'brusklubben'
  version: 1 | 2
  exportedAt: string
  users: Pick<User, 'id' | 'username'>[]
  tests: (StoredTest & { photos?: Record<string, string> })[]
}

export function exportDatabase(db: DatabaseSync): DatabaseExport {
  return transaction(db, () => {
    const tests: DatabaseExport['tests'] = db
      .prepare('SELECT source, document FROM tests ORDER BY id')
      .all()
      .map((row) => ({
        source: row.source as StoredTest['source'],
        test: JSON.parse(String(row.document)) as TasteTest,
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
    const version = tests.some((item) => item.photos) ? 2 : 1
    return { format: 'brusklubben', version, exportedAt: new Date().toISOString(), users, tests }
  })
}

export function importDatabase(db: DatabaseSync, backup: unknown, actor: User) {
  requireValue(actor.role === 'admin', 403, 'Bare administratorer kan importere testdata.')
  const data = object(backup, ['format', 'version', 'exportedAt', 'users', 'tests'], 'eksportfil')
  checked(
    data.format === 'brusklubben' && (data.version === 1 || data.version === 2),
    'Ukjent eksportformat eller versjon.',
  )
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
  const tests = parseTests(data.tests, userIds)

  return transaction(db, () => {
    requireValue(
      db.prepare("SELECT id FROM users WHERE id=? AND role='admin'").get(actor.id),
      403,
      'Administratorkontoen finnes ikke lenger.',
    )
    const byId = db.prepare('SELECT username FROM users WHERE id=?')
    const byName = db.prepare('SELECT id FROM users WHERE username=?')
    const localIds = new Map<string, string>()
    for (const user of users) {
      const bySameId = byId.get(user.id)
      requireValue(
        !bySameId || bySameId.username === user.username,
        409,
        `Bruker-ID-en til «${user.username}» tilhører en annen konto i databasen.`,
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
    return storeTests(db, tests, actor.id)
  })
}
