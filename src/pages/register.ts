import type { Product, SodaOptions } from '../../shared/types.ts'
import { byProduct, productLabel, sameText } from '../../shared/products.ts'

// A row in the lists as it is edited. `from` is the saved name; a new row has none.
type Row<K extends keyof SodaOptions> = SodaOptions[K][number] & { from?: string }
export type OptionDraft = { [K in keyof SodaOptions]: Row<K>[] }

const tag = <T extends { name: string }>(rows: T[]) => rows.map((row) => ({ ...row, from: row.name }))
export const editable = ({ colors, sugars, containers }: SodaOptions): OptionDraft => ({
  colors: tag(colors),
  sugars: tag(sugars),
  containers: tag(containers),
})

// The default sugar values are stored as "Ja" and "Nei", which the read API gives out, and shown as elsewhere.
const sugarNames: Record<string, string> = { Ja: 'Med sukker', Nei: 'Sukkerfri' }
export const shownSugar = <T extends { name: string }>(row: T): T => ({
  ...row,
  name: sugarNames[row.name] ?? row.name,
})
export const storedSugar = <T extends { name: string; from?: string }>(row: T): T =>
  row.from && row.name === sugarNames[row.from] ? { ...row, name: row.from } : row

const isRenamed = (row: { name: string; from?: string }) =>
  row.from !== undefined && row.name.trim() !== row.from

// The lists as the server takes them: `from` only where the name is new.
const strip = <T extends { name: string; from?: string }>(rows: T[]) =>
  rows.map((row) => (isRenamed(row) ? row : { ...row, from: undefined }))
export const toSave = ({ colors, sugars, containers }: OptionDraft) => ({
  colors: strip(colors),
  sugars: strip(sugars),
  containers: strip(containers),
})

export const fieldOf = { colors: 'color', sugars: 'sugar', containers: 'container' } as const

// How many sodas a renamed value takes along. 0 when the name is as saved.
export const following = (
  products: Product[],
  list: keyof SodaOptions,
  row: { name: string; from?: string },
) =>
  isRenamed(row)
    ? products.filter((product) => sameText(product[fieldOf[list]], row.from!)).length
    : 0

// The sodas with the new names on, the way the server will save them.
export const withOptions = (products: Product[], draft: OptionDraft) =>
  products.map((product) => {
    const next = { ...product }
    for (const list of ['colors', 'sugars', 'containers'] as const) {
      const row = draft[list].find(
        (row) => isRenamed(row) && sameText(product[fieldOf[list]], row.from!),
      )
      if (row) next[fieldOf[list]] = row.name.trim()
    }
    return next
  })

// Every group of sodas that would become one, as the question before the save. '' when none would.
export function mergeText(products: Product[]) {
  const groups = [...byProduct(products).values()].filter((group) => group.length > 1)
  if (!groups.length) return ''
  const names = new Intl.ListFormat('nb').format([
    ...new Set(groups.map(([first]) => productLabel(first))),
  ])
  const before = groups.reduce((sum, group) => sum + group.length, 0)
  return `${before} bruser blir til ${groups.length}, fordi de blir helt like: ${names}. Poeng og bilder følger med. Det kan ikke angres.`
}
