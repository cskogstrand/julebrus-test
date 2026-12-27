import type { Entry, Participant, Product, SodaOptions, TasteTest } from '../../shared/types.ts'
import {
  brandsOf,
  productKey,
  sameText,
  similarBrands,
  splitSodaName,
  tidy,
} from '../../shared/products.ts'
import { addDays, doorCount } from '../model.ts'

type Period = Pick<TasteTest, 'startDate' | 'endDate'>

// ---- A new calendar's days ----

// 1 to 24 December, from today once December has begun, and next year's when this one is over.
export function suggestedPeriod(today: string) {
  const day = today.slice(5)
  const year = Number(today.slice(0, 4)) + (day > '12-24' ? 1 : 0)
  return {
    startDate: day > '12-01' && day <= '12-24' ? today : year + '-12-01',
    endDate: year + '-12-24',
  }
}

// The last day when the first day moves: Christmas Eve stays for a start in the same December, otherwise the
// number of doors does.
export function movedEnd({ startDate, endDate }: Period, start: string) {
  const christmasEve = start.slice(0, 4) + '-12-24'
  if (endDate === christmasEve && start >= start.slice(0, 4) + '-12-01' && start <= christmasEve) return endDate
  return addDays(start, doorCount({ startDate, endDate }) - 1)
}

// A soda in the calendar, as the server takes it.
export type Fields = Pick<Entry, 'date' | 'bonus' | 'color' | 'sugar' | 'container'> & {
  brand: string
  productName: string
}

const fieldsOf = ({
  brand,
  productName,
  date,
  bonus,
  color,
  sugar,
  container,
}: Fields): Fields => ({ brand, productName, date, bonus, color, sugar, container })

// A saved soda as table fields. One that is not linked to a product yet gets its name split.
export function savedFields(entry: Entry, brands: string[]): Fields {
  const split =
    entry.brand && entry.productName
      ? { brand: entry.brand, name: entry.productName }
      : splitSodaName(entry.name, brands)
  return fieldsOf({ ...entry, brand: split.brand, productName: split.name })
}

export type ProductValues = Omit<Product, 'id' | 'photos'>
export const valuesOf = ({ brand, productName, color, sugar, container }: Fields): ProductValues => ({
  brand,
  name: productName,
  color,
  sugar,
  container,
})

// The whole calendar after one soda gets another day or is swapped for another soda. A soda that was on the
// day, or the door that had the other soda, takes what this one had, so nothing else moves.
export function rearranged(
  test: TasteTest,
  id: string,
  brands: string[],
  { date, soda }: { date?: string; soda?: ProductValues },
) {
  const rows = test.entries.map((entry) => ({ ...savedFields(entry, brands), id: entry.id }))
  const mine = rows.find((row) => row.id === id)
  if (mine && soda) {
    const put = (row: Fields, { brand, name, color, sugar, container }: ProductValues) =>
      Object.assign(row, { brand, productName: name, color, sugar, container })
    const before = valuesOf(mine)
    const other = rows.find((row) => row !== mine && productKey(valuesOf(row)) === productKey(soda))
    if (other) put(other, before)
    put(mine, soda)
  }
  if (mine && date && date !== mine.date) {
    const there = !mine.bonus && rows.find((row) => !row.bonus && row.date === date)
    if (there) there.date = mine.date
    mine.date = date
  }
  return rows.map((row) => ({ ...row, name: row.brand + ' ' + row.productName }))
}

const facts = ['color', 'sugar', 'container'] as const

// The known soda with the same brand and name but another colour, sugar or container, the one that differs
// least when there are several.
export function namesakes(products: Product[], values: ProductValues, id?: string) {
  const differs = (other: Product) =>
    facts.filter((fact) => values[fact] && other[fact] && !sameText(values[fact], other[fact])).length
  return products
    .filter(
      (other) =>
        other.id !== id &&
        sameText(other.brand, values.brand) &&
        sameText(other.name, values.name) &&
        productKey(other) !== productKey(values),
    )
    .sort((a, b) => differs(a) - differs(b))
}

// What stands when a soda is merged into `kept`: its values, with the unknown ones taken from the other.
export const filled = (kept: ProductValues, other: ProductValues): ProductValues => ({
  brand: kept.brand,
  name: kept.name,
  color: kept.color || other.color,
  sugar: kept.sugar || other.sugar,
  container: kept.container || other.container,
})

// ---- A pasted list ----

export interface PastedSoda {
  // The line's place in the text.
  line: number
  soda: ProductValues
  // Not among the known sodas.
  isNew: boolean
  // Known brands a new brand looks like.
  similar: string[]
  // Values the lists do not have, left out of the soda.
  unknown: string[]
}

const bullet = /^\s*[-–*•]\s+/
const month = '(?:jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)[a-zæøå]*\\.?'
// "1. ", "1) ", "1: ", "1 - ", a first column of numbers, "Luke 1", "1. des". A digit right after the dot is
// part of the name.
const numbered = new RegExp(
  `^\\s*(?:(?:luke|nr\\.?)\\s*\\d{1,3}\\b[.):]?|\\d{1,3}(?:\\.\\s*${month}(?=[\\s:–-])|[.):](?!\\d)|(?=\\s+[-–]\\s|\\t)))\\s*(?:[-–:]\\s*)?`,
  'i',
)
const bareNumber = /^\s*\d{1,3}\s+/

// One value of a list, as the app shows it or as people write it: "Sukkerfri", "Boks", "Glass".
function choice(list: { name: string; sugarFree?: boolean }[], text: string) {
  const typed = tidy(text).toLocaleLowerCase('nb')
  if (!typed) return ''
  const exact = list.find(({ name }) => sameText(name, typed))
  if (exact) return exact.name
  const free = /^(sukkerfri|uten sukker|uten|light|zero)$/.test(typed)
  if (free || /^(med sukker|med|sukker)$/.test(typed))
    return list.find(({ sugarFree }) => sugarFree === free)?.name
  const near = typed.length > 2 ? list.filter(({ name }) => name.toLocaleLowerCase('nb').includes(typed)) : []
  return near.length === 1 ? near[0].name : undefined
}

// The variant most sodas with this brand and name have, for a soda given by name alone.
function usual(soda: ProductValues, products: Product[], tests: TasteTest[]) {
  const uses = (id: string) =>
    tests.reduce((n, test) => n + test.entries.filter((entry) => entry.productId === id).length, 0)
  const best = products
    .filter((item) => sameText(item.brand, soda.brand) && sameText(item.name, soda.name))
    .sort((a, b) => uses(b.id) - uses(a.id))[0]
  return best
    ? { ...soda, color: best.color, sugar: best.sugar, container: best.container }
    : soda
}

// One soda per line. Tab-separated columns are Merke, Navn, Farge, Sukker and Emballasje, as copied from a
// spreadsheet; other lines are split into brand and name.
export function parseList(
  text: string,
  { products, tests, options }: { products: Product[]; tests: TasteTest[]; options: SodaOptions },
): PastedSoda[] {
  const brands = brandsOf(products)
  const known = new Set(products.map(productKey))
  const lines = text.split(/\r\n|\r|\n/)
  const filled = lines.filter((line) => line.trim())
  // Bare numbers are only numbering when every line has one: "7 Up" is a brand.
  const counted = filled.length > 1 && filled.every((line) => bareNumber.test(line))
  return lines.flatMap((raw, line): PastedSoda[] => {
    const clean = raw.replace(bullet, '').replace(numbered, '')
    const content = counted ? clean.replace(bareNumber, '') : clean
    if (!content.trim()) return []
    const cells = content.split('\t').map(tidy)
    if (cells.length > 1 && sameText(cells[0], 'merke')) return []
    let soda: ProductValues
    const unknown: string[] = []
    if (cells.length > 1 && cells[0] && cells[1]) {
      const pick = (list: { name: string }[], value = '') => {
        const found = choice(list, value)
        if (found === undefined) unknown.push(value)
        return found ?? ''
      }
      soda = {
        brand: cells[0].slice(0, 80),
        name: cells[1].slice(0, 80),
        color: pick(options.colors, cells[2]),
        sugar: pick(options.sugars, cells[3]),
        container: pick(options.containers, cells[4]),
      }
    } else {
      const split = splitSodaName(content, brands)
      if (!split.brand) return []
      soda = { ...split, color: '', sugar: '', container: '' }
    }
    if (!soda.color && !soda.sugar && !soda.container && !unknown.length)
      soda = usual(soda, products, tests)
    return [
      {
        line,
        soda,
        isNew: !known.has(productKey(soda)),
        similar: brands.some((brand) => sameText(brand, soda.brand))
          ? []
          : similarBrands(soda.brand, brands, 2),
        unknown,
      },
    ]
  })
}

// ---- Participants ----

// Guests who may be the person behind an account: their name is its full name or first name.
export const guestsNamed = (participants: Participant[], user: { name: string; firstName?: string }) =>
  participants.filter(
    (person) =>
      !person.userId && [user.name, user.firstName].some((own) => own && sameText(own, person.name)),
  )

// Under «Gi julescore», when a calendar is made and in its settings.
export const christmasHint =
  'Passer når smakingen handler om jul. Uten julescore gir dere poeng for lukt, smak og konsistens.'

// ---- What is left to set up ----

// The page to point a new test leader to from Bruser and Deltakere. Nothing once someone has given points.
export function nextStep(
  test: Pick<TasteTest, 'entries' | 'participants' | 'scores'>,
  tab: string,
): 'bruser' | 'deltakere' | 'luker' | undefined {
  if (test.scores.length) return undefined
  const sodas = test.entries.length > 0
  // The leader is a participant from the start.
  const people = test.participants.length > 1
  if (tab === 'bruser' && sodas) return people ? 'luker' : 'deltakere'
  if (tab === 'deltakere' && people) return sodas ? 'luker' : 'bruser'
  return undefined
}

// ---- A new participant's login ----

// The first name as a username, with a number when it is taken.
export function suggestUsername(name: string, taken: (string | undefined)[]) {
  const clean = (text: string) => text.toLocaleLowerCase('nb').replace(/[^a-z0-9æøå]/g, '')
  const first = clean(tidy(name).split(' ')[0])
  const base = (first.length > 1 ? first : clean(name)).slice(0, 60)
  if (!base) return ''
  let username = base
  for (let n = 2; taken.includes(username) || username.length < 2; n++) username = base + n
  return username
}

// Easy to read aloud: no letters or digits that look alike.
export function randomPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
  const text = [...crypto.getRandomValues(new Uint32Array(12))].map((n) => letters[n % letters.length])
  return [0, 4, 8].map((i) => text.slice(i, i + 4).join('')).join('-')
}
