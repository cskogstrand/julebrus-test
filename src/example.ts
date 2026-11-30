import type { Entry, Score, TasteTest } from '../shared/types'

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(new Date())

function day(offset: number) {
  const date = new Date(today + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

const participants = ['Alma', 'Birger', 'Ida', 'Martin'].map((name, i) => ({
  id: `demo-person-${i + 1}`,
  name,
  userId: i === 0 ? 'demo-owner' : null,
}))

function soda(
  offset: number,
  name: string,
  color: string,
  sugar: string,
  container: string,
  bonus = false,
): Entry {
  return {
    id: `demo-${day(offset)}${bonus ? '-bonus' : ''}`,
    date: day(offset),
    name,
    color,
    sugar,
    container,
    bonus,
  }
}

const entries = [
  soda(-4, 'Ringnes Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(-3, 'CB Julebrus', 'Brun', 'Ja', 'Aluboks'),
  soda(-2, 'Aass Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(-1, 'Mack Julebrus', 'Oransje', 'Ja', 'Plastflaske'),
  soda(0, 'Hamar & Lillehammer Julebrus', 'Brun', 'Ja', 'Glassflaske'),
  soda(1, 'Sørlands Julebrus', 'Brun', 'Ja', 'Glassflaske'),
  soda(2, 'Askim Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(2, 'Solo Super Julebrus', 'Rød', 'Nei', 'Plastflaske', true),
  soda(3, 'Gamlebyens Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(4, 'Rudolf & Nissens Julebrus', 'Rød', 'Nei', 'Glassflaske'),
  soda(5, 'Coop Julebrus', 'Brun', 'Ja', 'Aluboks'),
  soda(6, 'Skviz Julebrus', 'Rød', 'Nei', 'Aluboks'),
]

const points = [
  [
    [8, 8, 9],
    [7.5, 8, 8],
    [9, 7, 8],
    [8, 9, 8],
  ],
  [
    [9, 8, 9],
    [9, 9, 10],
    [8, 9, 8],
    [9, 8, 9],
  ],
  [
    [7, 7, 8],
    [7.5, 8, 7],
    [8, 7, 8],
    [7, 8, 7],
  ],
  [
    [6, 7, 7],
    [7, 8, 7],
    [7.5, 6, 7],
    [8, 6, 7],
  ],
]

const scores: Score[] = points.flatMap((tasting, index) =>
  tasting.map(([taste, texture, christmas], person) => ({
    entryId: entries[index].id,
    participantId: participants[person].id,
    taste,
    texture,
    christmas,
    positive: index === 1 && person === 1 ? 'Fin karamellsmak og passe små bobler.' : '',
    negative: index === 3 && person === 2 ? 'Litt for søt til maten.' : '',
  })),
)

export const exampleTest = {
  id: 'example',
  name: `Julebrustesten ${today.slice(0, 4)}`,
  ownerId: 'demo-owner',
  startDate: entries[0].date,
  endDate: entries[entries.length - 1].date,
  participants,
  entries,
  scores,
  activity: [
    { id: 'demo-log-3', at: day(-1) + 'T18:32:00Z', text: 'Martin ga poeng til Mack Julebrus.' },
    { id: 'demo-log-2', at: day(-1) + 'T18:24:00Z', text: 'Ida ga poeng til Mack Julebrus.' },
    {
      id: 'demo-log-1',
      at: day(-2) + 'T15:47:00Z',
      text: 'Alma la til Solo Super Julebrus som bonusbrus.',
    },
  ],
} satisfies TasteTest
