import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Entry, Score, TasteTest, User } from '../shared/types.ts'
import { knownBrands, linkUnlinked } from './products.ts'
import { record, requireValue, transaction } from './store.ts'

interface Archive {
  name: string
  startDate: string
  endDate: string
  participants: string[]
  entries: (Omit<Entry, 'id'> & {
    scores: (Omit<Score, 'entryId' | 'participantId'> & { participant: string })[]
  })[]
}

export function importArchive(db: DatabaseSync, user: User) {
  requireValue(user.role === 'admin', 403, 'Bare administratorer kan importere fjorårets test.')
  const { id } = storeArchive(db, user)
  return { id }
}

export function seedArchive(db: DatabaseSync) {
  return storeArchive(db, null)
}

function storeArchive(db: DatabaseSync, actor: User | null) {
  return transaction(db, () => {
    const existing = db.prepare("SELECT id FROM tests WHERE source='workbook-2025'").get()
    if (existing) return { id: String(existing.id), created: false }
    const owner =
      actor ?? db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY rowid LIMIT 1").get()
    requireValue(
      owner || !db.prepare('SELECT 1 FROM users LIMIT 1').get(),
      409,
      'Databasen har brukere, men mangler en administrator.',
    )
    const archive: Archive = JSON.parse(
      readFileSync(new URL('./fixtures/2025.json', import.meta.url), 'utf8'),
    )
    const test: TasteTest = {
      id: randomUUID(),
      ownerId: owner ? String(owner.id) : null,
      name: archive.name,
      startDate: archive.startDate,
      endDate: archive.endDate,
      reveal: 'hidden',
      participants: archive.participants.map((name) => ({ id: randomUUID(), name, userId: null })),
      entries: [],
      scores: [],
      activity: [],
    }
    const brands = knownBrands(db)
    for (const { scores, ...fields } of archive.entries) {
      const entryId = randomUUID()
      const entry = { ...fields, id: entryId }
      linkUnlinked(db, test.id, entry, 'workbook-2025', brands)
      test.entries.push(entry)
      for (const { participant, ...score } of scores) {
        const person = test.participants.find((p) => p.name === participant)
        if (!person) throw new Error('Ukjent deltaker i 2025-arkivet')
        test.scores.push({ ...score, entryId, participantId: person.id })
      }
    }
    record(
      test,
      actor ? `${actor.name} importerte testen fra 2025.` : 'Testen ble importert fra 2025-arkivet.',
    )
    db.prepare("INSERT INTO tests (id,source,document) VALUES (?,'workbook-2025',?)").run(
      test.id,
      JSON.stringify(test),
    )
    return { id: test.id, created: true }
  })
}
