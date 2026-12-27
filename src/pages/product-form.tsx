import { Fragment, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeftRight, Camera, ImagePlus, Pencil, Plus, Trash2, Undo2 } from 'lucide-react'
import type { Entry, Product, SodaOptions, TasteTest } from '../../shared/types'
import { brandsOf, productKey, productLabel, sameText, similarBrands, splitSodaName, tidy } from '../../shared/products'
import { post } from '../api'
import { count, dateLabel } from '../format'
import { canManage, days, doorNumber, isSugarFree, listed, productPhotos, ribbon } from '../model'
import type { PageProps } from '../model'
import { readPhoto } from '../photo'
import { confirmDiscard } from '../unsaved'
import {
  Bottle,
  Button,
  ContainerShape,
  containerKind,
  Dialog,
  Drop,
  ErrorNote,
  Field,
  SodaMeta,
  SodaTitle,
  SugarIcon,
  useRequest,
} from '../ui'
import { filled, namesakes, rearranged, savedFields, valuesOf } from './setup-data'
import type { ProductValues } from './setup-data'
import { PhotoCell, Webcam, webcam } from './setup-photo'
import './product-form.css'

// One of the admin's lists as icon radios, the same icons as the soda's facts. The picked one's name follows
// the heading, so the buttons keep their places; the names show on hover and to screen readers. A soda whose
// stored value has left the list keeps it as an extra choice until another one is picked.
function IconChoice({
  label,
  list,
  value,
  onChange,
  icon,
  describe = (name) => name,
  add,
}: {
  label: string
  list: { name: string }[]
  value: string
  onChange: (value: string) => void
  icon: (name: string) => ReactNode
  describe?: (name: string) => string
  // A last button in the group, to add a choice to the list.
  add?: ReactNode
}) {
  const group = useId()
  const known = listed(list, value)?.name
  const names = ['', ...list.map(({ name }) => name), ...(value && !known ? [value] : [])]
  const text = (name: string) =>
    !name ? 'Ukjent' : describe(name) + (name === value && !known ? ' (ikke i listen)' : '')
  return (
    <fieldset className="choices">
      <legend>
        {label}
        <span aria-hidden="true">: <span className="legend-value">{text(known ?? value)}</span></span>
      </legend>
      <div className="segmented icon-choice">
        {names.map((name) => (
          <label key={name} title={text(name)}>
            <input
              type="radio"
              name={group}
              checked={(known ?? value) === name}
              onChange={() => onChange(name)}
            />
            {name ? <span className="soda-fact">{icon(name)}</span> : <b aria-hidden="true">?</b>}
            <span className="sr-only">{text(name)}</span>
          </label>
        ))}
        {add}
      </div>
    </fieldset>
  )
}

export type Fact = 'color' | 'sugar' | 'container'

// One of a soda's three facts as icon radios: the same choices in the soda's form and on its day page.
export function FactChoice({
  fact,
  options,
  value,
  onChange,
  add,
}: {
  fact: Fact
  options: SodaOptions
  value: string
  onChange: (value: string) => void
  add?: ReactNode
}) {
  if (fact === 'color')
    return (
      <IconChoice
        label="Farge"
        list={options.colors}
        value={value}
        onChange={onChange}
        icon={(name) => (
          <span data-ribbon={ribbon(name)}>
            <Drop />
          </span>
        )}
        add={add}
      />
    )
  if (fact === 'sugar')
    return (
      <IconChoice
        label="Sukker"
        list={options.sugars}
        value={value}
        onChange={onChange}
        icon={(name) => <SugarIcon free={isSugarFree(name)} />}
        describe={(name) => (isSugarFree(name) ? 'Sukkerfri' : 'Med sukker')}
      />
    )
  return (
    <IconChoice
      label="Emballasje"
      list={options.containers}
      value={value}
      onChange={onChange}
      icon={(name) => (
        <svg viewBox="0 0 30 56" fill="currentColor" aria-hidden="true">
          <ContainerShape kind={containerKind(name)} />
        </svg>
      )}
    />
  )
}

type Color = SodaOptions['colors'][number]

// Adds a colour to the admin's list, for everyone. Admins only: the server checks the name and code.
export const colorAdder = (p: PageProps) => async (color: Color) => {
  await post('admin/options', { ...p.state.options, colors: [...p.state.options.colors, color] })
  await p.reload()
}

// A name and a colour code for a new colour, under the colour choices. Not a form: it sits in the soda's.
function NewColor({ onAdd, onClose }: { onAdd: (color: Color) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState('')
  const [hex, setHex] = useState('#3b82c4')
  const { busy, error, run } = useRequest()
  const add = () => void run(() => onAdd({ name: tidy(name), hex }))
  return (
    <div className="stack tight">
      <div className="row">
        <input
          autoFocus
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Navn på fargen"
          aria-label="Navn på ny farge"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (tidy(name)) add()
          }}
        />
        <input
          type="color"
          aria-label="Fargekode for ny farge"
          value={hex}
          onChange={(event) => setHex(event.currentTarget.value)}
        />
        <Button compact disabled={!tidy(name)} busy={busy && 'Legger til …'} onClick={add}>
          Legg til
        </Button>
        <Button variant="quiet" compact disabled={busy} onClick={onClose}>
          Avbryt
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  )
}

// Brand, name, colour, sugar and container of a product: the admin's edit and a new soda in the calendar.
export function ProductFields({
  value,
  options,
  brands,
  autoFocus,
  addColor,
  onChange,
}: {
  value: ProductValues
  options: SodaOptions
  // Known brands, offered under the input when the typed brand looks like one of them.
  brands: string[]
  // Starts in the brand, or in the name when the brand is filled in.
  autoFocus?: boolean
  // Offers a plus among the colours, for admins.
  addColor?: (color: Color) => Promise<void>
  onChange: (patch: Partial<ProductValues>) => void
}) {
  const similar = similarBrands(value.brand, brands)
  const [focusName] = useState(!!value.brand)
  const [addingColor, setAddingColor] = useState(false)
  return (
    <>
      <Field
        label="Merke"
        hint={
          similar.length > 0 && (
            <>
              Finnes fra før:{' '}
              {similar.map((brand, i) => (
                <Fragment key={brand}>
                  {i > 0 && ', '}
                  <button type="button" className="link" onClick={() => onChange({ brand })}>
                    {brand}
                  </button>
                </Fragment>
              ))}
            </>
          )
        }
      >
        <input
          data-autofocus={(autoFocus && !focusName) || undefined}
          required
          maxLength={80}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          value={value.brand}
          onChange={(event) => onChange({ brand: event.currentTarget.value })}
        />
      </Field>
      <Field label="Navn">
        <input
          data-autofocus={(autoFocus && focusName) || undefined}
          required
          maxLength={80}
          autoComplete="off"
          autoCorrect="off"
          value={value.name}
          onChange={(event) => onChange({ name: event.currentTarget.value })}
        />
      </Field>
      <div className="product-variant">
        <FactChoice
          fact="color"
          options={options}
          value={value.color}
          onChange={(color) => onChange({ color })}
          add={
            addColor && (
              <button
                type="button"
                title="Legg til ny farge"
                aria-label="Legg til ny farge"
                aria-expanded={addingColor}
                onClick={() => setAddingColor(!addingColor)}
              >
                <Plus size={16} aria-hidden="true" />
              </button>
            )
          }
        />
        {addColor && addingColor && (
          <NewColor
            onAdd={async (color) => {
              await addColor(color)
              onChange({ color: color.name })
              setAddingColor(false)
            }}
            onClose={() => setAddingColor(false)}
          />
        )}
        <FactChoice
          fact="sugar"
          options={options}
          value={value.sugar}
          onChange={(sugar) => onChange({ sugar })}
        />
        <FactChoice
          fact="container"
          options={options}
          value={value.container}
          onChange={(container) => onChange({ container })}
        />
      </div>
    </>
  )
}

// A soda that is not in the lists yet. It is saved with the calendar; one that matches an existing soda
// uses that one.
export function NewSoda({
  start,
  options,
  products,
  addColor,
  busy,
  error,
  onAdd,
  onClose,
}: {
  // What was searched for, split into brand and name.
  start?: Pick<ProductValues, 'brand' | 'name'>
  options: SodaOptions
  products: Product[]
  addColor?: (color: Color) => Promise<void>
  busy?: boolean
  error?: string
  onAdd: (values: ProductValues, photo?: string) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<ProductValues>({
    brand: '',
    name: '',
    color: '',
    sugar: '',
    container: '',
    ...start,
  })
  const [touched, setTouched] = useState(false)
  // A JPEG to save with the soda, or null when the picked one was removed again.
  const [photo, setPhoto] = useState<string | null>()
  const unsaved = (touched || !!photo) && 'Brusen er ikke lagt til.'
  const [asking, setAsking] = useState<Question>()
  const typed = { ...draft, brand: tidy(draft.brand), name: tidy(draft.name) }
  const add = (values: ProductValues) => {
    setAsking(undefined)
    onAdd(values, photo ?? undefined)
  }
  return (
    <Dialog title="Ny brus" onClose={onClose} unsaved={unsaved}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          const known = namesakes(products, typed)[0]
          const exact = products.some((other) => productKey(other) === productKey(typed))
          if (!known || exact) return add(typed)
          setAsking({
            title: 'Er det samme brus?',
            text: `${productLabel(known)} finnes fra før: ${variantText(known)}. Du har fylt ut: ${variantText(typed)}. Bruker du den som finnes, gjelder verdiene den har fra før.`,
            yes: 'Bruk den som finnes',
            act: () => add(known),
            no: { label: 'Behold begge', act: () => add(typed) },
          })
        }}
      >
        <ProductFields
          value={draft}
          options={options}
          brands={brandsOf(products)}
          autoFocus
          addColor={addColor}
          onChange={(patch) => {
            setTouched(true)
            setDraft((current) => ({ ...current, ...patch }))
          }}
        />
        <PhotoField
          soda={draft}
          photo={photo}
          about={tidy(draft.brand + ' ' + draft.name) || 'den nye brusen'}
          onPhoto={setPhoto}
        />
        <ErrorNote>{error}</ErrorNote>
        <div className="row end dialog-actions">
          <Button variant="secondary" disabled={busy} onClick={() => confirmDiscard(unsaved, onClose)}>
            Avbryt
          </Button>
          <Button type="submit" busy={busy && 'Legger til …'}>
            Legg til
          </Button>
        </div>
      </form>
      {asking && <Ask question={asking} onClose={() => setAsking(undefined)} />}
    </Dialog>
  )
}

// One photo of a soda, with the file picker and the webcam. `photo` is the unsaved choice.
function PhotoField({
  soda,
  photo,
  about,
  onPhoto,
}: {
  soda: Pick<Entry, 'color' | 'container' | 'photoId' | 'productId'>
  photo?: string | null
  about: string
  onPhoto: (photo: string | null) => void
}) {
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState('')
  const pick = (picked: string | null) => {
    onPhoto(picked)
    setCamera(false)
    setError('')
  }
  return (
    <fieldset className="stack tight product-photos">
      <legend>Bilde</legend>
      <PhotoCell
        color={soda.color}
        container={soda.container}
        photoId={soda.photoId}
        productId={soda.productId}
        photo={photo}
        about={about}
        onPhoto={pick}
        onCamera={() => setCamera(true)}
        onError={setError}
      />
      {camera && <Webcam about={about} onPhoto={pick} onClose={() => setCamera(false)} />}
      <ErrorNote>{error}</ErrorNote>
    </fieldset>
  )
}

// Every known soda in one list, grouped by brand, with search. "Ny brus" takes the search along.
export function SodaPicker({
  title,
  sodas,
  note,
  status,
  busy,
  error,
  children,
  onPick,
  onNew,
  onClose,
}: {
  title: string
  sodas: (ProductValues & { id?: string })[]
  // What to say about a soda that is in the calendar already, and whether it can still be picked.
  note?: (soda: ProductValues) => { text: string; blocked?: boolean } | undefined
  // What the last pick did, when the list stays open for the next door.
  status?: string
  busy?: boolean
  error?: string
  // Above the search.
  children?: ReactNode
  onPick: (soda: ProductValues) => void
  onNew: (start: Pick<ProductValues, 'brand' | 'name'>) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const words = tidy(query).toLocaleLowerCase('nb').split(' ')
  const brands = brandsOf(sodas)
  const found = sodas.filter((soda) => {
    const text = [soda.brand, soda.name, soda.color].join(' ').toLocaleLowerCase('nb')
    return words.every((word) => text.includes(word))
  })
  return (
    <Dialog title={title} onClose={onClose} className="soda-picker">
      {children}
      <div className="soda-picker-head">
        <input
          type="search"
          // On a phone the keyboard would cover the list.
          data-autofocus={matchMedia('(pointer: fine)').matches || undefined}
          aria-label="Søk etter brus"
          placeholder="Søk etter brus"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <Button
          variant="secondary"
          onClick={() => onNew(query ? splitSodaName(query, brands) : { brand: '', name: '' })}
        >
          <Plus size={18} aria-hidden="true" />
          Ny brus
        </Button>
      </div>
      <p className={status ? 'muted small' : 'sr-only'} role="status">
        {status}
      </p>
      <ErrorNote>{error}</ErrorNote>
      {brands
        .map((brand) => ({ brand, list: found.filter((soda) => sameText(soda.brand, brand)) }))
        .filter(({ list }) => list.length)
        .map(({ brand, list }) => (
          <section key={brand} className="soda-picker-brand">
            <h3>{brand}</h3>
            <ul>
              {list.map((soda) => {
                const said = note?.(soda)
                return (
                  <li key={productKey(soda)}>
                    <button
                      type="button"
                      disabled={busy || said?.blocked}
                      onClick={() => {
                        onPick(soda)
                        setQuery('')
                      }}
                    >
                      <Bottle
                        entry={{ color: soda.color, container: soda.container, productId: soda.id }}
                        size="s"
                      />
                      <span>
                        <b>{soda.name}</b>
                        {said && <small>{said.text}</small>}
                      </span>
                      <SodaMeta entry={soda} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      {!found.length && (
        <p className="muted">
          {sodas.length ? 'Ingen bruser passer søket.' : 'Ingen bruser er lagt inn ennå.'} Legg den til med «Ny
          brus».
        </p>
      )}
    </Dialog>
  )
}

// One question before a save that has a consequence the form does not show.
interface Question {
  title: string
  text: string
  yes: string
  act: () => void
  // The other answer, when it is more than to cancel. The cross still cancels.
  no?: { label: string; act: () => void }
}
function Ask({ question, onClose }: { question: Question; onClose: () => void }) {
  return (
    <Dialog title={question.title} onClose={onClose}>
      <p>{question.text}</p>
      <div className="row end">
        <Button variant="secondary" data-autofocus onClick={question.no?.act ?? onClose}>
          {question.no?.label ?? 'Avbryt'}
        </Button>
        <Button onClick={question.act}>{question.yes}</Button>
      </div>
    </Dialog>
  )
}

const list = (items: string[]) => new Intl.ListFormat('nb').format(items)

// "Lilla, med sukker, glassflaske", with what is not filled in named too.
const variantText = ({ color, sugar, container }: ProductValues) =>
  [
    color || 'ukjent farge',
    sugar ? (isSugarFree(sugar) ? 'sukkerfri' : 'med sukker') : 'ukjent sukker',
    container || 'ukjent emballasje',
  ]
    .join(', ')
    .toLocaleLowerCase('nb')

// Only an administrator can fill in what the kept soda lacks: it is changed in every calendar.
const standing = (p: PageProps, kept: Product, values: ProductValues) =>
  p.state.user?.role === 'admin' ? filled(kept, values) : valuesOfProduct(kept)
const valuesOfProduct = (kept: Product) => filled(kept, kept)

// Before a merge: gives the kept soda the values that will stand, so the other one equals it when saved.
async function fillIn(p: PageProps, kept: Product, values: ProductValues) {
  if (productKey(kept) !== productKey(values))
    await post('admin/products/' + encodeURIComponent(kept.id), values)
}

const mergeInto = (p: PageProps, kept: Product, values: ProductValues) =>
  `Slår du sammen, blir ${productLabel(kept)} stående som ${variantText(standing(p, kept, values))}. Poeng og bilder følger med. Det kan ikke angres.`

// The question when corrected values equal another soda, or give it another soda's brand and name.
// `save` gets the soda to merge into, or nothing to save the values as they are.
function mergeQuestion(
  p: PageProps,
  before: ProductValues,
  values: ProductValues,
  productId: string | undefined,
  save: (into?: Product) => void,
): Question | undefined {
  const twin = p.state.products.find(
    (other) => other.id !== productId && productKey(other) === productKey(values),
  )
  if (twin)
    return {
      title: 'Slå sammen brusene?',
      text: `${productLabel(twin)} finnes fra før med samme farge, sukker og emballasje. De to blir én brus. Poeng og bilder følger med. Det kan ikke angres.`,
      yes: 'Slå sammen',
      act: () => save(),
    }
  // Two that already had the same name are meant to be two, so they are not asked about again.
  if (sameText(before.brand, values.brand) && sameText(before.name, values.name)) return
  const known = namesakes(p.state.products, values, productId)[0]
  return (
    known && {
      title: 'Er det samme brus?',
      text: `${productLabel(known)} finnes fra før: ${variantText(known)}. Denne er: ${variantText(values)}. ${mergeInto(p, known, values)}`,
      yes: 'Slå sammen',
      act: () => save(known),
      no: { label: 'Behold begge', act: () => save() },
    }
  )
}

// The soda's photos, the newest first. A photo added here is dated today; a door's photo is dated by its door.
// Deleting is for good, and doors that showed it fall back on the newest.
function ProductPhotos({ p, product }: { p: PageProps; product: Product }) {
  const photos = productPhotos(product.id)
  const { busy, error, setError, run } = useRequest()
  const [confirming, setConfirming] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [camera, setCamera] = useState(false)
  const label = productLabel(product)
  const add = (photo: string) => change({ photo }, 'Bildet er lagt til ' + label + '.')
  const change = (body: object, done: string) =>
    run(async () => {
      await post('admin/products/' + encodeURIComponent(product.id), body)
      await p.reload()
      setConfirming('')
      p.notify(done)
    })

  return (
    <fieldset className="stack tight product-photos">
      <legend>Bilder</legend>
      <p className="muted small">
        Det nyeste bildet vises i alle luker som ikke har sitt eget.
      </p>
      {photos.length > 0 && (
        <ul className="product-photo-list">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <img className="bottle" src={photo.src} alt="" loading="lazy" />
              <span>
                <b>{i === 0 ? 'Nyeste bilde' : photo.caption}</b>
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
        {webcam() && (
          <Button variant="secondary" compact disabled={busy} onClick={() => setCamera(true)}>
            <Camera size={16} aria-hidden="true" />
            Ta bilde
          </Button>
        )}
      </div>
      {camera && (
        <Webcam
          about={label}
          onPhoto={(photo) => {
            setCamera(false)
            void add(photo)
          }}
          onClose={() => setCamera(false)}
        />
      )}
      <input
        type="file"
        hidden
        ref={input}
        accept="image/*"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file)
            void readPhoto(file).then(add, (cause: Error) => setError(cause.message))
        }}
      />
    </fieldset>
  )
}

// The soda itself, in every calendar, with all its photos: for the administrator's register.
export function EditProduct({
  p,
  product,
  onClose,
}: {
  p: PageProps
  product: Product
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Partial<ProductValues>>({})
  const [asking, setAsking] = useState<Question>()
  const { busy, error, run } = useRequest()
  const { brand, name, color, sugar, container } = product
  const values: ProductValues = { brand, name, color, sugar, container, ...draft }
  const unsaved = Object.keys(draft).length > 0
  const used = p.tests.filter((test) => test.entries.some((entry) => entry.productId === product.id))

  const alike = namesakes(p.state.products, product, product.id)

  function save(into?: Product) {
    setAsking(undefined)
    void run(async () => {
      const next = into ? standing(p, into, values) : values
      if (into) await fillIn(p, into, next)
      const { merged, label }: { merged: boolean; label: string } = await post(
        'admin/products/' + encodeURIComponent(product.id),
        next,
      )
      await p.reload()
      p.notify(merged || into ? `Slått sammen med ${label}.` : `${label} er lagret.`)
      onClose()
    })
  }

  return (
    <Dialog
      title="Endre brus"
      unsaved={unsaved && 'Endringene i brusen er ikke lagret.'}
      onClose={() => !busy && onClose()}
    >
      <form
        className="stack"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          const question = mergeQuestion(p, product, values, product.id, save)
          if (question) setAsking(question)
          else save()
        }}
      >
        {used.length > 0 && (
          <p className="muted">Endringen gjelder i {list(used.map((test) => test.name))}.</p>
        )}
        <ProductFields
          value={values}
          options={p.state.options}
          brands={brandsOf(p.state.products)}
          addColor={colorAdder(p)}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
        />
        <div className="stack tight">
          <p className="muted small">
            Står brusen to ganger? Gi den samme merke og navn som den andre, så kan du slå dem sammen.
          </p>
          {alike.map((other) => (
            <div className="row" key={other.id}>
              <span className="small">
                Finnes også: {variantText(other)}
              </span>
              <Button
                variant="secondary"
                compact
                disabled={busy || unsaved}
                aria-label={`Slå sammen med ${productLabel(other)}, ${variantText(other)}`}
                onClick={() =>
                  setAsking({
                    title: 'Slå sammen brusene?',
                    text: mergeInto(p, other, values),
                    yes: 'Slå sammen',
                    act: () => save(other),
                  })
                }
              >
                Slå sammen
              </Button>
            </div>
          ))}
        </div>
        <ProductPhotos p={p} product={product} />
        <ErrorNote>{error}</ErrorNote>
        <div className="row end dialog-actions">
          <Button variant="secondary" disabled={busy} onClick={() => confirmDiscard(unsaved, onClose)}>
            Avbryt
          </Button>
          <Button type="submit" busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
        </div>
      </form>
      {asking && <Ask question={asking} onClose={() => setAsking(undefined)} />}
    </Dialog>
  )
}

const productKeys = ['brand', 'name', 'color', 'sugar', 'container'] as const

// The soda behind one door, for the test leader and the administrator: correct it, give it another day, or
// swap it for another soda.
export function EditEntry({
  p,
  test,
  entry,
  onClose,
}: {
  p: PageProps
  test: TasteTest
  entry: Entry
  onClose: () => void
}) {
  // Only what is changed, so the rest keeps following the saved soda.
  const [draft, setDraft] = useState<Partial<ProductValues>>({})
  const [photo, setPhoto] = useState<string | null>()
  const [picked, setPicked] = useState<string>()
  const [swap, setSwap] = useState<{ soda: ProductValues; photo?: string }>()
  const [choosing, setChoosing] = useState(false)
  const [adding, setAdding] = useState<Pick<ProductValues, 'brand' | 'name'>>()
  const [asking, setAsking] = useState<Question>()
  const { busy, error, run } = useRequest()

  const brands = brandsOf(p.state.products)
  const saved = valuesOf(savedFields(entry, brands))
  const values = { ...saved, ...draft }
  const corrected = productKeys.filter((key) => values[key] !== saved[key])
  const date = picked ?? entry.date
  const label = productLabel(saved)
  const door = (day: string) => 'luke ' + doorNumber(test, day)
  const given = (id: string) => test.scores.filter((score) => score.entryId === id).length
  const locked = given(entry.id) > 0
  const others = test.entries.filter((other) => other.id !== entry.id)
  const on = (day: string) => (entry.bonus ? undefined : others.find((x) => !x.bonus && x.date === day))
  const holder = (soda: ProductValues) =>
    others.find((other) => productKey(valuesOf(savedFields(other, brands))) === productKey(soda))
  const there = date !== entry.date ? on(date) : undefined
  const partner = swap && holder(swap.soda)

  const using = p.tests.filter(
    (other) => other.id !== test.id && other.entries.some((x) => x.productId === entry.productId),
  )
  const mine = using.filter((other) => canManage(other, p.state.user))

  // Taking the door's photo away only shows the newest one instead, so that is offered when they differ.
  const own = entry.productId && productPhotos(entry.productId)[0]?.id === entry.photoId ? undefined : entry.photoId
  const unsaved =
    (!!swap || corrected.length > 0 || photo !== undefined || date !== entry.date) &&
    'Endringene i brusen er ikke lagret.'

  function submit() {
    const scores = given(entry.id)
    const question =
      swap && scores
        ? {
            title: 'Bytte brus med poeng?',
            text: `${count(scores, 'person', 'personer')} har gitt poeng til ${label}. Poengene følger med til ${productLabel(swap.soda)}.`,
            yes: 'Bytt brus',
            act: () => save(),
          }
        : !swap && corrected.length
          ? mergeQuestion(p, saved, values, entry.productId, save)
          : undefined
    if (question) setAsking(question)
    else save()
  }

  function save(into?: Product) {
    setAsking(undefined)
    void run(async () => {
      const next = into ? standing(p, into, values) : values
      if (into) await fillIn(p, into, next)
      const path = 'tests/' + encodeURIComponent(test.id)
      const placed = !!swap || date !== entry.date
      // The day goes first: it sends the soda's values as they are, and would undo a correction.
      if (placed)
        await post(path + '/calendar', {
          entries: rearranged(test, entry.id, brands, { date, soda: swap?.soda }),
        })
      const jpeg = swap ? swap.photo : photo
      let also: string[] = []
      if ((!swap && corrected.length) || jpeg !== undefined) {
        const { name, ...rest } = swap
          ? ({} as Partial<ProductValues>)
          : Object.fromEntries((into ? productKeys : corrected).map((key) => [key, tidy(next[key])]))
        try {
          const { tests } = await post<{ tests: string[] }>(path + '/correct', {
            id: entry.id,
            ...rest,
            productName: name,
            photo: jpeg,
          })
          also = using.filter((other) => tests.includes(other.id)).map((other) => other.name)
        } catch (cause) {
          if (!placed) throw cause
          await p.reload()
          throw new Error(
            `${swap ? 'Byttet' : 'Den nye dagen'} er lagret, men ikke resten. ${cause instanceof Error ? cause.message : ''}`,
          )
        }
      }
      await p.reload()
      p.notify(
        swap
          ? `${productLabel(swap.soda)} ligger nå i ${door(date)}.`
          : date !== entry.date
            ? `${productLabel(values)} er flyttet til ${door(date)}.${there ? ` ${there.name} er flyttet til ${door(entry.date)}.` : ''}`
            : `${productLabel(values)} er lagret${also.length ? ', også i ' + list(also) : ''}.`,
      )
      onClose()
    })
  }

  const remove = () => {
    setAsking(undefined)
    void run(async () => {
      await post('tests/' + encodeURIComponent(test.id) + '/calendar', {
        entries: rearranged(test, '', brands, {}).filter((row) => row.id !== entry.id),
      })
      await p.reload()
      p.notify(`${label} er tatt ut av ${door(entry.date)}.`)
      onClose()
    })
  }

  const removal: Question = {
    title: 'Fjerne brusen?',
    text: `${label} tas ut av ${door(entry.date)}. Den blir i listen over bruser.`,
    yes: 'Fjern brusen',
    act: remove,
  }

  function choose(soda: ProductValues, jpeg?: string) {
    setSwap({ soda, photo: jpeg })
    setChoosing(false)
    setAdding(undefined)
  }

  return (
    <Dialog title="Endre brus" unsaved={unsaved} onClose={() => !busy && onClose()}>
      <form
        className="stack"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          submit()
        }}
      >
        <div className="row">
          <Button variant="secondary" onClick={() => setChoosing(true)}>
            <ArrowLeftRight size={18} aria-hidden="true" />
            {swap ? 'Velg en annen brus' : 'Bytt til en annen brus'}
          </Button>
        </div>
        {swap ? (
          <div className="swap">
            {swap.photo ? (
              <img className="bottle" src={swap.photo} alt="" />
            ) : (
              <Bottle
                entry={{
                  ...swap.soda,
                  productId: p.state.products.find((x) => productKey(x) === productKey(swap.soda))?.id,
                }}
              />
            )}
            <div>
              <SodaTitle
                soda={{ name: productLabel(swap.soda), brand: swap.soda.brand, productName: swap.soda.name }}
                stack
              />
              <SodaMeta entry={swap.soda} />
              <p className="muted small">
                {partner
                  ? `Bytter plass med ${label}, som flyttes til ${door(partner.date)}.`
                  : `Erstatter ${label}.`}
              </p>
            </div>
            <Button variant="quiet" onClick={() => setSwap(undefined)}>
              <Undo2 size={18} aria-hidden="true" />
              Behold {label}
            </Button>
          </div>
        ) : (
          <>
            {using.length > 0 && (
              <p className="muted small">
                {mine.length > 0 &&
                  `Navn, farge, sukker og emballasje endres også i ${list(mine.map((other) => other.name))}.`}
                {mine.length < using.length && ' Kalendere du ikke styrer, endres ikke.'}
              </p>
            )}
            <PhotoField
              soda={{
                color: values.color,
                container: values.container,
                productId: entry.productId,
                photoId: own,
              }}
              photo={photo}
              about={label}
              // Removing a picture that is not saved yet leaves the saved one.
              onPhoto={(next) => setPhoto(next === null && photo ? undefined : next)}
            />
            <ProductFields
              value={values}
              options={p.state.options}
              brands={brands}
              addColor={p.state.user?.role === 'admin' ? colorAdder(p) : undefined}
              onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
            />
          </>
        )}
        <Field
          label="Dag"
          hint={
            locked
              ? 'Brusen har fått poeng og kan ikke flyttes.'
              : there && `Bytter plass med ${there.name}, som flyttes til ${door(entry.date)}.`
          }
        >
          <select value={date} disabled={locked} onChange={(event) => setPicked(event.currentTarget.value)}>
            {days(test).map((day) => {
              const taken = on(day.date)
              const fixed = !!taken && given(taken.id) > 0
              return (
                <option key={day.date} value={day.date} disabled={fixed}>
                  {`Luke ${day.door} · ${dateLabel(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}`}
                  {taken && ` · ${taken.name}${fixed ? ' (har poeng)' : ''}`}
                </option>
              )
            })}
          </select>
        </Field>
        {!locked && (
          <div className="row">
            <Button variant="quiet" onClick={() => setAsking(removal)}>
              <Trash2 size={18} aria-hidden="true" />
              Fjern fra luken
            </Button>
          </div>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="row end dialog-actions">
          <Button variant="secondary" disabled={busy} onClick={() => confirmDiscard(unsaved, onClose)}>
            Avbryt
          </Button>
          <Button type="submit" disabled={!unsaved} busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
        </div>
      </form>
      {choosing && (
        <SodaPicker
          title={'Bytt brus i ' + door(entry.date)}
          sodas={p.state.products.filter((soda) => soda.id !== entry.productId)}
          note={(soda) => {
            const other = holder(soda)
            if (!other) return
            const blocked = given(other.id) > 0
            return {
              blocked,
              text: blocked ? `Har poeng i ${door(other.date)}` : `Bytter plass med ${door(other.date)}`,
            }
          }}
          onPick={choose}
          onNew={setAdding}
          onClose={() => setChoosing(false)}
        />
      )}
      {adding && (
        <NewSoda
          start={adding}
          options={p.state.options}
          products={p.state.products}
          addColor={p.state.user?.role === 'admin' ? colorAdder(p) : undefined}
          onAdd={choose}
          onClose={() => setAdding(undefined)}
        />
      )}
      {asking && <Ask question={asking} onClose={() => setAsking(undefined)} />}
    </Dialog>
  )
}

// A quiet pencil in the top corner of a soda's title block, for the test leader and the administrator.
export function EditSoda({ p, entry, testId }: { p: PageProps; entry: Entry; testId: string }) {
  const [open, setOpen] = useState(false)
  const test = p.tests.find((other) => other.id === testId)
  return (
    <>
      <button
        type="button"
        className="icon-button soda-edit"
        aria-label="Endre brus"
        title="Endre brus"
        onClick={() => setOpen(true)}
      >
        <Pencil size={18} aria-hidden="true" />
      </button>
      {open && test && <EditEntry p={p} test={test} entry={entry} onClose={() => setOpen(false)} />}
    </>
  )
}
