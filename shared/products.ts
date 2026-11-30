import type { Product } from './types.ts'

export const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
const fold = (text: string) => tidy(text).toLocaleLowerCase('nb')

// Two products are the same when all five values match, whatever their case.
export const productKey = (p: Omit<Product, 'id'>) =>
  [p.brand, p.name, p.color, p.sugar, p.container].map(fold).join('\n')

export const sameText = (a: string, b: string) => fold(a) === fold(b)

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

// Brands in nb order, each spelled as its first product has it.
export function brandsOf(products: Pick<Product, 'brand'>[]) {
  const seen = new Map<string, string>()
  for (const { brand } of products) if (!seen.has(fold(brand))) seen.set(fold(brand), tidy(brand))
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'nb'))
}
