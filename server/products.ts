import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import type { Entry, Product, TasteTest, User } from '../shared/types.ts'
import { osloToday } from '../shared/date.ts'
import { brandsOf, productKey, productLabel, sameText, splitSodaName } from '../shared/products.ts'
import {
  addProductPhoto,
  catalog,
  decodePhoto,
  field,
  findOrCreateProduct,
  linkEntry,
  placePhoto,
  productField,
  productPhotos,
  requireValue,
  storedTest,
  transaction,
} from './store.ts'
import type { Body } from './store.ts'

const archiveSource = 'workbook-2025'
const readFixture = (name: string) =>
  JSON.parse(readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8'))

let curated: Map<string, { brand: string; name: string; original: string }> | undefined
// Brand and name for each date of the bundled 2025 archive, for entries that still carry the
// workbook's name for that date.
function curatedProducts() {
  if (!curated) {
    const mapping: Record<string, { brand: string; name: string }> =
      readFixture('2025-products.json')
    const archive: { entries: { date: string; name: string }[] } = readFixture('2025.json')
    curated = new Map(
      archive.entries.map(({ date, name }) => [date, { ...mapping[date], original: name }]),
    )
  }
  return curated
}

// Links an entry that has no product: the curated mapping for the 2025 archive, the name split for
// everything else. `brands` are the brands to recognise at the start of a name. A photo the entry has
// in its test `testId` joins the product's photos.
export function linkUnlinked(
  db: DatabaseSync,
  testId: string,
  entry: Entry,
  source: string | null,
  brands: string[],
) {
  const known = source === archiveSource ? curatedProducts().get(entry.date) : undefined
  const { brand, name } =
    known && known.brand && known.original === entry.name
      ? known
      : splitSodaName(entry.name, brands)
  if (!brand) return
  const { color, sugar, container } = entry
  const product = findOrCreateProduct(db, { brand, name, color, sugar, container })
  linkEntry(entry, product)
  placePhoto(db, testId, entry)
  if (!brands.some((other) => sameText(other, brand))) brands.push(brand)
}

export const knownBrands = (db: DatabaseSync) => brandsOf([...catalog(db).values()])

// Links every stored entry that has no product, once per database. The 2025 archive goes first, so
// its brands are known when other names are split.
export function linkAllEntries(db: DatabaseSync) {
  if (db.prepare("SELECT 1 FROM settings WHERE key='productsLinked'").get()) return 0
  return transaction(db, () => {
    const brands = knownBrands(db)
    const rows = db
      .prepare(`SELECT id, source, document FROM tests ORDER BY source IS NOT ?, rowid`)
      .all(archiveSource)
    const update = db.prepare('UPDATE tests SET document = ? WHERE id = ?')
    let linked = 0
    for (const row of rows) {
      const test: TasteTest = JSON.parse(String(row.document))
      const before = linked
      for (const entry of test.entries) {
        if (entry.productId || !entry.name) continue
        linkUnlinked(db, String(row.id), entry, row.source == null ? null : String(row.source), brands)
        if (entry.productId) linked++
      }
      if (linked > before) update.run(JSON.stringify(test), row.id)
    }
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('productsLinked', 'true') ON CONFLICT(key) DO NOTHING",
    ).run()
    return linked
  })
}

// Everything for admins and test leaders. Others see only the products behind the sodas they can see,
// so the catalog never tells what a hidden calendar holds.
export function productsFor(db: DatabaseSync, user: User | undefined, tests: TasteTest[]) {
  if (!user) return []
  const photos = productPhotos(db, tests)
  const all = [...catalog(db).values()]
    .map((product) => {
      const seen = photos.get(product.id)
      return seen ? { ...product, photos: seen } : product
    })
    .sort(
    (a, b) => a.brand.localeCompare(b.brand, 'nb') || a.name.localeCompare(b.name, 'nb'),
  )
  const leads =
    user.role === 'admin' ||
    db.prepare("SELECT 1 FROM tests WHERE json_extract(document,'$.ownerId') = ?").get(user.id)
  if (leads) return all
  const used = new Set(tests.flatMap((test) => test.entries.map((entry) => entry.productId)))
  return all.filter((product) => used.has(product.id))
}

// Sodas that showed a deleted photo fall back on the product photo.
function unpoint(db: DatabaseSync, productId: string, photoId: string) {
  const rows = db
    .prepare(
      `SELECT id, document FROM tests WHERE EXISTS (SELECT 1 FROM json_each(tests.document,'$.entries') AS e
      WHERE json_extract(e.value,'$.productId') = ? AND json_extract(e.value,'$.photoId') = ?)`,
    )
    .all(productId, photoId)
  const update = db.prepare('UPDATE tests SET document = ? WHERE id = ?')
  for (const row of rows) {
    const test: TasteTest = JSON.parse(String(row.document))
    for (const entry of test.entries)
      if (entry.productId === productId && entry.photoId === photoId) delete entry.photoId
    update.run(JSON.stringify(test), row.id)
  }
}

function useCount(db: DatabaseSync, id: string) {
  const row = db
    .prepare(
      `SELECT count(*) AS n FROM tests, json_each(tests.document,'$.entries') AS e
      WHERE json_extract(e.value,'$.productId') = ?`,
    )
    .get(id)
  return Number(row?.n ?? 0)
}

// Moves every soda from one product to another and deletes the first.
function merge(db: DatabaseSync, from: Product, into: Product) {
  const products = catalog(db)
  const rows = db
    .prepare(
      `SELECT id, document FROM tests WHERE EXISTS (SELECT 1 FROM json_each(tests.document,'$.entries') AS e
      WHERE json_extract(e.value,'$.productId') = ?)`,
    )
    .all(from.id)
  const update = db.prepare('UPDATE tests SET document = ? WHERE id = ?')
  // Its photos go along; one the other product already has is kept once.
  db.prepare('UPDATE OR IGNORE product_photos SET productId = ? WHERE productId = ?').run(
    into.id,
    from.id,
  )
  for (const row of rows) {
    const test = storedTest(row.document, products)
    for (const entry of test.entries) if (entry.productId === from.id) linkEntry(entry, into)
    update.run(JSON.stringify(test), row.id)
  }
  db.prepare('DELETE FROM products WHERE id = ?').run(from.id)
}

function changeProduct(db: DatabaseSync, product: Product, values: Omit<Product, 'id'>) {
  const key = productKey(values)
  const twin = [...catalog(db).values()].find(
    (other) => other.id !== product.id && productKey(other) === key,
  )
  if (twin) {
    merge(db, product, twin)
    return twin
  }
  db.prepare('UPDATE products SET brand=?, name=?, color=?, sugar=?, container=? WHERE id=?').run(
    values.brand,
    values.name,
    values.color,
    values.sugar,
    values.container,
    product.id,
  )
  return { ...product, ...values }
}

export function saveProduct(db: DatabaseSync, id: string, data: Body) {
  return transaction(db, () => {
    const product = catalog(db).get(id)
    requireValue(product, 404, 'Fant ikke produktet.')
    // A photo added on the product is dated today, so it becomes the product photo.
    if (data.photo !== undefined) {
      const photo = decodePhoto(data.photo)
      addProductPhoto(db, id, photo, osloToday())
      return { id, photoId: photo.id }
    }
    if (data.removePhoto !== undefined) {
      const photoId = field(data.removePhoto, 'bilde-ID', 64)
      requireValue(
        db.prepare('DELETE FROM product_photos WHERE productId=? AND id=?').run(id, photoId)
          .changes,
        404,
        'Fant ikke bildet.',
      )
      unpoint(db, id, photoId)
      return { id, removedPhoto: photoId }
    }
    if (data.remove === true) {
      const uses = useCount(db, id)
      requireValue(
        !uses,
        409,
        `${productLabel(product)} brukes av ${uses === 1 ? 'én brus' : uses + ' bruser'} og kan ikke slettes.`,
      )
      db.prepare('DELETE FROM products WHERE id = ?').run(id)
      return { id, removed: true }
    }
    const saved = changeProduct(db, product, {
      brand: productField(data.brand, 'merke'),
      name: productField(data.name, 'navn på brusen'),
      color: field(data.color, 'farge', 80, true),
      sugar: field(data.sugar, 'sukker', 80, true),
      container: field(data.container, 'emballasje', 80, true),
    })
    return { id: saved.id, merged: saved.id !== id, label: productLabel(saved) }
  })
}

// Gives every product of one brand the new brand name. Products that then equal another are merged.
export function renameBrand(db: DatabaseSync, data: Body) {
  return transaction(db, () => {
    const from = field(data.from, 'merke', 80)
    const to = productField(data.to, 'nytt merkenavn')
    const products = [...catalog(db).values()].filter((product) => sameText(product.brand, from))
    requireValue(products.length, 404, 'Fant ikke merket.')
    let merged = 0
    for (const product of products) {
      const saved = changeProduct(db, product, { ...product, brand: to })
      if (saved.id !== product.id) merged++
    }
    return { products: products.length, merged }
  })
}
