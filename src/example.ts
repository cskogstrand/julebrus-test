import type { Entry, Product, Score, TasteTest } from '../shared/types'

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

// The example has no server catalog: each soda brings its own product.
export const exampleProducts: Product[] = []

function soda(
  offset: number,
  brand: string,
  productName: string,
  color: string,
  sugar: string,
  container: string,
  bonus = false,
): Entry {
  const product = { id: `demo-product-${exampleProducts.length + 1}`, brand, name: productName }
  exampleProducts.push({ ...product, color, sugar, container })
  return {
    id: `demo-${day(offset)}${bonus ? '-bonus' : ''}`,
    date: day(offset),
    name: brand + ' ' + productName,
    productId: product.id,
    brand,
    productName,
    color,
    sugar,
    container,
    bonus,
  }
}

const entries = [
  soda(-4, 'Ringnes', 'Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(-3, 'CB', 'Julebrus', 'Brun', 'Ja', 'Aluboks'),
  soda(-2, 'Aass', 'Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(-1, 'Mack', 'Julebrus', 'Oransje', 'Ja', 'Plastflaske'),
  soda(0, 'Hamar og Lillehammer Bryggeri', 'Julebrus', 'Brun', 'Ja', 'Glassflaske'),
  soda(1, 'Berentsens Brygghus', 'Sørlands Julebrus', 'Brun', 'Ja', 'Glassflaske'),
  soda(2, 'Askim', 'Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(2, 'Solo', 'Super Julebrus', 'Rød', 'Nei', 'Plastflaske', true),
  soda(3, 'Nøysom', 'Gamlebyens Julebrus', 'Rød', 'Ja', 'Glassflaske'),
  soda(4, 'Oskar Sylte', 'Rudolf & Nissens Julebrus', 'Rød', 'Nei', 'Glassflaske'),
  soda(5, 'Coop', 'Julebrus', 'Brun', 'Ja', 'Aluboks'),
  soda(6, 'Klokk & Co', 'Skviz Julebrus', 'Rød', 'Nei', 'Aluboks'),
]

// One row per soda, one column per participant. Today's soda waits for Alma and Martin.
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
  [null, [7, 7, 7], [8.5, 8, 9], null],
]

const scores: Score[] = points.flatMap((tasting, index) =>
  tasting.flatMap((given, person) => {
    if (!given) return []
    const [taste, texture, christmas] = given
    return [
      {
        entryId: entries[index].id,
        participantId: participants[person].id,
        taste,
        texture,
        christmas,
        positive: index === 1 && person === 1 ? 'Fin karamellsmak og passe små bobler.' : '',
        negative: index === 3 && person === 2 ? 'Litt for søt til maten.' : '',
      },
    ]
  }),
)

export const exampleTest = {
  id: 'example',
  name: `Julebrustesten ${today.slice(0, 4)}`,
  ownerId: 'demo-owner',
  reveal: 'peek',
  startDate: entries[0].date,
  endDate: entries[entries.length - 1].date,
  participants,
  entries,
  scores,
  activity: [
    {
      id: 'demo-log-4',
      at: day(0) + 'T16:05:00Z',
      text: 'Ida registrerte poeng for Hamar og Lillehammer Bryggeri Julebrus.',
    },
    {
      id: 'demo-log-3',
      at: day(-1) + 'T18:32:00Z',
      text: 'Martin registrerte poeng for Mack Julebrus.',
    },
    { id: 'demo-log-2', at: day(-1) + 'T18:24:00Z', text: 'Ida registrerte poeng for Mack Julebrus.' },
    {
      id: 'demo-log-1',
      at: day(-2) + 'T15:47:00Z',
      text: 'Alma la til Solo Super Julebrus som bonusbrus.',
    },
  ],
} satisfies TasteTest
