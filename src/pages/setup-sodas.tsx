import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  CornerDownRight,
  Rows3,
  GripVertical,
  List,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react'
import type { Entry, TasteTest } from '../../shared/types'
import { brandsOf, sameText, splitSodaName, tidy } from '../../shared/products'
import { post } from '../api'
import { count, dateLabel, longDate } from '../format'
import { addDays, doorNumber, isSugarFree, links, listed, ribbon } from '../model'
import type { TestPageProps } from '../model'
import { Bottle, Button, Dialog, DoorTab, Drop, Field, cls, useRequest } from '../ui'
import { PhotoCell, Webcam } from './setup-photo'

const fieldKeys = ['brand', 'productName', 'date', 'bonus', 'color', 'sugar', 'container'] as const
type Fields = Pick<Entry, 'date' | 'bonus' | 'color' | 'sugar' | 'container'> & {
  brand: string
  productName: string
}
type Photo = string | null

interface Row extends Fields {
  // The entry id, or a temporary key for a soda that is not saved yet.
  key: string
  id?: string
  photoId?: string
  // The saved soda's product, which keeps its photos.
  productId?: string
  // Unsaved photo choice: a new JPEG, or null to remove the saved one.
  photo?: Photo
}

// Unsaved edits, kept apart from the server's entries so a refresh of the state never wipes them.
interface Draft {
  changed: Record<string, Partial<Fields>>
  added: (Fields & { key: string })[]
  removed: string[]
  photos: Record<string, Photo>
}
const noDraft: Draft = { changed: {}, added: [], removed: [], photos: {} }

interface Slot {
  date: string
  door: number
  main?: Row
  bonus: Row[]
}

const fieldsOf = ({
  brand,
  productName,
  date,
  bonus,
  color,
  sugar,
  container,
}: Fields): Fields => ({
  brand,
  productName,
  date,
  bonus,
  color,
  sugar,
  container,
})

// A saved soda as table fields. One that is not linked to a product yet gets its name split.
function savedFields(entry: Entry, brands: string[]): Fields {
  const split =
    entry.brand && entry.productName
      ? { brand: entry.brand, name: entry.productName }
      : splitSodaName(entry.name, brands)
  return fieldsOf({ ...entry, brand: split.brand, productName: split.name })
}

// Without repeats, whatever their case, in nb order.
const distinct = (values: string[]) => brandsOf(values.map((brand) => ({ brand })))
const label = (row: Fields) => tidy(row.brand + ' ' + row.productName)
const named = (row: Fields) => !!(row.brand.trim() || row.productName.trim())
const complete = (row: Fields) => !!(row.brand.trim() && row.productName.trim())

function rowsOf(test: TasteTest, draft: Draft, brands: string[]): Row[] {
  const rows: Row[] = [
    ...test.entries
      .filter((entry) => !draft.removed.includes(entry.id))
      .map((entry) => ({
        ...savedFields(entry, brands),
        ...draft.changed[entry.id],
        key: entry.id,
        id: entry.id,
        photoId: entry.photoId,
        productId: entry.productId,
      })),
    ...draft.added,
  ]
  return rows.map((row) =>
    row.key in draft.photos ? { ...row, photo: draft.photos[row.key] } : row,
  )
}

// The smallest draft that turns the server's entries into these rows.
function draftOf(test: TasteTest, rows: Row[], brands: string[]): Draft {
  const draft: Draft = { changed: {}, added: [], removed: [], photos: {} }
  const kept = new Set<string>()
  for (const row of rows) {
    const entry = test.entries.find((e) => e.id === row.id)
    if (!entry) {
      draft.added.push({ ...fieldsOf(row), key: row.key })
      if (row.photo) draft.photos[row.key] = row.photo
      continue
    }
    kept.add(entry.id)
    const saved = savedFields(entry, brands)
    const differs = fieldKeys.filter((key) => row[key] !== saved[key])
    if (differs.length)
      draft.changed[entry.id] = Object.fromEntries(differs.map((key) => [key, row[key]]))
    if (row.photo !== undefined && (row.photo || entry.photoId)) draft.photos[entry.id] = row.photo
  }
  draft.removed = test.entries.filter((entry) => !kept.has(entry.id)).map((entry) => entry.id)
  return draft
}

// How many sodas have something unsaved. A new row counts once it has a brand or a name.
function unsavedCount(draft: Draft) {
  const keys = new Set([...Object.keys(draft.changed), ...draft.removed])
  for (const row of draft.added) if (named(row)) keys.add(row.key)
  for (const key of Object.keys(draft.photos))
    if (!draft.added.some((row) => row.key === key)) keys.add(key)
  return keys.size
}

const changes = (n: number) => (n === 1 ? '1 ulagret endring' : n + ' ulagrede endringer')

// One of the admin's lists as a select. A soda whose stored value has left the list keeps it as an extra
// choice until another one is picked.
export function Choice({
  list,
  value,
  onChange,
  ...rest
}: {
  list: { name: string }[]
  value: string
  onChange: (value: string) => void
  id?: string
  'aria-label'?: string
}) {
  const known = listed(list, value)?.name
  const unlisted = value && !known ? value + ' (ikke i listen)' : undefined
  return (
    <select
      {...rest}
      value={known ?? value}
      title={unlisted}
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      <option value="">Ukjent</option>
      {list.map(({ name }) => (
        <option key={name}>{name}</option>
      ))}
      {unlisted && <option value={value}>{unlisted}</option>}
    </select>
  )
}

const addChoice = '\u0000add'

// A product variant as one select value: name, colour, sugar and container.
const sep = '\u0001'
type Variant = Pick<Fields, 'productName' | 'color' | 'sugar' | 'container'>
const variantKey = (v: Variant) => [v.productName, v.color, v.sugar, v.container].join(sep)
function variantOf(key: string): Variant {
  const [productName = '', color = '', sugar = '', container = ''] = key.split(sep)
  return { productName, color, sugar, container }
}
// "Julebrus – Rød, med sukker, Glassflaske": sodas with the same name differ only in these.
function variantLabel(key: string) {
  const v = variantOf(key)
  const sugar = v.sugar && (isSugarFree(v.sugar) ? 'sukkerfri' : 'med sukker')
  return [v.productName, [v.color || 'ukjent farge', sugar, v.container].filter(Boolean).join(', ')].join(' – ')
}

// A list to choose from, with a last choice that swaps the list for a text input. The input comes with
// a button back to the list.
function Pick({
  id,
  value,
  options,
  empty,
  add,
  typing,
  first,
  disabled,
  invalid,
  note,
  label,
  current,
  labelOf,
  onChange,
  onTyping,
  onKeyDown,
  onPaste,
}: {
  id: string
  // The text in the input.
  value: string
  // The chosen option, when it is not the text itself.
  current?: string
  labelOf?: (option: string) => string
  options: string[]
  // The list's first choice, for no value.
  empty: string
  // "Nytt merke": the last choice in the list, and the placeholder of the input.
  add: string
  typing: boolean
  // The row's first control, where Enter and ?dato= land.
  first?: boolean
  disabled?: boolean
  invalid?: boolean
  // The id of the row's message about a missing value.
  note?: string
  label: string
  onChange: (value: string) => void
  onTyping: (typing: boolean, known?: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onPaste: (event: ClipboardEvent<HTMLElement>) => void
}) {
  const known = options.find((option) => sameText(option, current ?? value))
  const shared = {
    id,
    disabled,
    'aria-label': label,
    'aria-invalid': invalid || undefined,
    'aria-describedby': (invalid && note) || undefined,
    'data-name': first || undefined,
    'data-product': first ? undefined : true,
    onKeyDown,
    onPaste,
  }
  if (!disabled && (typing || (value && !known) || !options.length))
    return (
      <div className="pick">
        <input
          {...shared}
          value={value}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="next"
          placeholder={add}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        {options.length > 0 && (
          <button
            type="button"
            className="row-action"
            aria-label={'Velg fra listen: ' + label}
            title="Velg fra listen"
            onClick={() => onTyping(false, known)}
          >
            <List size={16} aria-hidden="true" />
            <span>Velg fra listen</span>
          </button>
        )}
      </div>
    )
  return (
    <div className="pick">
      <select
        {...shared}
        value={known ?? ''}
        onChange={(event) => {
          const choice = event.currentTarget.value
          if (choice === addChoice) onTyping(true)
          else onChange(choice)
        }}
      >
        <option value="">{empty}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {labelOf ? labelOf(option) : option}
          </option>
        ))}
        {!disabled && <option value={addChoice}>{add} …</option>}
      </select>
    </div>
  )
}

// One soda per line. Tab-separated columns are Merke, Navn, Farge, Sukker and Emballasje, as copied
// from a spreadsheet; other lines are split into brand and name.
function parseLine(
  line: string,
  brands: string[],
  options: TestPageProps['state']['options'],
): Partial<Fields> {
  const cells = line.split('\t').map(tidy)
  if (cells.length < 2) {
    const { brand, name } = splitSodaName(line, brands)
    return { brand, productName: name }
  }
  const [brand, productName, color = '', sugar = '', container = ''] = cells
  const pick = (list: { name: string }[], value: string) => listed(list, value)?.name ?? ''
  return {
    brand: brand.slice(0, 80),
    productName: productName.slice(0, 80),
    color: pick(options.colors, color),
    sugar: pick(options.sugars, sugar),
    container: pick(options.containers, container),
  }
}

function PasteList({
  free,
  onAdd,
  onClose,
}: {
  free: number
  onAdd: (text: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault()
        onAdd(text)
      }}
    >
      <Field
        label="Én brus per linje"
        hint={
          free
            ? `Brusene legges på de ledige lukene i rekkefølge, fra den første. ${count(free, 'luke er ledig', 'luker er ledige')}. Fra et regneark kan du lime inn kolonnene Merke, Navn, Farge, Sukker og Emballasje direkte.`
            : 'Alle lukene har en brus. Fjern en brus for å få plass til flere.'
        }
      >
        <textarea
          autoFocus
          rows={6}
          value={text}
          placeholder={'Ringnes Julebrus\nHansa Julebrus\nAass Julebrus'}
          onChange={(event) => setText(event.currentTarget.value)}
        />
      </Field>
      <div className="row">
        <Button type="submit" disabled={!text.trim() || !free}>
          Legg inn i kalenderen
        </Button>
        <Button variant="quiet" onClick={onClose}>
          Avbryt
        </Button>
      </div>
    </form>
  )
}

export function Sodas({
  p,
  active,
  onUnsaved,
}: {
  p: TestPageProps
  active: boolean
  onUnsaved: (count: number) => void
}) {
  const { test, guardLeave } = p
  const { colors, sugars, containers } = p.state.options
  const products = p.state.products
  const brands = brandsOf(products)
  // How many sodas in the calendars use each product.
  const uses = new Map<string, number>()
  for (const entry of p.tests.flatMap((t) => t.entries))
    if (entry.productId) uses.set(entry.productId, (uses.get(entry.productId) ?? 0) + 1)
  const uid = useId()
  const root = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState(noDraft)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [message, setMessage] = useState('')
  const [pasting, setPasting] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [camera, setCamera] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ from: string; over?: string } | null>(null)
  // Brand and name controls showing the text input instead of the list, as "<row key>:brand" or ":name".
  const [typing, setTyping] = useState<ReadonlySet<string>>(new Set())
  // Set by a save that was stopped by rows with only a brand or only a name.
  const [checked, setChecked] = useState(false)
  const request = useRequest()
  const serial = useRef(0)
  // Selectors to try, in order, for where focus goes after the next render.
  const focusNext = useRef<string[] | null>(null)
  const dragFrom = useRef<string | null>(null)
  const blockedDoor = useRef<number | null>(null)

  const rows = rowsOf(test, draft, brands)
  const unsaved = unsavedCount(draft)
  const scoreCount = new Map<string, number>()
  for (const score of test.scores)
    scoreCount.set(score.entryId, (scoreCount.get(score.entryId) ?? 0) + 1)
  // A soda that has scores stays on its date.
  const locked = (row?: Row) => !!row?.id && scoreCount.has(row.id)

  const slots: Slot[] = []
  for (let date = test.startDate; date <= test.endDate; date = addDays(date, 1))
    slots.push({
      date,
      door: doorNumber(test, date),
      main: rows.find((row) => row.date === date && !row.bonus),
      bonus: rows.filter((row) => row.date === date && row.bonus),
    })
  const isFree = (slot: Slot) => !slot.main || (!named(slot.main) && !locked(slot.main))
  const free = slots.filter(isFree)
  const filled = slots.length - free.length
  const bonusCount = rows.filter((row) => row.bonus && named(row)).length
  const index = (date: string) => slots.findIndex((slot) => slot.date === date)
  const when = (date: string) =>
    date === p.today
      ? 'i dag ' + dateLabel(date)
      : dateLabel(date, { weekday: 'short', day: 'numeric', month: 'short' })

  useEffect(() => {
    onUnsaved(unsaved)
    guardLeave(
      unsaved
        ? `Du har ${changes(unsaved)} i brustabellen. ${unsaved === 1 ? 'Den' : 'De'} går tapt hvis du forlater siden uten å lagre.`
        : null,
    )
  }, [unsaved, guardLeave, onUnsaved])

  useLayoutEffect(() => {
    const selectors = focusNext.current
    if (!selectors) return
    focusNext.current = null
    for (const selector of selectors) {
      const element = root.current?.querySelector<HTMLElement>(selector)
      element?.focus()
      if (element && document.activeElement === element) break
    }
  })

  // ?dato= edits that date's sodas alone, with their details open, until "Rediger alle" drops it.
  const wanted = p.route.query.dato
  const only = slots.find((slot) => slot.date === wanted)
  const shown = only ? [only] : slots
  const follow = (date: string) => only && p.go(links.setup(test.id, 'bruser', date), true)
  useEffect(() => {
    if (!active || !wanted) return
    expand(wanted, ...rows.filter((row) => row.date === wanted && row.bonus).map((row) => row.key))
    focusNext.current = [`tr[data-date="${CSS.escape(wanted)}"] [data-name]`]
  }, [active, wanted])

  useEffect(() => {
    if (!request.error) return
    alert.current?.scrollIntoView({ block: 'center' })
    alert.current?.focus({ preventScroll: true })
  }, [request.error])

  // Rows are opened by date, bonus sodas by their key, so a date stays open while its soda is created.
  const openKey = (slot: Slot, row: Row | undefined, bonus: boolean) => (bonus && row ? row.key : slot.date)
  const expand = (...keys: string[]) => setOpen((current) => new Set([...current, ...keys]))

  function edit(change: (rows: Row[]) => Row[]) {
    if (request.busy) return
    setDraft((current) => draftOf(test, change(rowsOf(test, current, brands)), brands))
  }
  const update = (key: string, patch: Partial<Row>) =>
    edit((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const newRow = (date: string, bonus = false): Row => ({
    key: 'ny-' + ++serial.current,
    brand: '',
    productName: '',
    date,
    bonus,
    color: '',
    sugar: '',
    container: '',
  })

  // The brands, and a brand's names, from the catalog and the other rows of the table.
  const others = (key?: string) => rows.filter((row) => row.key !== key)
  const brandOptions = (key?: string) =>
    brandsOf([...products, ...others(key).filter((row) => row.brand.trim())])
  const nameOptions = (brand: string, key?: string) =>
    distinct(
      [...products, ...others(key).map((row) => ({ brand: row.brand, name: row.productName }))]
        .filter((item) => item.name.trim() && sameText(item.brand, brand))
        .map((item) => item.name),
    )

  // Every variant of the brand's names, the row's own included, so the select can always show it.
  function variantOptions(row: Row) {
    const items = [
      ...products.map((item) => ({ ...item, productName: item.name })),
      ...others(row.key),
      row,
    ]
    const seen = new Map<string, string>()
    for (const item of items) {
      if (!item.productName.trim() || !sameText(item.brand, row.brand)) continue
      const key = variantKey(item)
      seen.set(key.toLocaleLowerCase('nb'), seen.get(key.toLocaleLowerCase('nb')) ?? key)
    }
    return [...seen.values()].sort((a, b) => variantLabel(a).localeCompare(variantLabel(b), 'nb'))
  }

  // A new brand and name start from the variant most sodas of that product have.
  function prefill<T extends Fields>(row: T): T {
    if (!complete(row) || row.color || row.sugar || row.container) return row
    const best = products
      .filter((item) => sameText(item.brand, row.brand) && sameText(item.name, row.productName))
      .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0))[0]
    return best ? { ...row, color: best.color, sugar: best.sugar, container: best.container } : row
  }

  function rename(date: string, row: Row | undefined, patch: Partial<Fields>) {
    if (!row) {
      if (!patch.brand && !patch.productName) return
      const created = prefill({ ...newRow(date), ...patch })
      edit((list) => [...list, created])
      return
    }
    const next = { ...row, ...patch }
    // A name picked from the old brand's list does not belong to the new brand.
    if (
      patch.brand !== undefined &&
      nameOptions(row.brand, row.key).some((name) => sameText(name, row.productName)) &&
      !nameOptions(patch.brand, row.key).some((name) => sameText(name, row.productName))
    )
      next.productName = ''
    // An unsaved soda with nothing left in it is an empty date again.
    const blank =
      !named(next) &&
      !row.id &&
      !row.bonus &&
      !row.color &&
      !row.sugar &&
      !row.container &&
      !row.photo
    if (blank) edit((list) => list.filter((other) => other.key !== row.key))
    else update(row.key, prefill(next))
  }

  function type(key: string, on: boolean) {
    setTyping((current) => {
      const next = new Set(current)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
  }

  // Puts one soda per line on `at` (when given) and then on the free dates that follow.
  function fill(text: string, at?: { date: string; key?: string }) {
    const lines = text
      .split(/\r\n|\r|\n/)
      .filter((line) => line.trim())
      .map((line) => parseLine(line, brands, p.state.options))
    const targets = [
      ...(at ? [at] : []),
      ...free.filter((slot) => !at || slot.date > at.date).map((slot) => ({ date: slot.date })),
    ].slice(0, lines.length)
    if (!targets.length) return
    const created = targets.map((target, i) => prefill({ ...newRow(target.date), ...lines[i] }))
    const keep = (row: Row, line: Partial<Fields>) =>
      prefill({
        ...row,
        ...Object.fromEntries(Object.entries(line).filter(([, value]) => value)),
        brand: line.brand ?? '',
        productName: line.productName ?? '',
      })
    edit((list) => {
      let next = list
      targets.forEach((target: { date: string; key?: string }, i) => {
        if (target.key) {
          next = next.map((row) => (row.key === target.key ? keep(row, lines[i]) : row))
        } else {
          next = next.filter((row) => row.bonus || row.date !== target.date)
          next.push(created[i])
        }
      })
      return next
    })
    const left = lines.length - targets.length
    setMessage(
      `${count(targets.length, 'brus', 'bruser')} lagt inn.` +
        (left ? ` ${left} fikk ikke plass: kalenderen har ikke flere ledige datoer.` : ''),
    )
    return targets[0].date
  }

  function paste(event: ClipboardEvent<HTMLElement>, date: string, row?: Row) {
    const text = event.clipboardData.getData('text')
    if (!/[\r\n\t]/.test(text.trim())) return
    event.preventDefault()
    fill(text, { date, key: row?.key })
  }

  function nextName(event: KeyboardEvent<HTMLElement>, date: string) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    const next = shown.find((slot) => slot.date > date)
    if (!next) return
    expand(next.date)
    focusNext.current = [`tr[data-date="${next.date}"] [data-name]`]
  }

  // The nearest date in that direction whose soda is not locked.
  function reach(date: string, step: 1 | -1) {
    for (let i = index(date) + step; slots[i]; i += step)
      if (!locked(slots[i].main)) return slots[i]
  }

  function swap(from: Slot, to: Slot) {
    setOpen((current) => {
      const next = new Set(current)
      const [a, b] = [current.has(from.date), current.has(to.date)]
      for (const [date, on] of [[to.date, a], [from.date, b]] as const)
        if (on) next.add(date)
        else next.delete(date)
      return next
    })
    edit((list) =>
      list.map((row) =>
        row.bonus
          ? row
          : row.date === from.date
            ? { ...row, date: to.date }
            : row.date === to.date
              ? { ...row, date: from.date }
              : row,
      ),
    )
    const other = to.main && label(to.main)
    return (
      `${(from.main && label(from.main)) || 'Brusen'} flyttet til luke ${to.door}, ${longDate(to.date)}.` +
      (other ? ` ${other} flyttet til luke ${from.door}.` : '')
    )
  }

  function move(from: Slot, step: 1 | -1) {
    const to = reach(from.date, step)
    if (!from.main || !to) return
    const skipped = Math.abs(index(to.date) - index(from.date)) - 1
    setMessage(
      swap(from, to) +
        (skipped
          ? ` Hoppet over ${skipped === 1 ? 'én luke som er låst' : skipped + ' luker som er låst'}.`
          : ''),
    )
    follow(to.date)
    const target = `tr[data-date="${to.date}"] `
    focusNext.current = [
      `${target}[data-move="${step}"]:enabled`,
      `${target}[data-move]:enabled`,
      `${target}[data-name]`,
      `${target}.sum`,
    ]
  }

  function drop(to: Slot) {
    const from = slots[index(dragFrom.current ?? '')]
    if (from?.main && from !== to && !locked(to.main)) setMessage(swap(from, to))
    // The handle may be gone after the swap, and then no dragend arrives.
    blockedDoor.current = null
    endDrag()
  }

  function endDrag() {
    if (blockedDoor.current != null)
      setMessage(
        `Luke ${blockedDoor.current} har poeng og er låst til datoen. Brusen ble ikke flyttet.`,
      )
    dragFrom.current = blockedDoor.current = null
    setDrag(null)
  }

  function addBonus(date: string) {
    const row = newRow(date, true)
    edit((list) => [...list, row])
    expand(row.key)
    focusNext.current = [`tr[data-row="${row.key}"] [data-name]`]
  }

  function remove(row: Row, door: number) {
    edit((list) => list.filter((other) => other.key !== row.key))
    if (camera === row.key) setCamera(null)
    setMessage(`${label(row) || (row.bonus ? 'Bonusbrusen' : 'Brusen')} fjernet fra luke ${door}.`)
    focusNext.current = [`tr[data-date="${row.date}"] [data-name]`, `tr[data-date="${row.date}"] .sum`]
  }

  function discard() {
    setDraft(noDraft)
    setMessage('')
    setCamera(null)
    setTyping(new Set())
    setChecked(false)
    setDiscarding(false)
    request.setError('')
    p.notify('Endringene er forkastet.')
    focusNext.current = ['h2']
  }

  function save() {
    const half = rows.find((row) => named(row) && !complete(row))
    const nameless = rows.find((row) => locked(row) && !named(row))
    setChecked(!!half)
    const bad = half ?? nameless
    if (bad) expand(bad.bonus ? bad.key : bad.date)
    if (half) {
      request.setError(
        `Brusen i luke ${doorNumber(test, half.date)} mangler ${half.brand.trim() ? 'navn' : 'merke'}. Velg begge, eller tøm raden.`,
      )
      return
    }
    if (nameless) {
      request.setError(
        `Brusen i luke ${doorNumber(test, nameless.date)} har poeng og kan ikke stå uten merke og navn. Velg dem igjen.`,
      )
      return
    }
    const path = 'tests/' + encodeURIComponent(test.id)
    void request.run(async () => {
      const list = rows.filter(complete)
      const entries = list.map((row) => {
        const brand = tidy(row.brand)
        const productName = tidy(row.productName)
        return { ...fieldsOf(row), brand, productName, id: row.id, name: brand + ' ' + productName }
      })
      const { ids } = await post<{ ids: string[] }>(path + '/calendar', { entries }).catch(
        (cause: Error) => {
          throw new Error(
            cause.message + ' Ingenting ble lagret, og endringene dine står fortsatt i tabellen.',
          )
        },
      )
      // The calendar is saved. Photos go one by one; the ones that fail stay unsaved for a new try.
      const photos: Draft['photos'] = {}
      const failed: string[] = []
      let reason = ''
      for (const [i, row] of list.entries()) {
        if (row.photo === undefined) continue
        try {
          await post(path + '/entries', { ...entries[i], id: ids[i], photo: row.photo })
        } catch (cause) {
          photos[ids[i]] = row.photo
          failed.push(`«${entries[i].name}»`)
          reason = cause instanceof Error ? cause.message : ''
        }
      }
      await p.reload()
      setDraft({ ...noDraft, photos })
      setCamera(null)
      setTyping(new Set())
      setMessage('')
      if (failed.length)
        throw new Error(
          `Kalenderen er lagret, men bildet av ${failed.join(', ')} ble ikke lastet opp. ${reason} Trykk «Lagre endringer» for å prøve igjen.`,
        )
      p.notify(unsaved === 1 ? 'Endringen er lagret.' : unsaved + ' endringer er lagret.')
      heading.current?.focus({ preventScroll: true })
    })
  }

  // The selector of a row, ready for a control inside it.
  const place = (slot: Slot, row: Row | undefined, bonus: boolean) =>
    bonus && row ? `tr[data-row="${row.key}"] ` : `tr[data-date="${slot.date}"] `

  function line(slot: Slot, row: Row | undefined, bonus: boolean) {
    const fixed = locked(row)
    const name = row && label(row)
    // A save was stopped because this row has only a brand or only a name.
    const half = checked && !!row && named(row) && !complete(row)
    const where = `luke ${slot.door}, ${when(slot.date)}`
    const about = name ? `${name}, ${where}` : where
    const id = uid + (row && bonus ? row.key : slot.date)
    const key = openKey(slot, row, bonus)
    const isOpen = open.has(key)
    const n = test.participants.length
    const scores = (row?.id && scoreCount.get(row.id)) || 0
    const today = slot.date === p.today
    return (
      <Fragment key={row && bonus ? row.key : slot.date}>
        <tr
          className={cls(
            'soda-row',
            !row && 'vacant',
            bonus && 'bonus',
            isOpen && 'open',
            !bonus && drag?.over === slot.date && 'drop',
            !bonus && drag?.from === slot.date && 'dragging',
          )}
          {...(bonus ? { 'data-row': row!.key } : { 'data-date': slot.date })}
          onDragOver={(event) => {
            const from = dragFrom.current
            if (!from) return
            // A soda can be dropped on another date's row, unless the soda there is locked.
            const target = !bonus && !fixed && from !== slot.date
            blockedDoor.current = !bonus && fixed ? slot.door : null
            const over = target ? slot.date : undefined
            if (drag?.over !== over) setDrag({ from, over })
            if (!target) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
          }}
          onDrop={(event) => {
            if (!dragFrom.current || bonus) return
            event.preventDefault()
            drop(slot)
          }}
        >
          <td className="c-sum">
            <button
              type="button"
              className="sum"
              aria-expanded={isOpen}
              onClick={() =>
                setOpen((current) => {
                  const next = new Set(current)
                  if (!next.delete(key)) next.add(key)
                  return next
                })
              }
            >
              {bonus ? (
                <CornerDownRight className="bonus-mark" size={16} aria-hidden="true" />
              ) : (
                <DoorTab n={slot.door} />
              )}
              {row?.photo ? (
                <img className="bottle bottle-s" src={row.photo} alt="" />
              ) : (
                <Bottle
                  entry={{
                    color: row?.color ?? '',
                    container: row?.container,
                    photoId: row?.photo === null ? undefined : row?.photoId,
                    productId: row?.productId,
                  }}
                  testId={test.id}
                  size="s"
                />
              )}
              <span className="sum-text">
                <b>{name || (bonus ? 'Ny bonusbrus' : row?.id ? 'Uten navn' : 'Ledig luke')}</b>
                <span>
                  {[
                    (bonus ? 'Bonus ' : '') + when(slot.date),
                    row?.color,
                    row?.container,
                    scores && `${scores}/${n} poeng`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {fixed && <Lock size={14} aria-label="Låst" />}
              <ChevronDown className="sum-chevron" size={20} aria-hidden="true" />
            </button>
          </td>
          <td className="c-door">
            <div className="slot-door">
              {bonus ? (
                <>
                  <CornerDownRight className="bonus-mark" size={16} aria-hidden="true" />
                  <select
                    className="bonus-date"
                    aria-label={`Dato for bonusbrusen ${about}`}
                    value={slot.date}
                    disabled={fixed}
                    onChange={(event) => {
                      const date = event.currentTarget.value
                      update(row!.key, { date })
                      follow(date)
                      setMessage(
                        `${name || 'Bonusbrusen'} flyttet til luke ${doorNumber(test, date)}, ${longDate(date)}.`,
                      )
                      focusNext.current = [`tr[data-row="${row!.key}"] select`]
                    }}
                  >
                    {slots.map((other) => (
                      <option key={other.date} value={other.date}>
                        Bonus {dateLabel(other.date)}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  {row && !fixed && (
                    <span
                      className="grip"
                      draggable
                      title="Dra for å bytte dato"
                      aria-hidden="true"
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', label(row))
                        const tr = event.currentTarget.closest('tr')
                        if (tr) event.dataTransfer.setDragImage(tr, 24, 24)
                        dragFrom.current = slot.date
                        // Chrome ends a drag when its source re-renders inside dragstart.
                        setTimeout(() => dragFrom.current && setDrag({ from: slot.date }))
                      }}
                      onDragEnd={endDrag}
                    >
                      <GripVertical size={16} />
                    </span>
                  )}
                  <DoorTab n={slot.door} />
                  <label className={cls('slot-date', today && 'today')} htmlFor={id}>
                    {today ? 'I dag ' + dateLabel(slot.date) : when(slot.date)}
                  </label>
                </>
              )}
              {fixed && (
                <span className="lock-mark" role="img" aria-label="Har poeng – låst til datoen">
                  <Lock size={14} aria-hidden="true" />
                  <span aria-hidden="true">Låst</span>
                </span>
              )}
            </div>
          </td>
          <td className="c-name">
            <div className="name">
              <Pick
                id={id}
                first
                value={row?.brand ?? ''}
                options={brandOptions(row?.key)}
                empty={
                  row?.id && !named(row)
                    ? fixed
                      ? 'Må ha merke'
                      : 'Fjernes når du lagrer'
                    : 'Velg merke'
                }
                add="Nytt merke"
                typing={!!row && typing.has(row.key + ':brand')}
                invalid={
                  (fixed && !!row && !named(row)) ||
                  (half && !row.brand.trim())
                }
                note={half ? id + 'e' : undefined}
                label={`Merke for ${bonus ? 'bonusbrus' : 'brus'} i ${where}`}
                onChange={(brand) => rename(slot.date, row, { brand })}
                onTyping={(on, known) => {
                  let key = row?.key
                  if (!row && on) {
                    const created = newRow(slot.date)
                    edit((list) => [...list, created])
                    key = created.key
                  }
                  if (!key) return
                  type(key + ':brand', on)
                  if (!on && row) rename(slot.date, row, { brand: known ?? '' })
                  focusNext.current = [`${place(slot, row, bonus)}[data-name]`]
                }}
                onKeyDown={(event) => nextName(event, slot.date)}
                onPaste={(event) => paste(event, slot.date, row)}
              />
              <Pick
                id={id + 'n'}
                value={row?.productName ?? ''}
                current={row && variantKey(row)}
                labelOf={variantLabel}
                options={row ? variantOptions(row) : []}
                disabled={!row?.brand.trim()}
                empty={row?.brand.trim() ? 'Velg navn' : 'Velg merke først'}
                add="Nytt navn"
                typing={!!row && typing.has(row.key + ':name')}
                invalid={half && !row.productName.trim()}
                note={half ? id + 'e' : undefined}
                label={`Navn på ${bonus ? 'bonusbrus' : 'brus'} i ${where}`}
                // A variant from the list, or the text typed in the input.
                onChange={(choice) =>
                  rename(
                    slot.date,
                    row,
                    choice.includes(sep) ? variantOf(choice) : { productName: choice },
                  )
                }
                onTyping={(on, known) => {
                  if (!row) return
                  type(row.key + ':name', on)
                  if (!on) rename(slot.date, row, { productName: known ? variantOf(known).productName : '' })
                  focusNext.current = [`${place(slot, row, bonus)}[data-product]`]
                }}
                onKeyDown={(event) => nextName(event, slot.date)}
                onPaste={(event) => paste(event, slot.date, row)}
              />
              {half && (
                <p className="field-error" id={id + 'e'}>
                  <CircleAlert size={14} aria-hidden="true" />
                  {row.brand.trim() ? 'Velg eller skriv inn navnet.' : 'Velg eller skriv inn merket.'}
                </p>
              )}
            </div>
          </td>
          {row ? (
            <>
              <td className="c-color detail">
                <label className="cell-label" htmlFor={id + 'c'}>
                  Farge
                </label>
                <div className="color-pick" data-ribbon={ribbon(row.color)}>
                  <Drop />
                  <Choice
                    id={id + 'c'}
                    list={colors}
                    value={row.color}
                    aria-label={`Farge på ${about}`}
                    onChange={(color) => update(row.key, { color })}
                  />
                </div>
              </td>
              <td className="c-sugar detail">
                <label className="cell-label" htmlFor={id + 's'}>
                  Sukker
                </label>
                <Choice
                  id={id + 's'}
                  list={sugars}
                  value={row.sugar}
                  aria-label={`Sukker i ${about}`}
                  onChange={(sugar) => update(row.key, { sugar })}
                />
              </td>
              <td className="c-container detail">
                <label className="cell-label" htmlFor={id + 'e'}>
                  Emballasje
                </label>
                <Choice
                  id={id + 'e'}
                  list={containers}
                  value={row.container}
                  aria-label={`Emballasje for ${about}`}
                  onChange={(container) => update(row.key, { container })}
                />
              </td>
              <td className="c-photo detail">
                <span className="cell-label">Bilde</span>
                <PhotoCell
                  testId={test.id}
                  color={row.color}
                  container={row.container}
                  photoId={row.photoId}
                  productId={row.productId}
                  photo={row.photo}
                  about={about}
                  onPhoto={(photo) => update(row.key, { photo })}
                  onCamera={() => setCamera(row.key)}
                  onError={(text) => p.notify(text, true)}
                />
              </td>
              <td className="c-scores detail">
                <span className="cell-label">Vurderinger</span>
                {scores ? (
                  `${scores} av ${n}`
                ) : (
                  <span className="muted">Ingen</span>
                )}
              </td>
              <td className="c-actions detail">
                <div className="actions">
                  {fixed && (
                    <p className="lock-note" title="Har poeng – låst til datoen">
                      <Lock size={14} aria-hidden="true" />
                      <span className="lock-reason">Har poeng – låst til datoen</span>
                      <span className="lock-word" aria-hidden="true">
                        Låst
                      </span>
                    </p>
                  )}
                  {!fixed &&
                    !bonus &&
                    ([-1, 1] as const).map((step) => (
                      <button
                        key={step}
                        type="button"
                        className="row-action"
                        data-move={step}
                        aria-label={`Flytt ${step < 0 ? 'opp' : 'ned'}: ${about}`}
                        title={step < 0 ? 'Flytt opp' : 'Flytt ned'}
                        disabled={!reach(slot.date, step)}
                        onClick={() => move(slot, step)}
                      >
                        {step < 0 ? (
                          <ArrowUp size={16} aria-hidden="true" />
                        ) : (
                          <ArrowDown size={16} aria-hidden="true" />
                        )}
                        <span>{step < 0 ? 'Flytt opp' : 'Flytt ned'}</span>
                      </button>
                    ))}
                  {!bonus && (
                    <button
                      type="button"
                      className={cls('row-action', fixed && 'lone')}
                      aria-label={`Bonusbrus: legg til i ${where}`}
                      title="Legg til bonusbrus på denne datoen"
                      onClick={() => addBonus(slot.date)}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>
                        Bonus<span>brus</span>
                      </span>
                    </button>
                  )}
                  {!fixed && (
                    <button
                      type="button"
                      className="row-action danger"
                      aria-label={`Fjern: ${about}`}
                      title={bonus ? 'Fjern bonusbrusen' : 'Fjern brusen fra datoen'}
                      onClick={() => remove(row, slot.door)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                      <span>Fjern</span>
                    </button>
                  )}
                </div>
              </td>
            </>
          ) : (
            <td className="c-rest" colSpan={6} />
          )}
        </tr>
        {row && camera === row.key && (
          <tr className="camera-row">
            <td colSpan={8}>
              <Webcam
                about={about}
                onPhoto={(photo) => {
                  update(row.key, { photo })
                  setCamera(null)
                }}
                onClose={() => setCamera(null)}
              />
            </td>
          </tr>
        )}
      </Fragment>
    )
  }

  return (
    <section className="setup-panel" hidden={!active} ref={root} aria-labelledby={uid + 'h'}>
      <div className="setup-head">
        <div>
          <h2 id={uid + 'h'} ref={heading} tabIndex={-1}>
            {only ? `Luke ${only.door}` : 'Bruser'}
          </h2>
          {only ? (
            <p className="muted">
              {longDate(only.date)}.{' '}
              <a className="link" href={links.day(test.id, only.date)}>
                Tilbake til luken
              </a>
            </p>
          ) : (
          <p className="muted">
            {filled || bonusCount
              ? `${filled} av ${count(slots.length, 'luke', 'luker')} har brus${bonusCount ? ', pluss ' + count(bonusCount, 'bonusbrus', 'bonusbruser') : ''}. Ingenting lagres før du trykker «Lagre endringer».`
              : 'Velg merke og navn nedover, eller lim inn en liste, også rett fra et regneark med kolonnene Merke, Navn, Farge, Sukker og Emballasje. Farge, emballasje og bilde kan du legge til etterpå.'}
          </p>
          )}
        </div>
        {only ? (
          <a className="button secondary" href={links.setup(test.id)}>
            <Rows3 size={18} aria-hidden="true" />
            Rediger alle
          </a>
        ) : (
          <Button variant="secondary" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>
            <ClipboardList size={18} aria-hidden="true" />
            Lim inn liste
          </Button>
        )}
      </div>
      {pasting && (
        <PasteList
          free={free.length}
          onClose={() => setPasting(false)}
          onAdd={(text) => {
            const first = fill(text)
            setPasting(false)
            if (first) focusNext.current = [`tr[data-date="${first}"] [data-name]`]
          }}
        />
      )}
      {request.error && (
        <div className="banner error" role="alert" tabIndex={-1} ref={alert}>
          <CircleAlert size={18} aria-hidden="true" />
          <span>{request.error}</span>
        </div>
      )}
      {rows.some(locked) && (
        <p className="lock-legend">
          <Lock size={14} aria-hidden="true" />
          Bruser som har fått poeng, er låst til datoen. Navn, detaljer og bilde kan fortsatt
          endres.
        </p>
      )}
      <p className="sr-only" role="status">
        {message}
      </p>
      <div className="sodas-wrap" aria-busy={request.busy || undefined}>
        <table className="sodas">
          <colgroup>
            <col className="w-door" />
            <col />
            <col className="w-color" />
            <col className="w-sugar" />
            <col className="w-container" />
            <col className="w-photo" />
            <col className="w-scores" />
            <col className="w-actions" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Luke</th>
              <th scope="col">Merke og navn</th>
              <th scope="col">Farge</th>
              <th scope="col">Sukker</th>
              <th scope="col">Emballasje</th>
              <th scope="col">Bilde</th>
              <th scope="col">Vurderinger</th>
              <th scope="col">Flytt og fjern</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((slot) => [
              line(slot, slot.main, false),
              ...slot.bonus.map((row) => line(slot, row, true)),
            ])}
          </tbody>
        </table>
      </div>
      <div className="save-bar" hidden={!unsaved}>
        <p>
          <b>{changes(unsaved)}</b>
          {message && <span aria-hidden="true">{message}</span>}
        </p>
        <div className="save-actions">
          <Button variant="secondary" disabled={request.busy} onClick={() => setDiscarding(true)}>
            Forkast
          </Button>
          <Button busy={request.busy && 'Lagrer …'} onClick={save}>
            Lagre endringer
          </Button>
        </div>
      </div>
      {discarding && (
        <Dialog title="Forkaste endringene?" onClose={() => setDiscarding(false)}>
          <p>
            {changes(unsaved)} i brustabellen blir borte, og tabellen går tilbake til det som er
            lagret.
          </p>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => setDiscarding(false)}>
              Behold endringene
            </Button>
            <Button variant="danger" onClick={discard}>
              Forkast endringene
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
