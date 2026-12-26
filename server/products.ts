import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { Entry, Product, TasteTest, User } from '../shared/types.ts'
import { osloToday } from '../shared/date.ts'
import { brandsOf, byProduct, productKey, productLabel, sameText, splitSodaName } from '../shared/products.ts'
import {
  addProductPhoto,
  canManage,
  catalog,
  decodePhoto,
  field,
  findOrCreateProduct,
  linkEntry,
  placePhoto,
  productField,
  productPhotos,
  readTest,
  record,
  requireValue,
  saveSodaOptions,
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

// The tests with a soda linked to the product.
function testsUsing(db: DatabaseSync, productId: string) {
  const products = catalog(db)
  return db
    .prepare(
      `SELECT document FROM tests WHERE EXISTS (SELECT 1 FROM json_each(tests.document,'$.entries') AS e
      WHERE json_extract(e.value,'$.productId') = ?)`,
    )
    .all(productId)
    .map((row) => storedTest(row.document, products))
}

function saveTest(db: DatabaseSync, test: TasteTest) {
  db.prepare('UPDATE tests SET document = ? WHERE id = ?').run(JSON.stringify(test), test.id)
}

// Moves every soda from one product to another and deletes the first.
function merge(db: DatabaseSync, from: Product, into: Product) {
  const tests = testsUsing(db, from.id)
  // Its photos go along; one the other product already has is kept once.
  db.prepare('UPDATE OR IGNORE product_photos SET productId = ? WHERE productId = ?').run(
    into.id,
    from.id,
  )
  for (const test of tests) {
    for (const entry of test.entries) if (entry.productId === from.id) linkEntry(entry, into)
    saveTest(db, test)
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
    requireValue(product, 404, 'Fant ikke brusen. Last siden på nytt.')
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
        'Fant ikke bildet. Last siden på nytt.',
      )
      unpoint(db, id, photoId)
      return { id, removedPhoto: photoId }
    }
    if (data.remove === true) {
      const uses = useCount(db, id)
      requireValue(
        !uses,
        409,
        `${productLabel(product)} er i ${uses === 1 ? 'én luke' : uses + ' luker'} og kan ikke slettes.`,
      )
      db.prepare('DELETE FROM products WHERE id = ?').run(id)
      return { id, removed: true }
    }
    const saved = changeProduct(db, product, {
      brand: productField(data.brand, 'merke'),
      name: productField(data.name, 'navnet på brusen'),
      color: field(data.color, 'farge', 80, true),
      sugar: field(data.sugar, 'sukker', 80, true),
      container: field(data.container, 'emballasje', 80, true),
    })
    return { id: saved.id, merged: saved.id !== id, label: productLabel(saved) }
  })
}

// Moves the sodas in `tests` from one product to another and leaves every other calendar as it was. A
// product made for this takes a copy of all the photos, each still tied to the soda it came from. One that
// existed gets only those from `tests`, since other calendars show its photos too.
function moveSodas(db: DatabaseSync, tests: TasteTest[], from: Product, values: Omit<Product, 'id'>) {
  const known = new Set(catalog(db).keys())
  const into = findOrCreateProduct(db, values)
  db.prepare(
    `INSERT OR IGNORE INTO product_photos (productId, id, jpeg, date, testId, entryId)
    SELECT ?, id, jpeg, date, testId, entryId FROM product_photos
    WHERE productId = ? AND (? OR testId IN (SELECT value FROM json_each(?))) ORDER BY rowid`,
  ).run(into.id, from.id, known.has(into.id) ? 0 : 1, JSON.stringify(tests.map((t) => t.id)))
  for (const test of tests) {
    for (const entry of test.entries) {
      if (entry.productId !== from.id) continue
      linkEntry(entry, into)
      placePhoto(db, test.id, entry)
    }
    saveTest(db, test)
  }
  // The old product goes when nothing uses it, unless it holds a photo the new one did not get.
  if (!useCount(db, from.id))
    db.prepare(
      `DELETE FROM products WHERE id = ? AND NOT EXISTS (SELECT 1 FROM product_photos AS old
      WHERE old.productId = products.id AND old.id NOT IN (SELECT id FROM product_photos WHERE productId = ?))`,
    ).run(from.id, into.id)
}

// Corrects the soda behind a door: brand, name, colour, sugar and container for every soda with the same
// product, and the door's own photo. Left-out fields stay as they are, and points and photos stay with
// the soda. Administrators correct the product everywhere; a test leader only in their own calendars.
export function correctSoda(db: DatabaseSync, user: User, testId: string, data: Body) {
  return transaction(db, () => {
    const test = readTest(db, user, testId)
    requireValue(
      canManage(user, test),
      403,
      'Bare testlederen eller en administrator kan endre kalenderen.',
    )
    const id = field(data.id, 'brus-ID', 80)
    const entry = test.entries.find((e) => e.id === id)
    const product = entry?.productId ? catalog(db).get(entry.productId) : undefined
    requireValue(entry && product, 404, 'Fant ikke brusen. Last siden på nytt.')
    const own = (input: unknown, current: string, label: string) =>
      input === undefined ? current : field(input, label, 80, true)
    const values = {
      brand: data.brand === undefined ? product.brand : productField(data.brand, 'merke'),
      name:
        data.productName === undefined
          ? product.name
          : productField(data.productName, 'navnet på brusen'),
      color: own(data.color, product.color, 'farge'),
      sugar: own(data.sugar, product.sugar, 'sukker'),
      container: own(data.container, product.container, 'emballasje'),
    }
    const using = testsUsing(db, product.id)
    const tests = using.filter((t) => canManage(user, t))
    const key = productKey(values)
    const respelled = key === productKey(product)
    const changed = (Object.keys(values) as (keyof typeof values)[]).some(
      (name) => values[name] !== product[name],
    )
    if (changed) {
      const alone = tests.length === using.length
      const taken = [...catalog(db).values()].some((p) => p.id !== product.id && productKey(p) === key)
      // Upper and lower case do not make another product, so there is none to move to.
      requireValue(
        user.role === 'admin' || alone || !respelled,
        409,
        'Bare en administrator kan endre små og store bokstaver i denne brusen.',
      )
      if (user.role === 'admin' || (alone && !taken)) changeProduct(db, product, values)
      else moveSodas(db, tests, product, values)
    }
    if (!changed && data.photo === undefined) return { id, tests: [] }

    if (data.photo !== undefined) {
      const saved = readTest(db, user, testId)
      const soda = saved.entries.find((e) => e.id === id)!
      if (data.photo === null) delete soda.photoId
      else {
        const photo = decodePhoto(data.photo)
        addProductPhoto(db, soda.productId!, photo, soda.date, { testId, entryId: id })
        soda.photoId = photo.id
      }
      saveTest(db, saved)
    }
    const { name } = readTest(db, user, testId).entries.find((e) => e.id === id)!
    for (const { id: changedId } of changed ? tests : [test]) {
      const saved = readTest(db, user, changedId)
      record(saved, `${user.name} rettet ${name}.`)
      saveTest(db, saved)
    }
    return { id, tests: changed ? tests.map((t) => t.id) : [testId] }
  })
}

// Gives every product of one brand the new brand name. Products that then equal another are merged.
export function renameBrand(db: DatabaseSync, data: Body) {
  return transaction(db, () => {
    const from = field(data.from, 'merke', 80)
    const to = productField(data.to, 'nytt navn på merket')
    const products = [...catalog(db).values()].filter((product) => sameText(product.brand, from))
    requireValue(products.length, 404, 'Fant ikke merket. Last siden på nytt.')
    let merged = 0
    for (const product of products) {
      const saved = changeProduct(db, product, { ...product, brand: to })
      if (saved.id !== product.id) merged++
    }
    return { products: products.length, merged }
  })
}

// Saves the lists of colours, sugar values and containers. A row with `from`, its name before, takes every
// product with that value along to the new name. Products that then equal another are merged.
export function saveOptions(db: DatabaseSync, data: Body) {
  transaction(db, () => {
    saveSodaOptions(db, data)
    const fold = (text: string) => text.trim().toLocaleLowerCase('nb')
    const renames = (rows: unknown) => {
      const names = new Map<string, string>()
      for (const row of rows as Body[]) {
        if (row.from == null) continue
        const from = fold(field(row.from, 'tidligere navn', 80))
        requireValue(!names.has(from), 400, 'To valg kan ikke ha samme tidligere navn.')
        names.set(from, String(row.name).trim())
      }
      return (value: string) => names.get(fold(value)) ?? value
    }
    const [color, sugar, container] = [data.colors, data.sugars, data.containers].map(renames)
    const update = db.prepare('UPDATE products SET color=?, sugar=?, container=? WHERE id=?')
    // All products first and merging after, so two values can trade names.
    let renamed = false
    for (const p of catalog(db).values()) {
      const next = [color(p.color), sugar(p.sugar), container(p.container)]
      if (isDeepStrictEqual(next, [p.color, p.sugar, p.container])) continue
      update.run(...next, p.id)
      renamed = true
    }
    if (!renamed) return
    for (const [first, ...rest] of byProduct([...catalog(db).values()]).values())
      for (const twin of rest) merge(db, twin, first)
  })
}
