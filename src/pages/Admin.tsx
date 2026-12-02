import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronsUpDown,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import type { Product, SodaOptions } from '../../shared/types'
import { brandsOf, productLabel, sameText } from '../../shared/products'
import { post } from '../api'
import { count, points } from '../format'
import { links, listed, productPhotos } from '../model'
import { readPhoto } from '../photo'
import type { PageProps } from '../model'
import { Avatar, Bottle, Button, Dialog, ErrorNote, Field, useRequest } from '../ui'
import { PictureField } from './account-picture'
import { Choice } from './setup-sodas'
import './account.css'

const clearPhrase = 'TØM DATABASE'
const maxFileSize = 32 * 1024 * 1024
const roleLabel = { admin: 'Administrator', user: 'Bruker' }
const blankUser = { firstName: '', lastName: '', username: '', password: '', role: 'user' }

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? Math.max(1, Math.round(bytes / 1024)) + ' KiB'
    : points(bytes / 1024 / 1024) + ' MiB'

function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="reveal">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button
        type="button"
        className="icon-button"
        aria-label="Vis passordet"
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
      </button>
    </div>
  )
}

type Account = PageProps['state']['users'][number]

function EditUser({ p, user, onClose }: { p: PageProps; user: Account; onClose: () => void }) {
  const [draft, setDraft] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username ?? '',
    role: user.role ?? 'user',
    password: '',
  })
  const [picture, setPicture] = useState<string | null>()
  const form = useRef<HTMLFormElement>(null)
  const { busy, error, run } = useRequest()
  const edit =
    (key: keyof typeof draft) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft({ ...draft, [key]: event.currentTarget.value })

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      const { password, ...rest } = draft
      const name = (rest.firstName.trim() + ' ' + rest.lastName.trim()).trim()
      await post('users/' + encodeURIComponent(user.id), {
        ...rest,
        ...(password && { password }),
        ...(picture !== undefined && { avatar: picture }),
      })
      await p.reload()
      p.notify('Endringene for ' + name + ' er lagret.')
      onClose()
    })
  }
  const errors = {
    username: error.startsWith('Brukernavnet') ? error : undefined,
    role: error.startsWith('Appen må') ? error : undefined,
    password: error.startsWith('Passordet') ? error : undefined,
  }
  const placed = Object.values(errors).some(Boolean)
  useEffect(() => {
    if (placed) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [placed])

  return (
    <Dialog title={'Rediger ' + user.name} onClose={() => !busy && onClose()}>
      <form className="stack" ref={form} onSubmit={save}>
        <PictureField
          name={draft.firstName.trim() || user.name}
          userId={user.id}
          picture={picture}
          onPicture={setPicture}
        />
        <div className="cols-2">
          <Field label="Fornavn">
            <input
              data-autofocus
              required
              maxLength={80}
              autoComplete="off"
              value={draft.firstName}
              onChange={edit('firstName')}
            />
          </Field>
          <Field label="Etternavn">
            <input maxLength={80} autoComplete="off" value={draft.lastName} onChange={edit('lastName')} />
          </Field>
        </div>
        <Field
          label="Brukernavn"
          hint="2–64 tegn: bokstaver, tall og tegnene . @ _ -"
          error={errors.username}
        >
          <input
            required
            minLength={2}
            maxLength={64}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={draft.username}
            onChange={edit('username')}
          />
        </Field>
        <Field
          label="Rolle"
          hint="Administratorer styrer brukere, database og alle kalendere."
          error={errors.role}
        >
          <select value={draft.role} onChange={edit('role')}>
            <option value="user">{roleLabel.user}</option>
            <option value="admin">{roleLabel.admin}</option>
          </select>
        </Field>
        <Field
          label="Nytt passord"
          hint={
            'Valgfritt, 10–256 tegn. Med nytt passord blir ' +
            (user.id === p.state.user?.id
              ? 'du logget ut på de andre enhetene dine.'
              : 'brukeren logget ut overalt.')
          }
          error={errors.password}
        >
          <PasswordInput
            minLength={10}
            maxLength={256}
            autoComplete="new-password"
            value={draft.password}
            onChange={edit('password')}
          />
        </Field>
        {!placed && <ErrorNote>{error}</ErrorNote>}
        <div className="row end">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Avbryt
          </Button>
          <Button type="submit" busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

type Shape = SodaOptions['containers'][number]['shape']
const shapeLabel: Record<Shape, string> = {
  glass: 'Glassflaske-form',
  plastic: 'Plastflaske-form',
  can: 'Boks-form',
}
// What "Legg til" starts a new row with.
const blank: { [K in keyof SodaOptions]: SodaOptions[K][number] } = {
  colors: { name: '', hex: '#8e88a3' },
  sugars: { name: '', sugarFree: false },
  containers: { name: '', shape: 'glass' },
}

// One of the three lists: a row per value with its name, the controls from `children`, and move and remove.
function OptionList<T extends { name: string }>({
  title,
  help,
  noun,
  rows,
  blank,
  marked,
  onChange,
  children,
}: {
  title: string
  help: string
  // The kind of value in running text: "farge", "sukkervalg".
  noun: string
  rows: T[]
  blank: T
  // Point out names the server will refuse: empty ones and repeats.
  marked: boolean
  onChange: (rows: T[], message?: string) => void
  children: (row: T, set: (patch: Partial<T>) => void, label: string) => ReactNode
}) {
  const id = useId()
  const root = useRef<HTMLUListElement>(null)
  // Selectors to try, in order, for where focus goes after the next render.
  const focusNext = useRef<string[] | null>(null)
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
  const labelOf = (row: T, i: number) => row.name.trim() || `${noun} ${i + 1}`
  const update = (i: number, change: (row: T) => T) =>
    onChange(rows.map((row, j) => (j === i ? change(row) : row)))

  function move(i: number, step: 1 | -1) {
    const next = [...rows]
    next.splice(i + step, 0, ...next.splice(i, 1))
    onChange(next, `${labelOf(rows[i], i)} flyttet til plass ${i + step + 1} av ${rows.length}.`)
    const target = `li:nth-child(${i + step + 1}) `
    focusNext.current = [`${target}[data-move="${step}"]:enabled`, `${target}[data-move]:enabled`]
  }

  return (
    <div className="card stack">
      <div className="stack tight">
        <h3 id={id}>{title}</h3>
        <p className="muted">{help}</p>
      </div>
      <ul className="option-list" ref={root} aria-labelledby={id}>
        {rows.map((row, i) => {
          const label = labelOf(row, i)
          const name = row.name.trim()
          return (
            <li key={i}>
              <input
                data-name
                className="option-name"
                value={row.name}
                maxLength={80}
                autoComplete="off"
                placeholder="Navn"
                aria-label={`Navn på ${noun} ${i + 1}`}
                aria-invalid={
                  (marked && (!name || rows.filter((other) => listed([other], name)).length > 1)) ||
                  undefined
                }
                onChange={(event) => {
                  const name = event.currentTarget.value
                  update(i, (current) => ({ ...current, name }))
                }}
              />
              <div className="option-look">
                {children(row, (patch) => update(i, (current) => ({ ...current, ...patch })), label)}
              </div>
              <div className="option-actions">
                {([-1, 1] as const).map((step) => (
                  <button
                    key={step}
                    type="button"
                    className="icon-button"
                    data-move={step}
                    aria-label={`Flytt ${label} ${step < 0 ? 'opp' : 'ned'}`}
                    title={step < 0 ? 'Flytt opp' : 'Flytt ned'}
                    disabled={!rows[i + step]}
                    onClick={() => move(i, step)}
                  >
                    {step < 0 ? (
                      <ArrowUp size={18} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={18} aria-hidden="true" />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Fjern ${label}`}
                  title="Fjern"
                  disabled={rows.length === 1}
                  onClick={() => {
                    onChange(
                      rows.filter((_, j) => j !== i),
                      `${label} fjernet.`,
                    )
                    focusNext.current = [`li:nth-child(${Math.min(i + 1, rows.length - 1)}) [data-name]`]
                  }}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="row">
        <Button
          variant="secondary"
          disabled={rows.length >= 40}
          onClick={() => {
            onChange([...rows, blank])
            focusNext.current = ['li:last-child [data-name]']
          }}
        >
          <Plus size={18} aria-hidden="true" />
          Legg til {noun}
        </Button>
      </div>
    </div>
  )
}

function SodaChoices({
  p,
  send,
}: {
  p: PageProps
  send: (path: string, init?: RequestInit) => Promise<Response>
}) {
  const { guardLeave } = p
  const saved = p.state.options
  // Unsaved lists, kept apart from the state so a refresh never wipes what is typed.
  const [draft, setDraft] = useState<SodaOptions | null>(null)
  const [message, setMessage] = useState('')
  const saving = useRequest()
  const options = draft ?? saved
  const changed = JSON.stringify(options) !== JSON.stringify(saved)

  useEffect(() => {
    guardLeave(
      changed
        ? 'Du har ulagrede endringer i brusvalgene. De går tapt hvis du forlater siden uten å lagre.'
        : null,
    )
  }, [changed, guardLeave])

  function edit(patch: Partial<SodaOptions>, text = '') {
    if (saving.busy) return
    setDraft({ ...options, ...patch })
    setMessage(text)
  }

  const save = () =>
    saving.run(async () => {
      await send('options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      })
      await p.reload()
      setDraft(null)
      setMessage('')
      p.notify('Brusvalgene er lagret.')
    })

  return (
    <section className="stack settings-group" aria-labelledby="admin-options">
      <div className="stack tight">
        <h2 id="admin-options">Brusvalg</h2>
        <p className="muted">
          Valgene testlederen har for farge, sukker og emballasje under Oppsett → Bruser.
        </p>
      </div>
      <OptionList
        title="Farger"
        help="Fargen fyller brusens figur, poengmerke og dagens luke."
        noun="farge"
        rows={options.colors}
        blank={blank.colors}
        marked={!!saving.error}
        onChange={(colors, text) => edit({ colors }, text)}
      >
        {(row, set, label) => (
          <>
            <input
              type="color"
              value={row.hex}
              aria-label={`Fargekode for ${label}`}
              onChange={(event) => set({ hex: event.currentTarget.value })}
            />
            <Bottle entry={{ color: '' }} hex={row.hex} />
          </>
        )}
      </OptionList>
      <OptionList
        title="Sukker"
        help="Bruser med et sukkerfritt valg får merket «Sukkerfri»."
        noun="sukkervalg"
        rows={options.sugars}
        blank={blank.sugars}
        marked={!!saving.error}
        onChange={(sugars, text) => edit({ sugars }, text)}
      >
        {(row, set, label) => (
          <label className="option-check">
            <input
              type="checkbox"
              checked={row.sugarFree}
              aria-label={`Sukkerfri: ${label}`}
              onChange={(event) => set({ sugarFree: event.currentTarget.checked })}
            />
            Sukkerfri
          </label>
        )}
      </OptionList>
      <OptionList
        title="Emballasje"
        help="Formen bestemmer hvordan figuren tegnes."
        noun="emballasje"
        rows={options.containers}
        blank={blank.containers}
        marked={!!saving.error}
        onChange={(containers, text) => edit({ containers }, text)}
      >
        {(row, set, label) => (
          <>
            <select
              value={row.shape}
              aria-label={`Figurens form for ${label}`}
              onChange={(event) => set({ shape: event.currentTarget.value as Shape })}
            >
              {Object.entries(shapeLabel).map(([shape, text]) => (
                <option key={shape} value={shape}>
                  {text}
                </option>
              ))}
            </select>
            <Bottle entry={{ color: '' }} shape={row.shape} />
          </>
        )}
      </OptionList>
      <p className="sr-only" role="status">
        {message}
      </p>
      <p className="muted">
        Verdier som allerede er lagret på bruser, endres ikke når du endrer en liste. Slike bruser
        beholder verdien sin til testlederen velger en ny.
      </p>
      <ErrorNote>{saving.error}</ErrorNote>
      <div className="row">
        <Button disabled={!changed} busy={saving.busy && 'Lagrer …'} onClick={() => void save()}>
          Lagre brusvalg
        </Button>
        {changed && (
          <Button
            variant="quiet"
            disabled={saving.busy}
            onClick={() => {
              setDraft(null)
              setMessage('')
              saving.setError('')
            }}
          >
            Forkast endringer
          </Button>
        )}
      </div>
    </section>
  )
}

type Send = (path: string, init?: RequestInit) => Promise<Response>

const sendJson = (send: Send, path: string, body: object) =>
  send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((response) => response.json())

const fold = (text: string) => text.trim().toLocaleLowerCase('nb')

// The product's photos, the product photo first. A photo added here is dated today, so it becomes the product
// photo; a door's photo is dated by its door. Deleting is for good, and doors that showed it fall back on the
// product photo.
function ProductPhotos({ p, send, product }: { p: PageProps; send: Send; product: Product }) {
  const photos = productPhotos(product.id)
  const { busy, error, run } = useRequest()
  const [confirming, setConfirming] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const label = productLabel(product)
  const change = (body: object, done: string) =>
    run(async () => {
      await sendJson(send, 'products/' + encodeURIComponent(product.id), body)
      await p.reload()
      setConfirming('')
      p.notify(done)
    })

  return (
    <fieldset className="stack tight product-photos">
      <legend>Bilder</legend>
      <p className="muted small">
        Det nyeste bildet er produktbildet. Bilder fra lukene har lukens dato, og et bilde lagt til
        her får dagens dato.
      </p>
      {photos.length > 0 && (
        <ul className="product-photo-list">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <img className="bottle" src={photo.src} alt="" loading="lazy" />
              <span>
                <b>{i === 0 ? 'Produktbilde' : photo.caption}</b>
                {i === 0 && <small>{photo.caption}</small>}
              </span>
              <Button
                variant={confirming === photo.id ? 'danger' : 'quiet'}
                compact
                disabled={busy}
                aria-label={
                  (confirming === photo.id ? 'Bekreft sletting av bildet: ' : 'Slett bildet: ') +
                  photo.caption
                }
                onClick={() =>
                  confirming === photo.id
                    ? void change({ removePhoto: photo.id }, 'Bildet er slettet.')
                    : setConfirming(photo.id)
                }
              >
                {confirming === photo.id ? 'Slett for godt' : 'Slett'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="row">
        <Button
          variant="secondary"
          compact
          busy={busy && 'Lagrer …'}
          onClick={() => input.current?.click()}
        >
          <ImagePlus size={16} aria-hidden="true" />
          Legg til bilde
        </Button>
      </div>
      <input
        type="file"
        hidden
        ref={input}
        accept="image/*"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file)
            void run(async () => {
              const photo = await readPhoto(file)
              await sendJson(send, 'products/' + encodeURIComponent(product.id), { photo })
              await p.reload()
              p.notify('Bildet er lagt til ' + label + '.')
            })
        }}
      />
    </fieldset>
  )
}

function EditProduct({
  p,
  send,
  product,
  onClose,
}: {
  p: PageProps
  send: Send
  product: Product
  onClose: () => void
}) {
  const [draft, setDraft] = useState(product)
  const { busy, error, run } = useRequest()
  const { colors, sugars, containers } = p.state.options
  const set = (patch: Partial<Product>) => setDraft({ ...draft, ...patch })

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      const { id, ...values } = draft
      const result: { merged: boolean; label: string } = await sendJson(
        send,
        'products/' + encodeURIComponent(id),
        values,
      )
      await p.reload()
      p.notify(
        result.merged
          ? `Slått sammen med ${result.label}, som fantes fra før. Brusene bruker nå det produktet.`
          : `${result.label} er lagret.`,
      )
      onClose()
    })
  }

  return (
    <Dialog title={'Rediger ' + productLabel(product)} onClose={() => !busy && onClose()}>
      <form className="stack" onSubmit={save}>
        <p className="muted">
          Endringen gjelder alle bruser med produktet. Blir verdiene like som et annet produkt, slås
          de to sammen.
        </p>
        <Field label="Merke">
          <input
            data-autofocus
            required
            maxLength={80}
            autoComplete="off"
            value={draft.brand}
            onChange={(event) => set({ brand: event.currentTarget.value })}
          />
        </Field>
        <Field label="Navn">
          <input
            required
            maxLength={80}
            autoComplete="off"
            value={draft.name}
            onChange={(event) => set({ name: event.currentTarget.value })}
          />
        </Field>
        <div className="product-variant">
          <Field label="Farge">
            <Choice list={colors} value={draft.color} onChange={(color) => set({ color })} />
          </Field>
          <Field label="Sukker">
            <Choice list={sugars} value={draft.sugar} onChange={(sugar) => set({ sugar })} />
          </Field>
          <Field label="Emballasje">
            <Choice
              list={containers}
              value={draft.container}
              onChange={(container) => set({ container })}
            />
          </Field>
        </div>
        <ProductPhotos p={p} send={send} product={product} />
        <ErrorNote>{error}</ErrorNote>
        <div className="row end">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Avbryt
          </Button>
          <Button type="submit" busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function RenameBrand({
  p,
  send,
  brands,
  onClose,
}: {
  p: PageProps
  send: Send
  brands: string[]
  onClose: () => void
}) {
  const [from, setFrom] = useState(brands[0] ?? '')
  const [to, setTo] = useState('')
  const { busy, error, run } = useRequest()
  const taken = brands.find((brand) => !sameText(brand, from) && sameText(brand, to))

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      const result: { products: number; merged: number } = await sendJson(send, 'brands', {
        from,
        to,
      })
      await p.reload()
      p.notify(
        `${count(result.products, 'produkt', 'produkter')} fra ${from} heter nå ${to.trim()}.` +
          (result.merged
            ? ` Slått sammen med ${count(result.merged, 'produkt', 'produkter')} som fantes fra før.`
            : ''),
      )
      onClose()
    })
  }

  return (
    <Dialog title="Gi merket nytt navn" onClose={() => !busy && onClose()}>
      <form className="stack" onSubmit={save}>
        <p className="muted">
          Alle produktene og brusene med merket får det nye navnet. Slik rydder du opp i ulike
          skrivemåter av samme merke.
        </p>
        <Field label="Merke">
          <select value={from} onChange={(event) => setFrom(event.currentTarget.value)}>
            {brands.map((brand) => (
              <option key={brand}>{brand}</option>
            ))}
          </select>
        </Field>
        <Field
          label="Nytt navn"
          hint={
            taken
              ? `${taken} finnes fra før. Produkter som da blir like, slås sammen.`
              : 'Opptil 80 tegn.'
          }
        >
          <input
            data-autofocus
            required
            maxLength={80}
            autoComplete="off"
            value={to}
            onChange={(event) => setTo(event.currentTarget.value)}
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="row end">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Avbryt
          </Button>
          <Button type="submit" busy={busy && 'Lagrer …'}>
            Gi nytt navn
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

type ProductSort = { key: 'brand' | 'uses'; dir: 'asc' | 'desc' }

function Products({ p, send }: { p: PageProps; send: Send }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ProductSort>({ key: 'brand', dir: 'asc' })
  const [editingId, setEditingId] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [removing, setRemoving] = useState<Product | null>(null)
  const removal = useRequest()
  const products = p.state.products
  const editing = products.find((product) => product.id === editingId)
  const brands = brandsOf(products)

  const uses = new Map<string, number>()
  for (const entry of p.tests.flatMap((test) => test.entries))
    if (entry.productId) uses.set(entry.productId, (uses.get(entry.productId) ?? 0) + 1)
  const needle = fold(query)
  const byBrand = (a: Product, b: Product) =>
    a.brand.localeCompare(b.brand, 'nb') || a.name.localeCompare(b.name, 'nb')
  const shown = products
    .filter((product) =>
      fold(
        [product.brand, product.name, product.color, product.sugar, product.container].join(' '),
      ).includes(needle),
    )
    .sort((a, b) => {
      const order =
        sort.key === 'brand' ? byBrand(a, b) : (uses.get(a.id) ?? 0) - (uses.get(b.id) ?? 0)
      return (sort.dir === 'asc' ? order : -order) || byBrand(a, b)
    })

  function header(key: ProductSort['key'], label: string, first: ProductSort['dir']) {
    const active = sort.key === key
    const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
    return (
      <th
        scope="col"
        className={key === 'uses' ? 'num sortable' : 'sortable'}
        aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          onClick={() =>
            setSort({ key, dir: !active ? first : sort.dir === 'asc' ? 'desc' : 'asc' })
          }
        >
          {label}
          <Icon size={14} aria-hidden="true" />
        </button>
      </th>
    )
  }

  const remove = (product: Product) =>
    removal.run(async () => {
      await sendJson(send, 'products/' + encodeURIComponent(product.id), { remove: true })
      await p.reload()
      setRemoving(null)
      p.notify(productLabel(product) + ' er slettet.')
    })

  return (
    <section className="stack settings-group" aria-labelledby="admin-products">
      <div className="setting-row">
        <div className="stack tight">
          <h2 id="admin-products">Produkter</h2>
          <p className="muted">
            Hver brus i kalenderne peker på et produkt: merke, navn, farge, sukker og emballasje.
            Rett skrivefeil her, så endres navnet overalt.
          </p>
        </div>
        <Button variant="secondary" disabled={!brands.length} onClick={() => setRenaming(true)}>
          Gi merket nytt navn
        </Button>
      </div>
      <div className="search-field product-search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          aria-label="Søk etter produkt"
          placeholder="Søk etter merke, navn eller variant"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </div>
      <p className="muted small" role="status">
        {needle
          ? shown.length
            ? `Viser ${shown.length} av ${count(products.length, 'produkt', 'produkter')}.`
            : `Ingen produkter passer «${query.trim()}».`
          : count(products.length, 'produkt', 'produkter') + '.'}
      </p>
      {shown.length > 0 && (
        <div className="table-wrap">
          <table className="table compact product-table">
            <caption className="sr-only">
              Produktene, med hvor mange bruser i kalenderne som bruker hvert av dem
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Figur</span>
                </th>
                {header('brand', 'Merke', 'asc')}
                <th scope="col">Navn</th>
                <th scope="col">Farge</th>
                <th scope="col">Sukker</th>
                <th scope="col">Emballasje</th>
                {header('uses', 'I bruk', 'desc')}
                <th scope="col">
                  <span className="sr-only">Handlinger</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((product) => {
                const used = uses.get(product.id) ?? 0
                const label = productLabel(product)
                const variant = [product.color, product.sugar, product.container].filter(Boolean)
                return (
                  <tr key={product.id}>
                    <td className="product-figure">
                      <Bottle entry={{ ...product, productId: product.id }} size="s" zoom />
                    </td>
                    <th scope="row" className="product-brand">
                      {product.brand}
                    </th>
                    <td className="product-name">
                      {product.name}
                      <small>{variant.join(' · ') || 'Ingen variant'}</small>
                    </td>
                    <td className="product-detail">{product.color || '–'}</td>
                    <td className="product-detail">{product.sugar || '–'}</td>
                    <td className="product-detail">{product.container || '–'}</td>
                    <td className="num product-uses">
                      {used}
                      <span> {used === 1 ? 'brus' : 'bruser'}</span>
                    </td>
                    <td className="product-actions">
                      <Button
                        variant="secondary"
                        compact
                        aria-label={'Rediger ' + label}
                        onClick={(event) => {
                          event.currentTarget.focus()
                          setEditingId(product.id)
                        }}
                      >
                        Rediger
                      </Button>
                      {!used && (
                        <Button
                          variant="quiet"
                          compact
                          aria-label={'Slett ' + label}
                          onClick={(event) => {
                            event.currentTarget.focus()
                            removal.setError('')
                            setRemoving(product)
                          }}
                        >
                          Slett
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted">
        Bare produkter ingen brus bruker, kan slettes. Nye produkter lages når testlederen velger et
        nytt merke, navn eller en ny variant under Oppsett → Bruser.
      </p>
      {editing && (
        <EditProduct
          key={editing.id}
          p={p}
          send={send}
          product={editing}
          onClose={() => setEditingId('')}
        />
      )}
      {renaming && (
        <RenameBrand p={p} send={send} brands={brands} onClose={() => setRenaming(false)} />
      )}
      {removing && (
        <Dialog
          title={`Slette ${productLabel(removing)}?`}
          onClose={() => !removal.busy && setRemoving(null)}
        >
          <p>
            Produktet forsvinner fra listen. Ingen brus bruker det, så ingen kalender endres.
          </p>
          <ErrorNote>{removal.error}</ErrorNote>
          <div className="row end">
            <Button
              variant="secondary"
              data-autofocus
              disabled={removal.busy}
              onClick={() => setRemoving(null)}
            >
              Behold
            </Button>
            <Button
              variant="danger"
              busy={removal.busy && 'Sletter …'}
              onClick={() => void remove(removing)}
            >
              Slett produktet
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

export default function Admin(p: PageProps) {
  const [draft, setDraft] = useState(blankUser)
  const [file, setFile] = useState<File | null>(null)
  const [imported, setImported] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const [editingId, setEditingId] = useState('')
  const editing = p.state.users.find((user) => user.id === editingId)
  const picker = useRef<HTMLInputElement>(null)
  const userForm = useRef<HTMLFormElement>(null)
  const creating = useRequest()
  const exporting = useRequest()
  const importing = useRequest()
  const archive = useRequest()
  const clearing = useRequest()

  // Database requests. A session that has expired or lost its admin role refreshes the state,
  // and the shell then leaves this page.
  async function send(path: string, init?: RequestInit) {
    let response: Response
    try {
      response = await fetch('/api/admin/' + path, { cache: 'no-store', ...init })
    } catch {
      throw new Error('Fikk ikke kontakt med serveren. Sjekk tilkoblingen og prøv igjen.')
    }
    if (response.ok) return response
    const body = await response.json().catch(() => ({}))
    const message =
      response.status === 401
        ? 'Økten har utløpt. Logg inn på nytt.'
        : body.error || 'Handlingen kunne ikke fullføres. Prøv igjen.'
    if (response.status === 401 || response.status === 403) {
      await p.reload()
      p.notify(message, true)
    }
    throw new Error(message)
  }

  const edit =
    (key: keyof typeof blankUser) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft({ ...draft, [key]: event.currentTarget.value })

  function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void creating.run(async () => {
      const name = draft.firstName.trim()
      await post('users', draft)
      setDraft(blankUser)
      await p.reload()
      p.notify('Brukerkontoen til ' + name + ' er opprettet.')
    })
  }
  const usernameError = creating.error.startsWith('Brukernavnet') ? creating.error : undefined
  const passwordError = creating.error.startsWith('Passordet') ? creating.error : undefined
  useEffect(() => {
    if (creating.error)
      userForm.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [creating.error])

  const exportData = () =>
    exporting.run(async () => {
      const response = await send('export')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'brusklubben-' + new Date().toISOString().slice(0, 10) + '.json'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      p.notify('JSON-eksporten er klar for nedlasting.')
    })

  const importData = () =>
    importing.run(async () => {
      if (!file) return
      setImported('')
      if (file.size > maxFileSize) throw new Error('Velg en JSON-fil på maksimalt 32 MiB.')
      const response = await send('import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: file,
      })
      const result: { importedTests: number; skippedTests: number } = await response.json()
      setFile(null)
      if (picker.current) picker.current.value = ''
      await p.reload()
      const message =
        'Import fullført: ' +
        (result.importedTests === 1 ? '1 ny kalender' : result.importedTests + ' nye kalendere') +
        (result.skippedTests
          ? '. ' +
            (result.skippedTests === 1
              ? '1 uendret kalender ble hoppet over.'
              : result.skippedTests + ' uendrede kalendere ble hoppet over.')
          : '.')
      setImported(message)
      p.notify(message)
    })

  function closeConfirmation() {
    if (clearing.busy) return
    setConfirming(false)
    setConfirmation('')
    setMismatch(false)
    clearing.setError('')
  }

  function clear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (confirmation !== clearPhrase) {
      setMismatch(true)
      event.currentTarget.querySelector('input')?.focus()
      return
    }
    void clearing.run(async () => {
      await send('clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation }),
      })
      setConfirming(false)
      // The app has no accounts now: the login page shows the first-time setup.
      await p.reload()
      p.go(links.login, true)
      p.notify('Databasen er tømt. Sett opp den første administratorkontoen på nytt.')
    })
  }

  return (
    <div className="medium stack loose settings">
      <h1>Admin</h1>

      <section className="stack settings-group" aria-labelledby="admin-users">
        <h2 id="admin-users">Brukere</h2>
        <ul className="card row-list user-list" aria-label="Brukerkontoer">
          {p.state.users.map((user) => (
            <li key={user.id}>
              <div className="user-who">
                <Avatar name={user.name} userId={user.id} />
                <div>
                  <b>{user.name}</b>
                  {user.id === p.state.user?.id && <span className="muted"> (deg)</span>}
                  <small>@{user.username}</small>
                </div>
              </div>
              <span className={user.role === 'admin' ? 'chip info' : 'chip plain'}>
                {roleLabel[user.role ?? 'user']}
              </span>
              <Button
                variant="secondary"
                aria-label={'Rediger ' + user.name}
                onClick={(event) => {
                  // Safari leaves a clicked button unfocused, and the dialog hands focus back to this one.
                  event.currentTarget.focus()
                  setEditingId(user.id)
                }}
              >
                Rediger
              </Button>
            </li>
          ))}
        </ul>
        <form className="card stack" ref={userForm} onSubmit={createUser}>
          <div className="stack tight">
            <h3>Ny bruker</h3>
            <p className="muted">
              Kontoen kan logge inn med en gang. Gi brukernavnet og passordet videre til den som
              skal bruke den.
            </p>
          </div>
          <div className="user-form">
            <Field label="Fornavn">
              <input
                required
                maxLength={80}
                autoComplete="off"
                value={draft.firstName}
                onChange={edit('firstName')}
              />
            </Field>
            <Field label="Etternavn">
              <input
                maxLength={80}
                autoComplete="off"
                value={draft.lastName}
                onChange={edit('lastName')}
              />
            </Field>
            <Field
              label="Brukernavn"
              hint="2–64 tegn: bokstaver, tall og tegnene . @ _ -"
              error={usernameError}
            >
              <input
                required
                maxLength={64}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                value={draft.username}
                onChange={edit('username')}
              />
            </Field>
            <Field label="Passord" hint="10–256 tegn." error={passwordError}>
              <PasswordInput
                required
                maxLength={256}
                autoComplete="new-password"
                value={draft.password}
                onChange={edit('password')}
              />
            </Field>
            <Field label="Rolle" hint="Administratorer styrer brukere, database og alle kalendere.">
              <select value={draft.role} onChange={edit('role')}>
                <option value="user">{roleLabel.user}</option>
                <option value="admin">{roleLabel.admin}</option>
              </select>
            </Field>
          </div>
          {!usernameError && !passwordError && <ErrorNote>{creating.error}</ErrorNote>}
          <div className="row">
            <Button type="submit" busy={creating.busy && 'Oppretter …'}>
              Opprett bruker
            </Button>
          </div>
        </form>
      </section>

      <SodaChoices p={p} send={send} />

      <Products p={p} send={send} />

      <section className="stack settings-group" aria-labelledby="admin-database">
        <h2 id="admin-database">Database</h2>
        <div className="card stack">
          <div className="setting-row">
            <div className="stack tight">
              <h3>Eksporter</h3>
              <p className="muted">
                Last ned alle kalendere med deltakere, bruser, bilder, poeng og logg. Filen
                inneholder brukernavn for å koble deltakere ved import. Passord og API-nøkler er
                utelatt.
              </p>
            </div>
            <Button
              variant="secondary"
              busy={exporting.busy && 'Eksporterer …'}
              onClick={() => void exportData()}
            >
              <Download size={18} aria-hidden="true" />
              Last ned JSON
            </Button>
          </div>
          <ErrorNote>{exporting.error}</ErrorNote>
        </div>
        <div className="card stack">
          <div className="stack tight">
            <h3>Importer</h3>
            <p className="muted" id="admin-import-hint">
              Velg en eksport fra Brusklubben på opptil 32 MiB. Deltakere kobles til kontoer med
              samme brukernavn. De øvrige blir gjester. Identiske kalendere hoppes over.
            </p>
          </div>
          <div className="file-pick">
            <label className="button secondary file-button">
              <Upload size={18} aria-hidden="true" />
              Velg JSON-fil
              <input
                ref={picker}
                className="sr-only"
                type="file"
                accept=".json,application/json"
                disabled={importing.busy}
                aria-describedby="admin-import-hint"
                onChange={(event) => {
                  setFile(event.currentTarget.files?.[0] ?? null)
                  setImported('')
                  importing.setError('')
                }}
              />
            </label>
            <span className="muted">
              {file ? file.name + ' · ' + fileSize(file.size) : 'Ingen fil valgt'}
            </span>
            <Button
              variant="secondary"
              disabled={!file}
              busy={importing.busy && 'Importerer …'}
              onClick={() => void importData()}
            >
              Importer fil
            </Button>
          </div>
          <ErrorNote>{importing.error}</ErrorNote>
          {imported && (
            <p className="result-note">
              <Check size={16} aria-hidden="true" />
              {imported}
            </p>
          )}
          <div className="row spread">
            <p className="muted">Fjorårets test med 25 bruser og 100 vurderinger følger med appen.</p>
            <Button
              variant="secondary"
              busy={archive.busy && 'Importerer …'}
              onClick={() =>
                void archive.run(async () => {
                  const { id } = await post<{ id: string }>('tests/import-2025')
                  await p.reload()
                  p.notify('2025-arkivet er importert.')
                  p.go(links.test(id))
                })
              }
            >
              Importer 2025-arkivet
            </Button>
          </div>
          <ErrorNote>{archive.error}</ErrorNote>
        </div>
        <div className="card stack danger-zone">
          <div className="setting-row">
            <div className="stack tight">
              <h3>
                <TriangleAlert size={20} aria-hidden="true" />
                Tøm database
              </h3>
              <p className="muted">
                Alle kalendere, poeng, brukerkontoer, API-nøkler og innlogginger slettes permanent,
                og brusvalgene går tilbake til standardlistene. Ta en eksport først hvis du vil
                beholde noe.
              </p>
            </div>
            <Button variant="danger" onClick={() => setConfirming(true)}>
              <Trash2 size={18} aria-hidden="true" />
              Tøm database
            </Button>
          </div>
        </div>
      </section>

      {editing && (
        <EditUser key={editing.id} p={p} user={editing} onClose={() => setEditingId('')} />
      )}
      {confirming && (
        <Dialog title="Tømme databasen?" onClose={closeConfirmation}>
          <p>
            Alle kalendere, poeng, brukerkontoer, API-nøkler og innlogginger slettes permanent,
            brusvalgene går tilbake til standardlistene, og du blir logget ut. Etterpå må appen
            settes opp på nytt med serverens oppsettsnøkkel.
          </p>
          <form className="stack" onSubmit={clear}>
            <Field
              label={'Skriv ' + clearPhrase + ' for å bekrefte'}
              error={
                mismatch
                  ? 'Teksten stemmer ikke. Skriv ' + clearPhrase + ' med store bokstaver.'
                  : undefined
              }
            >
              <input
                data-autofocus
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={confirmation}
                onChange={(event) => {
                  setConfirmation(event.currentTarget.value)
                  setMismatch(false)
                }}
              />
            </Field>
            <ErrorNote>{clearing.error}</ErrorNote>
            <div className="row end">
              <Button variant="secondary" disabled={clearing.busy} onClick={closeConfirmation}>
                Avbryt
              </Button>
              <Button type="submit" variant="danger" busy={clearing.busy && 'Tømmer …'}>
                Tøm databasen
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
