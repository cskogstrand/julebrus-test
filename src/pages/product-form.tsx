import { Fragment, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Camera, ImagePlus, Pencil, Plus } from 'lucide-react'
import type { Entry, Product, SodaOptions } from '../../shared/types'
import { brandsOf, productLabel, similarBrands, tidy } from '../../shared/products'
import { post } from '../api'
import { isSugarFree, links, listed, productPhotos, ribbon } from '../model'
import type { PageProps } from '../model'
import { readPhoto } from '../photo'
import {
  Button,
  ContainerShape,
  containerKind,
  Dialog,
  Drop,
  ErrorNote,
  Field,
  SugarIcon,
  useRequest,
} from '../ui'
import { PhotoCell, Webcam, webcam } from './setup-photo'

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

export type ProductValues = Omit<Product, 'id'>

// Brand, name, colour, sugar and container of a product: the admin's edit and a new soda in the calendar.
export function ProductFields({
  value,
  options,
  brands,
  brandFixed,
  addColor,
  onChange,
}: {
  value: ProductValues
  options: SodaOptions
  // Known brands, offered under the input when the typed brand looks like one of them.
  brands: string[]
  // The brand was chosen before the form opened, and shows as text.
  brandFixed?: boolean
  // Offers a plus among the colours, for admins.
  addColor?: (color: Color) => Promise<void>
  onChange: (patch: Partial<ProductValues>) => void
}) {
  const similar = brandFixed ? [] : similarBrands(value.brand, brands)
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
        {brandFixed ? (
          <output className="field-text">{value.brand}</output>
        ) : (
          <input
            data-autofocus
            required
            maxLength={80}
            autoComplete="off"
            value={value.brand}
            onChange={(event) => onChange({ brand: event.currentTarget.value })}
          />
        )}
      </Field>
      <Field label="Navn">
        <input
          data-autofocus={brandFixed || undefined}
          required
          maxLength={80}
          autoComplete="off"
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

// A soda that is not in the lists yet. It becomes a product when the calendar is saved; one that
// matches an existing product uses that product.
export function NewSoda({
  brand,
  options,
  brands,
  addColor,
  onAdd,
  onClose,
}: {
  brand: string
  options: SodaOptions
  brands: string[]
  addColor?: (color: Color) => Promise<void>
  onAdd: (values: ProductValues, photo?: string) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<ProductValues>({
    brand,
    name: '',
    color: '',
    sugar: '',
    container: '',
  })
  // A JPEG to save with the soda, or null when the picked one was removed again.
  const [photo, setPhoto] = useState<string | null>()
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState('')
  const about = tidy(draft.brand + ' ' + draft.name) || 'den nye brusen'
  return (
    <Dialog title="Ny brus" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          onAdd({ ...draft, brand: tidy(draft.brand), name: tidy(draft.name) }, photo ?? undefined)
        }}
      >
        <ProductFields
          value={draft}
          options={options}
          brands={brands}
          brandFixed={!!brand}
          addColor={addColor}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
        />
        <fieldset className="stack tight product-photos">
          <legend>Bilde</legend>
          <PhotoCell
            color={draft.color}
            container={draft.container}
            photo={photo}
            about={about}
            onPhoto={(picked) => {
              setPhoto(picked)
              setError('')
            }}
            onCamera={() => setCamera(true)}
            onError={setError}
          />
          {camera && (
            <Webcam
              about={about}
              onPhoto={(picked) => {
                setPhoto(picked)
                setCamera(false)
              }}
              onClose={() => setCamera(false)}
            />
          )}
          <ErrorNote>{error}</ErrorNote>
        </fieldset>
        <div className="row end dialog-actions">
          <Button variant="secondary" onClick={onClose}>
            Avbryt
          </Button>
          <Button type="submit">Legg til</Button>
        </div>
      </form>
    </Dialog>
  )
}

// The product's photos, the product photo first. A photo added here is dated today, so it becomes the product
// photo; a door's photo is dated by its door. Deleting is for good, and doors that showed it fall back on the
// product photo.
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

export function EditProduct({
  p,
  product,
  onSaved,
  onClose,
}: {
  p: PageProps
  product: Product
  // The values as saved, for a soda that is not saved yet and should keep up.
  onSaved?: (values: ProductValues) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(product)
  const { busy, error, run } = useRequest()
  const set = (patch: Partial<Product>) => setDraft((current) => ({ ...current, ...patch }))

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      const { id, ...values } = draft
      const result: { merged: boolean; label: string } = await post(
        'admin/products/' + encodeURIComponent(id),
        values,
      )
      await p.reload()
      onSaved?.(values)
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
        <ProductFields
          value={draft}
          options={p.state.options}
          brands={brandsOf(p.state.products)}
          addColor={colorAdder(p)}
          onChange={set}
        />
        <ProductPhotos p={p} product={product} />
        <ErrorNote>{error}</ErrorNote>
        <div className="row end dialog-actions">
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

// A quiet pencil in the top corner of a soda's title block. For an admin it opens this soda's product in
// the edit dialog, right here; a test leader, or a soda without a product, goes to its row in the setup.
export function EditSoda({ p, entry, testId }: { p: PageProps; entry: Entry; testId: string }) {
  const [open, setOpen] = useState(false)
  const product =
    p.state.user?.role === 'admin' ? p.state.products.find((x) => x.id === entry.productId) : undefined
  const pencil = <Pencil size={18} aria-hidden="true" />
  if (!product)
    return (
      <a
        className="icon-button soda-edit"
        href={links.setup(testId, 'bruser', entry.date)}
        aria-label="Rediger brus"
        title="Rediger brus"
      >
        {pencil}
      </a>
    )
  return (
    <>
      <button
        type="button"
        className="icon-button soda-edit"
        aria-label="Rediger brus"
        title="Rediger brus"
        onClick={() => setOpen(true)}
      >
        {pencil}
      </button>
      {open && <EditProduct p={p} product={product} onClose={() => setOpen(false)} />}
    </>
  )
}
