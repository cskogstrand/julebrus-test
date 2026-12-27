import { criteriaOf } from '../../shared/ranking.ts'
import type { Criterion } from '../../shared/ranking.ts'
import type { Score, TasteTest, User } from '../../shared/types.ts'
import { canManage, unsealed } from '../model.ts'

// What a person has entered on their score sheet and not saved.
export interface Draft {
  values: Record<Criterion, number | null>
  positive: string
  negative: string
  // The saved score this was written on top of, so the server can tell when it has changed since.
  previous: Score | null
  // Tens this sheet takes over: what each other soda gets instead, and its score when that was chosen.
  lower: { entryId: string; key: Criterion; to: number; previous: Score }[]
}

// A phone may drop the tab while someone is scoring, so each draft also lies on the device, under
// account/calendar/soda/participant. Without storage, or when it is full, the sheet works without.
const prefix = 'brusklubben.draft.'
const maxAge = 7 * 24 * 60 * 60 * 1000

export function keepDraft(key: string, draft: Draft) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify({ at: Date.now(), draft }))
  } catch {}
}

export function dropDraft(key: string) {
  try {
    localStorage.removeItem(prefix + key)
  } catch {}
}

// Can this still be saved by this account, and is there anything in it that is not saved already?
function usable(draft: Draft, user: User, test: TasteTest | undefined, entryId: string, participantId: string) {
  const person = test?.participants.find((p) => p.id === participantId)
  if (!test || !person || !test.entries.some((entry) => entry.id === entryId)) return false
  const manage = canManage(test, user)
  if (!manage && person.userId !== user.id) return false
  const saved = test.scores.find((s) => s.entryId === entryId && s.participantId === participantId)
  const noted =
    draft.positive.trim() !== (saved?.positive ?? '') || draft.negative.trim() !== (saved?.negative ?? '')
  // The points are locked once the table is done, but whoever has scored may still change the note.
  if (!manage && unsealed(test, entryId)) return !!saved && noted
  return noted || criteriaOf(test).some(([key]) => (draft.values[key] ?? null) !== (saved?.[key] ?? null))
}

// The account's drafts in one calendar, by "entry/participant". Those of no more use are deleted on the way,
// from every calendar.
export function loadDrafts(user: User | null, tests: TasteTest[], testId: string) {
  const drafts = new Map<string, Draft>()
  try {
    for (const item of Object.keys(localStorage)) {
      if (!item.startsWith(prefix)) continue
      const key = item.slice(prefix.length)
      const [userId, inTest, entryId, participantId] = key.split('/')
      try {
        const { at, draft } = JSON.parse(localStorage.getItem(item)!) as { at: number; draft: Draft }
        const test = tests.find((t) => t.id === inTest)
        if (!(Date.now() - at < maxAge)) dropDraft(key)
        // Another account's stay put, unread: only their own calendars tell whether they still count.
        else if (!user || userId !== user.id) continue
        else if (!usable(draft, user, test, entryId, participantId)) dropDraft(key)
        else if (inTest === testId) drafts.set(entryId + '/' + participantId, draft)
      } catch {
        dropDraft(key)
      }
    }
  } catch {}
  return drafts
}

// On logout: whoever takes the phone next finds nothing of this account's.
export function forgetDrafts(userId: string) {
  try {
    for (const item of Object.keys(localStorage))
      if (item.startsWith(prefix + userId + '/')) localStorage.removeItem(item)
  } catch {}
}
