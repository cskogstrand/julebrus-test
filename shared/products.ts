import type { Product } from './types.ts'

export const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
const fold = (text: string) => tidy(text).toLocaleLowerCase('nb')

// Two products are the same when all five values match, whatever their case.
export const productKey = (p: Omit<Product, 'id'>) =>
  [p.brand, p.name, p.color, p.sugar, p.container].map(fold).join('\n')

// The items of each product, so a calendar can flag a soda that is in it more than once.
export function byProduct<T extends Omit<Product, 'id'>>(items: T[]) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = productKey(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return groups
}

export const sameText =(a: string, b: string) => fold(a) === fold(b)

// Splits a free-text soda name into brand and name: "A - B", "A; B" or a tab first, then the longest
// known brand the text starts with, then everything before the first "jule…" word.
export function splitSodaName(
  text: string,
  brands: string[] = [],
): { brand: string; name: string } {
  const clean = tidy(text.replace(/\s*\([^()]*\)\s*$/, ''))
  if (!clean) return { brand: '', name: '' }
  const done = (brand: string, name: string) => {
    const rest = tidy(name).slice(0, 80) || 'Julebrus'
    return {
      brand: tidy(brand).slice(0, 80),
      name: rest[0].toLocaleUpperCase('nb') + rest.slice(1),
    }
  }
  const parts = /^(.+?)(?:\s+[-–]\s+|\s*;\s*|\t)(.+)$/.exec(text.includes('\t') ? text : clean)
  if (parts && tidy(parts[1]) && tidy(parts[2])) {
    return done(parts[1], tidy(parts[2].replace(/\s*\([^()]*\)\s*$/, '')))
  }
  const lower = clean.toLocaleLowerCase('nb')
  const known = brands
    .map(tidy)
    .filter((brand) => {
      const start = brand.toLocaleLowerCase('nb')
      return start && (lower === start || lower.startsWith(start + ' '))
    })
    .sort((a, b) => b.length - a.length)[0]
  if (known) return done(known, clean.slice(known.length))
  const words = clean.split(' ')
  const jule = words.findIndex((word, i) => i > 0 && /^jule/i.test(word))
  if (jule > 0) return done(words.slice(0, jule).join(' '), words.slice(jule).join(' '))
  return done(words[0], words.slice(1).join(' '))
}

// "Ringnes" and "Julebrus" as the soda's full name.
export const productLabel = (p: Pick<Product, 'brand' | 'name'>) => p.brand + ' ' + p.name

// Letters and digits alone, without accents: "Klokk & Co." and "klokk co" are the same.
const bare = (text: string) =>
  fold(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')

// How many letters to add, remove or change to turn one text into the other.
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

// Known brands that look like the text, so one brand is not added twice with different spellings: one
// that starts with the other, or a typo per four letters apart. A brand spelled exactly as typed is left out.
export function similarBrands(text: string, brands: string[], limit = 5) {
  const typed = bare(text)
  if (typed.length < 2) return []
  return brands
    .filter((brand) => {
      if (tidy(brand) === tidy(text)) return false
      const known = bare(brand)
      return (
        known.startsWith(typed) ||
        (known.length >= 3 && typed.startsWith(known)) ||
        distance(known, typed) <= Math.floor(Math.max(known.length, typed.length) / 4)
      )
    })
    .slice(0, limit)
}

// Brands in nb order, each spelled as its first product has it.
export function brandsOf(products: Pick<Product, 'brand'>[]) {
  const seen = new Map<string, string>()
  for (const { brand } of products) if (!seen.has(fold(brand))) seen.set(fold(brand), tidy(brand))
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'nb'))
}
