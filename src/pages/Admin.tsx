import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronsUpDown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import type { Product, SodaOptions } from '../../shared/types'
import { brandsOf, productLabel, sameText } from '../../shared/products'
import { ApiError, post } from '../api'
import { count, points } from '../format'
import { isSugarFree, links, listed } from '../model'
import type { AdminTab } from '../model'
import type { PageProps } from '../model'
import { Avatar, Bottle, Button, Dialog, ErrorNote, Field, Fold, SubTabs, useRequest } from '../ui'
import { confirmDiscard, useUnsaved } from '../unsaved'
import { PictureField } from './account-picture'
import { HomeAssistant } from './home-assistant'
import { listed as conjunction } from './left'
import { EditProduct } from './product-form'
import { editable, following, mergeText, shownSugar, storedSugar, toSave, withOptions } from './register'
import type { OptionDraft } from './register'
import './account.css'

const clearPhrase = 'SLETT ALT'
// The only place in the app that knows where support goes. Change .github/FUNDING.yml, README.md,
// docs/bruk.md and the symbol on the button with it.
const support = { name: 'Ko-fi', href: 'https://ko-fi.com/cskogstrand' }
const maxFileSize = 64 * 1024 * 1024
const blankUser = { firstName: '', lastName: '', username: '', password: '', role: 'user' }

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? Math.max(1, Math.round(bytes / 1024)) + ' KB'
    : points(bytes / 1024 / 1024) + ' MB'

function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="reveal">
      <input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...props}
        type={shown ? 'text' : 'password'}
      />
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
  const [opened] = useState(draft)
  const [deleting, setDeleting] = useState(false)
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
    <Dialog
      title={'Endre ' + user.name}
      unsaved={picture !== undefined || JSON.stringify(draft) !== JSON.stringify(opened)}
      onClose={() => !busy && onClose()}
    >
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
              autoCapitalize="words"
              value={draft.firstName}
              onChange={edit('firstName')}
            />
          </Field>
          <Field label="Etternavn">
            <input
              maxLength={80}
              autoComplete="off"
              autoCapitalize="words"
              value={draft.lastName}
              onChange={edit('lastName')}
            />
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
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            value={draft.username}
            onChange={edit('username')}
          />
        </Field>
        <Field
          label="Rolle"
          hint="Administratorer kan endre alle kontoer og kalendere."
          error={errors.role}
        >
          <select value={draft.role} onChange={edit('role')}>
            <option value="user">Vanlig konto</option>
            <option value="admin">Administrator</option>
          </select>
        </Field>
        <Field
          label="Nytt passord"
          hint={
            'Valgfritt, minst 10 tegn. Med nytt passord blir ' +
            (user.id === p.state.user?.id
              ? 'du logget ut på de andre enhetene dine.'
              : 'kontoen logget ut overalt.')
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
      {user.id !== p.state.user?.id && (
        <div className="delete-account">
          <Button variant="danger" disabled={busy} onClick={() => setDeleting(true)}>
            <Trash2 size={18} aria-hidden="true" />
            Slett kontoen
          </Button>
        </div>
      )}
      {deleting && (
        <DeleteUser p={p} user={user} onClose={() => setDeleting(false)} onDeleted={onClose} />
      )}
    </Dialog>
  )
}

function DeleteUser({
  p,
  user,
  onClose,
  onDeleted,
}: {
  p: PageProps
  user: Account
  onClose: () => void
  onDeleted: () => void
}) {
  const { busy, error, run } = useRequest()
  // An administrator sees every calendar.
  const joined = p.tests.filter((test) => test.participants.some((person) => person.userId === user.id))
  const led = p.tests.filter((test) => test.ownerId === user.id)
  const remove = () =>
    run(async () => {
      try {
        await post('users/' + encodeURIComponent(user.id), { remove: true })
      } catch (cause) {
        // Another administrator got there first.
        if (!(cause instanceof ApiError && cause.status === 404)) throw cause
      }
      await p.reload()
      onDeleted()
      p.notify('Kontoen til ' + user.name + ' er slettet.')
    })
  return (
    <Dialog title={`Slette kontoen til ${user.name}?`} onClose={() => !busy && onClose()}>
      <p>
        {user.name} blir logget ut og kan ikke logge inn igjen. Det kan ikke angres.
      </p>
      {joined.length > 0 && (
        <p>
          I {count(joined.length, 'kalender', 'kalendere')} blir {user.name} stående som gjest med samme navn og
          poeng.
        </p>
      )}
      {led.length > 0 && <p>Du blir testleder for {conjunction.format(led.map((test) => test.name))}.</p>}
      {!!user.apiKeys && (
        <p>
          {count(user.apiKeys, 'API-nøkkel', 'API-nøkler')} slutter å virke. Det som bruker{' '}
          {user.apiKeys === 1 ? 'den' : 'dem'}, for eksempel Home Assistant, må få en ny.
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="row end">
        <Button variant="secondary" data-autofocus disabled={busy} onClick={onClose}>
          Avbryt
        </Button>
        <Button variant="danger" busy={busy && 'Sletter …'} onClick={() => void remove()}>
          Slett kontoen
        </Button>
      </div>
    </Dialog>
  )
}

type Send = (path: string, init?: RequestInit) => Promise<Response>

const sendJson = (send: Send, path: string, body: object) =>
  send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((response) => response.json())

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
  uses,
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
  // How many sodas get the row's new name.
  uses: (row: T) => number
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
    <div className="stack option-group">
      <div className="stack tight">
        <h3 id={id}>{title}</h3>
        <p className="muted">{help}</p>
      </div>
      <ul className="option-list" ref={root} aria-labelledby={id}>
        {rows.map((row, i) => {
          const label = labelOf(row, i)
          const name = row.name.trim()
          const used = uses(row)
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
              {used > 0 && (
                <p className="muted small option-uses" role="status">
                  {count(used, 'brus', 'bruser')} får det nye navnet.
                </p>
              )}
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

// Asks before sodas that become alike are made one.
function MergeQuestion({
  text,
  onYes,
  onClose,
}: {
  text: string
  onYes: () => void
  onClose: () => void
}) {
  return (
    <Dialog title="Slå sammen brusene?" onClose={onClose}>
      <p>{text}</p>
      <div className="row end">
        <Button variant="secondary" data-autofocus onClick={onClose}>
          Avbryt
        </Button>
        <Button onClick={onYes}>Slå sammen</Button>
      </div>
    </Dialog>
  )
}

function SodaChoices({ p, send }: { p: PageProps; send: Send }) {
  const saved = editable(p.state.options)
  const products = p.state.products
  // Unsaved lists, kept apart from the state so a refresh never wipes what is typed.
  const [draft, setDraft] = useState<OptionDraft | null>(null)
  const [message, setMessage] = useState('')
  const [merging, setMerging] = useState('')
  const saving = useRequest()
  const options = draft ?? saved
  const changed = JSON.stringify(options) !== JSON.stringify(saved)

  useUnsaved(
    changed && 'Endringene i farger, sukker og emballasje er ikke lagret.',
  )

  function edit(patch: Partial<OptionDraft>, text = '') {
    if (saving.busy) return
    setDraft({ ...options, ...patch })
    setMessage(text)
  }

  function save() {
    setMerging('')
    void saving.run(async () => {
      await sendJson(send, 'options', toSave(options))
      await p.reload()
      setDraft(null)
      setMessage('')
      p.notify('Endringene er lagret.')
    })
  }

  return (
    // The old address of these lists opens them.
    <Fold title="Farger, sukker og emballasje" open={'valglister' in p.route.query}>
      <p className="muted">
        Dette kan testlederen velge mellom. Gir du et valg nytt navn, endres det på alle brusene som har det.
      </p>
      <OptionList
        title="Farger"
        help="Vises på brusen, poengene og dagens luke."
        noun="farge"
        rows={options.colors}
        uses={(row) => following(products, 'colors', row)}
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
        rows={options.sugars.map(shownSugar)}
        uses={(row) => following(products, 'sugars', storedSugar(row))}
        blank={blank.sugars}
        marked={!!saving.error}
        onChange={(sugars, text) => edit({ sugars: sugars.map(storedSugar) }, text)}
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
        help="Velg hvilken form brusen tegnes med."
        noun="emballasje"
        rows={options.containers}
        uses={(row) => following(products, 'containers', row)}
        blank={blank.containers}
        marked={!!saving.error}
        onChange={(containers, text) => edit({ containers }, text)}
      >
        {(row, set, label) => (
          <>
            <select
              value={row.shape}
              aria-label={`Form for ${label}`}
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
      <p className="muted">Fjerner du et valg, beholder brusene det til noen endrer dem.</p>
      <ErrorNote>{saving.error}</ErrorNote>
      <div className="row">
        <Button
          disabled={!changed}
          busy={saving.busy && 'Lagrer …'}
          onClick={() => {
            const question = mergeText(withOptions(products, options))
            if (question) setMerging(question)
            else save()
          }}
        >
          Lagre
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
            Forkast endringene
          </Button>
        )}
      </div>
      {merging && (
        <MergeQuestion text={merging} onYes={save} onClose={() => setMerging('')} />
      )}
    </Fold>
  )
}

const sugarLabel = (sugar: string) => sugar && (isSugarFree(sugar) ? 'Sukkerfri' : 'Med sukker')
const fold = (text: string) => text.trim().toLocaleLowerCase('nb')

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
  const [merging, setMerging] = useState('')
  const products = p.state.products
  const affected = products.filter((product) => sameText(product.brand, from)).length

  function save() {
    setMerging('')
    void run(async () => {
      const result: { products: number; merged: number } = await sendJson(send, 'brands', {
        from,
        to,
      })
      await p.reload()
      p.notify(
        `${count(result.products, 'brus', 'bruser')} fra ${from} har nå merket ${to.trim()}.` +
          (result.merged ? ` ${result.merged} er slått sammen med en som fantes fra før.` : ''),
      )
      onClose()
    })
  }

  return (
    <Dialog
      title="Endre navn på et merke"
      unsaved={!!to && 'Det nye navnet er ikke lagret.'}
      onClose={() => !busy && onClose()}
    >
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          const question = mergeText(
            products.map((product) =>
              sameText(product.brand, from) ? { ...product, brand: to } : product,
            ),
          )
          if (question) setMerging(question)
          else save()
        }}
      >
        <Field label="Merke">
          <select value={from} onChange={(event) => setFrom(event.currentTarget.value)}>
            {brands.map((brand) => (
              <option key={brand}>{brand}</option>
            ))}
          </select>
        </Field>
        <Field label="Nytt navn" hint={`Gjelder ${count(affected, 'brus', 'bruser')}.`}>
          <input
            data-autofocus
            required
            maxLength={80}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            enterKeyHint="done"
            value={to}
            onChange={(event) => setTo(event.currentTarget.value)}
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="row end">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => confirmDiscard(!!to && 'Det nye navnet er ikke lagret.', onClose)}
          >
            Avbryt
          </Button>
          <Button type="submit" busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
        </div>
      </form>
      {merging && (
        <MergeQuestion text={merging} onYes={save} onClose={() => setMerging('')} />
      )}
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
        [product.brand, product.name, product.color, sugarLabel(product.sugar), product.container].join(' '),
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
    <section className="stack" aria-labelledby="admin-products">
      <h2 id="admin-products" className="sr-only">
        Brusregister
      </h2>
      <div className="row spread">
        <div className="search-field product-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Søk i brusene"
            placeholder="Søk etter brus"
            autoComplete="off"
            autoCorrect="off"
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </div>
        <Button variant="secondary" disabled={!brands.length} onClick={() => setRenaming(true)}>
          Endre navn på et merke
        </Button>
      </div>
      <p className="muted small" role="status">
        {needle
          ? shown.length
            ? `Viser ${shown.length} av ${count(products.length, 'brus', 'bruser')}.`
            : `Ingen bruser passer «${query.trim()}».`
          : count(products.length, 'brus', 'bruser')}
      </p>
      {shown.length > 0 && (
        <div className="table-wrap">
          <table className="table compact product-table">
            <caption className="sr-only">
              Alle brusene, med hvor mange luker hver av dem er i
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
                {header('uses', 'Luker', 'desc')}
                <th scope="col">
                  <span className="sr-only">Handlinger</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((product) => {
                const used = uses.get(product.id) ?? 0
                const label = productLabel(product)
                const sugar = sugarLabel(product.sugar)
                const variant = [product.color, sugar, product.container].filter(Boolean)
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
                      <small>{variant.join(' · ') || 'Uten detaljer'}</small>
                    </td>
                    <td className="product-detail">{product.color || '–'}</td>
                    <td className="product-detail">{sugar || '–'}</td>
                    <td className="product-detail">{product.container || '–'}</td>
                    <td className="num product-uses">
                      {used}
                      <span> {used === 1 ? 'luke' : 'luker'}</span>
                    </td>
                    <td className="product-actions">
                      <Button
                        variant="secondary"
                        compact
                        aria-label={'Endre ' + label}
                        onClick={(event) => {
                          event.currentTarget.focus()
                          setEditingId(product.id)
                        }}
                      >
                        Endre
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
      {editing && (
        <EditProduct
          key={editing.id}
          p={p}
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
          <p>Brusen er ikke i noen luke, så ingen kalender endres.</p>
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
              Slett brusen
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

const tabLabels: Record<AdminTab, string> = {
  brukere: 'Kontoer',
  produkter: 'Brusregister',
  'home-assistant': 'Home Assistant',
  database: 'Data',
}

export default function Admin(p: PageProps) {
  const tab = p.route.adminTab ?? 'brukere'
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
  useUnsaved(
    JSON.stringify(draft) !== JSON.stringify(blankUser) &&
      'Den nye kontoen er ikke lagret.',
  )
  const creating = useRequest()
  const exporting = useRequest()
  const importing = useRequest()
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
        ? 'Du er logget ut. Logg inn på nytt.'
        : body.error || 'Noe gikk galt. Prøv igjen.'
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
      p.notify('Kontoen til ' + name + ' er klar.')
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
      p.notify('Filen er klar.')
    })

  const importData = () =>
    importing.run(async () => {
      if (!file) return
      setImported('')
      if (file.size > maxFileSize) throw new Error('Filen er for stor. Den kan være på opptil 64 MB.')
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
        count(result.importedTests, 'kalender', 'kalendere') +
        ' er hentet inn.' +
        (result.skippedTests ? ` ${result.skippedTests} fantes fra før og ble hoppet over.` : '')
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
      p.notify('Alt er slettet. Lag den første kontoen på nytt.')
    })
  }

  return (
    <div className="medium stack loose settings">
      <h1>Admin</h1>
      <SubTabs
        label="Admin"
        current={tab}
        items={(Object.keys(tabLabels) as AdminTab[]).map((key) => ({
          key,
          label: tabLabels[key],
          href: links.admin(key),
        }))}
      />

      {tab === 'brukere' && (
        <section className="stack" aria-labelledby="admin-users">
          <h2 id="admin-users" className="sr-only">
            Kontoer
          </h2>
          <ul className="card row-list user-list" aria-label="Kontoer">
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
                {user.role === 'admin' && <span className="chip info">Administrator</span>}
                <Button
                  variant="secondary"
                  aria-label={'Endre ' + user.name}
                  onClick={(event) => {
                    // Safari leaves a clicked button unfocused, and the dialog hands focus back to this one.
                    event.currentTarget.focus()
                    setEditingId(user.id)
                  }}
                >
                  Endre
                </Button>
              </li>
            ))}
          </ul>
          <form className="card stack" ref={userForm} onSubmit={createUser}>
            <div className="stack tight">
              <h3>Ny konto</h3>
              <p className="muted">
                Gi brukernavnet og passordet videre til den som skal bruke kontoen.
              </p>
            </div>
            <div className="user-form">
              <Field label="Fornavn">
                <input
                  required
                  maxLength={80}
                  autoComplete="off"
                  autoCapitalize="words"
                  value={draft.firstName}
                  onChange={edit('firstName')}
                />
              </Field>
              <Field label="Etternavn">
                <input
                  maxLength={80}
                  autoComplete="off"
                  autoCapitalize="words"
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
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  value={draft.username}
                  onChange={edit('username')}
                />
              </Field>
              <Field label="Passord" hint="Minst 10 tegn." error={passwordError}>
                <PasswordInput
                  required
                  maxLength={256}
                  autoComplete="new-password"
                  value={draft.password}
                  onChange={edit('password')}
                />
              </Field>
            </div>
            {!usernameError && !passwordError && <ErrorNote>{creating.error}</ErrorNote>}
            <div className="row">
              <Button type="submit" busy={creating.busy && 'Lager kontoen …'}>
                Lag konto
              </Button>
            </div>
          </form>
        </section>
      )}

      {tab === 'produkter' && (
        <>
          <SodaChoices p={p} send={send} />
          <Products p={p} send={send} />
        </>
      )}

      {tab === 'home-assistant' && <HomeAssistant p={p} />}

      {tab === 'database' && (
        <section className="stack" aria-labelledby="admin-database">
          <h2 id="admin-database" className="sr-only">
            Data
          </h2>
          <div className="card stack">
            <div className="setting-row">
              <div className="stack tight">
                <h3>Last ned kalenderne</h3>
                <p className="muted">
                  Filen har kalendere, deltakere med brukernavn, bruser, bilder og poeng. Den har ikke
                  kontoer, passord, profilbilder, API-nøkler eller valglister.
                </p>
              </div>
              <Button
                variant="secondary"
                busy={exporting.busy && 'Henter …'}
                onClick={() => void exportData()}
              >
                <Download size={18} aria-hidden="true" />
                Last ned fil
              </Button>
            </div>
            <ErrorNote>{exporting.error}</ErrorNote>
          </div>
          <div className="card stack">
            <div className="stack tight">
              <h3>Hent inn kalendere</h3>
              <p className="muted" id="admin-import-hint">
                Velg en fil som er lastet ned herfra, på opptil 64 MB. Deltakere uten konto med samme
                brukernavn blir gjester. Kalendere som er like, hoppes over. Er en av dem
                endret her, hentes ingenting inn.
              </p>
            </div>
            <div className="file-pick">
              <label className="button secondary file-button">
                <Upload size={18} aria-hidden="true" />
                Velg fil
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
              {file && (
                <>
                  <span className="muted">{file.name + ' · ' + fileSize(file.size)}</span>
                  <Button
                    busy={importing.busy && 'Henter inn …'}
                    onClick={() => void importData()}
                  >
                    Hent inn
                  </Button>
                </>
              )}
            </div>
            <ErrorNote>{importing.error}</ErrorNote>
            {imported && (
              <p className="result-note">
                <Check size={16} aria-hidden="true" />
                {imported}
              </p>
            )}
          </div>
          <div className="card stack danger-zone">
            <div className="setting-row">
              <div className="stack tight">
                <h3>
                  <TriangleAlert size={20} aria-hidden="true" />
                  Slett alt
                </h3>
                <p className="muted">
                  Sletter alle kalendere, poeng, bruser, kontoer og API-nøkler for godt. Du kan laste
                  ned kalenderne først, men ikke kontoene.
                </p>
              </div>
              <Button variant="danger" onClick={() => setConfirming(true)}>
                <Trash2 size={18} aria-hidden="true" />
                Slett alt
              </Button>
            </div>
          </div>
        </section>
      )}

      <div className="support-line row">
        <p className="muted small">Brusklubben er gratis. Vil du støtte utviklingen?</p>
        <a className="button" href={support.href} target="_blank" rel="noreferrer">
          <img src="/kofi_symbol.svg" width={30} height={24} alt="" />
          Spander en julebrus
          <ExternalLink size={16} aria-hidden="true" />
          <span className="sr-only">({support.name}, åpnes i ny fane)</span>
        </a>
      </div>

      {editing && (
        <EditUser key={editing.id} p={p} user={editing} onClose={() => setEditingId('')} />
      )}
      {confirming && (
        <Dialog title="Slette alt?" onClose={closeConfirmation}>
          <p>
            Alle kalendere, poeng, bruser, valglister, kontoer og API-nøkler slettes for godt, og du
            blir logget ut. Etterpå trenger du oppsettsnøkkelen fra loggen til appen for å komme inn igjen.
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
                autoCorrect="off"
                enterKeyHint="done"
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
              <Button type="submit" variant="danger" busy={clearing.busy && 'Sletter …'}>
                Slett alt
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
