import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Entry, Score, TasteTest, User } from '../shared/types.ts'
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
  return transaction(db, () => {
    const existing = db.prepare("SELECT id FROM tests WHERE source='workbook-2025'").get()
    if (existing) return { id: String(existing.id) }
    const archive: Archive = JSON.parse(
      readFileSync(new URL('./fixtures/2025.json', import.meta.url), 'utf8'),
    )
    const test: TasteTest = {
      id: randomUUID(),
      ownerId: user.id,
      name: archive.name,
      startDate: archive.startDate,
      endDate: archive.endDate,
      participants: archive.participants.map((name) => ({ id: randomUUID(), name, userId: null })),
      entries: [],
      scores: [],
      activity: [],
    }
    for (const { scores, ...entry } of archive.entries) {
      const entryId = randomUUID()
      test.entries.push({ ...entry, id: entryId })
      for (const { participant, ...score } of scores) {
        const person = test.participants.find((p) => p.name === participant)
        if (!person) throw new Error('Ukjent deltaker i 2025-arkivet')
        test.scores.push({ ...score, entryId, participantId: person.id })
      }
    }
    record(test, `${user.name} importerte testen fra 2025.`)
    db.prepare("INSERT INTO tests (id,source,document) VALUES (?,'workbook-2025',?)").run(
      test.id,
      JSON.stringify(test),
    )
    return { id: test.id }
  })
}
