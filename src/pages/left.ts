import type { Entry, Participant, TasteTest } from '../../shared/types.ts'
import { count } from '../format.ts'
import { links, missing, myUnscored, nextUnscored, scoresFor, unscored } from '../model.ts'

// What the calendar and a door say about the sodas still left to score.

export type Left = ReturnType<typeof unscored>[number]
// The viewer: their own participant, and whether they may score for the others.
export interface Viewer {
  test: TasteTest
  today: string
  me?: Participant
  canManage: boolean
}

export const listed = new Intl.ListFormat('nb', { type: 'conjunction' })

// "Ola", "Ola og Bestemor", and from four people "Ola, Bestemor og 2 til".
export function names(people: Pick<Participant, 'name'>[]) {
  const all = people.map((person) => person.name)
  return listed.format(all.length > 3 ? [...all.slice(0, 2), all.length - 2 + ' til'] : all)
}

// The viewer comes first, as "deg".
export function whoIsMissing({ test, me }: Pick<Viewer, 'test' | 'me'>, row: Left) {
  if (!scoresFor(test, row.entry.id).length) return 'Ingen har smakt'
  const others = row.missing.filter((person) => person.id !== me?.id)
  return 'Mangler ' + names(others.length < row.missing.length ? [{ name: 'deg' }, ...others] : others)
}

// The heading over the sodas left, which tells what the viewer is missing from what only the others are.
export function leftHeading({ test, today, me }: Viewer, left: Left[]) {
  const sodas = count(left.length, 'brus', 'bruser')
  const mine = myUnscored(test, me, today).length
  if (me && !mine) return { title: 'Du er ferdig', note: sodas + ' venter på andre' }
  return {
    title: sodas + ' igjen',
    note: me && mine < left.length ? `Du mangler ${mine} av dem` : undefined,
  }
}

// Who a leader scores for next: guests first, since people with an account have their own phone.
export const firstMissing = (people: Participant[]) =>
  people.find((person) => !person.userId) ?? people[0]

// Everything left when the table is behind, the soda for the card and the rows under it. The card holds the
// oldest soda the viewer is missing from before today; without one it stays today's, which then needs no row.
export function catchUp({ test, today, me }: Viewer) {
  const left = unscored(test, today)
  if (!left.some((row) => row.entry.date < today)) return undefined
  const oldest = myUnscored(test, me, today)[0]
  const card = left.find((row) => row.entry.id === oldest?.id && row.entry.date < today)
  return {
    left,
    card,
    rest: left.filter((row) => (card ? row !== card : row.entry.date < today)),
  }
}

// The rows shown before "Vis alle": the five oldest, but today's soda never falls outside.
export function firstRows(rows: Left[], today: string) {
  const first = rows.slice(0, 5)
  const now = rows.find((row) => row.entry.date === today)
  return now && !first.includes(now) ? [...first.slice(0, 4), now] : first
}

// The soda for the viewer to go on to. A leader who is not at the table goes through what the table is missing.
export function nextFor({ test, today, me, canManage }: Viewer, entry?: Entry): Entry | undefined {
  if (me) return entry ? nextUnscored(test, entry, me, today) : myUnscored(test, me, today)[0]
  if (!canManage) return undefined
  const left = unscored(test, today).flatMap((row) => (row.entry.id === entry?.id ? [] : [row.entry]))
  const later = (e: Entry) =>
    !entry || e.date > entry.date || (e.date === entry.date && e.bonus && !entry.bonus)
  return left.find(later) ?? left[0]
}

// Is the viewer through with this soda, so the way on may show?
export function through({ test, me, canManage }: Viewer, entry: Entry) {
  const waiting = missing(test, entry.id)
  if (me) return !waiting.some((person) => person.id === me.id)
  return canManage && scoresFor(test, entry.id).length > 0 && waiting.every((person) => person.userId)
}

export const sheetLink = ({ test, me }: Pick<Viewer, 'test' | 'me'>, entry: Entry) =>
  links.day(test.id, entry.date, { entryId: entry.id, participantId: me?.id })
