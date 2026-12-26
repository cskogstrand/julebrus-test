import type { Entry, Product, TasteTest } from '../../shared/types.ts'
import { productKey, splitSodaName } from '../../shared/products.ts'

export const fieldKeys = ['brand', 'productName', 'date', 'bonus', 'color', 'sugar', 'container'] as const
// A soda in the calendar, as the server takes it.
export type Fields = Pick<Entry, 'date' | 'bonus' | 'color' | 'sugar' | 'container'> & {
  brand: string
  productName: string
}

export const fieldsOf = ({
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
