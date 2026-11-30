import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Entry, TasteTest, User } from '../shared/types.ts'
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
  `)
  return db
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

export function canManage(user: User, test: TasteTest) {
  return user.role === 'admin' || test.ownerId === user.id
}

export function canRead(user: User, test: TasteTest) {
  return canManage(user, test) || test.participants.some((person) => person.userId === user.id)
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
  return rows.map((row) => JSON.parse(String(row.document)))
}

export function readTest(db: DatabaseSync, user: User, id: string): TasteTest {
  const row = db.prepare('SELECT document FROM tests WHERE id=?').get(id)
  const test = row && (JSON.parse(String(row.document)) as TasteTest)
  requireValue(test && canRead(user, test), 404, 'Fant ikke testen.')
  return test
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
      'Bare testlederen eller en administrator kan endre testen.',
    )
    let resultId = id
    switch (action) {
      case '': {
        const name = field(data.name, 'testnavn', 160)
        const startDate = dateField(data.startDate)
        const endDate = dateField(data.endDate)
        requireValue(
          startDate <= endDate &&
            test.entries.every((e) => startDate <= e.date && e.date <= endDate),
          400,
          'Perioden må dekke alle planlagte bruser.',
        )
        Object.assign(test, { name, startDate, endDate })
        record(test, `${user.name} endret testoppsettet.`)
        break
      }
      case 'entries': {
        const entry = {
          id: data.id == null ? randomUUID() : field(data.id, 'brus-ID', 80),
          name: field(data.name, 'brusnavn', 160),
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
        const previous = test.entries.find((e) => e.id === entry.id)
        requireValue(data.id == null || previous, 404, 'Fant ikke brusen.')
        requireValue(
          entry.bonus ||
            !test.entries.some((e) => e.date === entry.date && e.id !== entry.id && !e.bonus),
          409,
          'Dagen har allerede en brus. Velg bonusbrus eller en annen dato.',
        )
        const saved: Entry = previous ?? { ...entry, bonus: entry.bonus }
        if (previous) Object.assign(previous, entry)
        else test.entries.push(saved)
        if (data.photo !== undefined) {
          const oldPhoto = saved.photoId
          if (data.photo === null) delete saved.photoId
          else {
            const photo = decodePhoto(data.photo)
            storePhoto(db, id, photo.id, photo.bytes)
            saved.photoId = photo.id
          }
          if (oldPhoto && !test.entries.some((e) => e.photoId === oldPhoto)) {
            db.prepare('DELETE FROM photos WHERE testId=? AND id=?').run(id, oldPhoto)
          }
        }
        test.entries.sort(
          (a, b) => a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus),
        )
        record(
          test,
          `${user.name} ${previous ? 'endret' : 'la til'} ${entry.name}${entry.bonus ? ' (bonusbrus)' : ''}.`,
        )
        resultId = entry.id
        break
      }
      case 'participants': {
        const previous =
          data.id == null ? undefined : test.participants.find((p) => p.id === data.id)
        requireValue(data.id == null || previous, 404, 'Fant ikke deltakeren.')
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
        requireValue(participant && entry, 404, 'Fant ikke brusen eller deltakeren i denne testen.')
        requireValue(
          manager || participant.userId === user.id,
          403,
          'Du kan bare føre dine egne poeng.',
        )
        const score = {
          entryId: entry.id,
          participantId: participant.id,
          taste: points(data.taste),
          texture: points(data.texture),
          christmas: points(data.christmas),
          positive: field(data.positive, 'positiv kommentar', 1500, true),
          negative: field(data.negative, 'negativ kommentar', 1500, true),
        }
        const previous = test.scores.find(
          (s) => s.participantId === participant.id && s.entryId === entry.id,
        )
        if (previous) Object.assign(previous, score)
        else test.scores.push(score)
        record(
          test,
          `${user.name} ${previous ? 'oppdaterte' : 'registrerte'} poeng for ${entry.name}${user.id === participant.userId ? '' : ' på vegne av ' + participant.name}.`,
        )
        resultId = entry.id
        break
      }
      default:
        throw new HttpError(404, 'Ukjent handling.')
    }
    db.prepare('UPDATE tests SET document = ? WHERE id = ?').run(JSON.stringify(test), id)
    return { id: resultId }
  })
}

function points(value: unknown): number {
  requireValue(
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10,
    400,
    'Alle tre kriteriene må ha poeng mellom 0 og 10.',
  )
  return value
}
