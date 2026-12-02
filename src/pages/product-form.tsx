import { Fragment, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import type { Product, SodaOptions } from '../../shared/types'
import { brandsOf, productLabel, similarBrands, tidy } from '../../shared/products'
import { post } from '../api'
import { listed, productPhotos } from '../model'
import type { PageProps } from '../model'
import { readPhoto } from '../photo'
import { Button, Dialog, ErrorNote, Field, useRequest } from '../ui'
import { PhotoCell, Webcam, webcam } from './setup-photo'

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

export type ProductValues = Omit<Product, 'id'>

// Brand, name, colour, sugar and container of a product: the admin's edit and a new soda in the calendar.
export function ProductFields({
  value,
  options,
  brands,
  brandFixed,
  onChange,
}: {
  value: ProductValues
  options: SodaOptions
  // Known brands, offered under the input when the typed brand looks like one of them.
  brands: string[]
  // The brand was chosen before the form opened, and shows as text.
  brandFixed?: boolean
  onChange: (patch: Partial<ProductValues>) => void
}) {
  const similar = brandFixed ? [] : similarBrands(value.brand, brands)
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
        <Field label="Farge">
          <Choice
            list={options.colors}
            value={value.color}
            onChange={(color) => onChange({ color })}
          />
        </Field>
        <Field label="Sukker">
          <Choice
            list={options.sugars}
            value={value.sugar}
            onChange={(sugar) => onChange({ sugar })}
          />
        </Field>
        <Field label="Emballasje">
          <Choice
            list={options.containers}
            value={value.container}
            onChange={(container) => onChange({ container })}
          />
        </Field>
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
  onAdd,
  onClose,
}: {
  brand: string
  options: SodaOptions
  brands: string[]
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
          onChange={(patch) => setDraft({ ...draft, ...patch })}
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
        <div className="row end">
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
  const set = (patch: Partial<Product>) => setDraft({ ...draft, ...patch })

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
          onChange={set}
        />
        <ProductPhotos p={p} product={product} />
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
