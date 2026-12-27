import { useEffect, useRef, useState } from 'react'
import { CircleAlert, ClipboardList, CornerDownRight, GripVertical, Pencil, Plus } from 'lucide-react'
import type { Entry } from '../../shared/types'
import { brandsOf, byProduct, productKey } from '../../shared/products'
import { post } from '../api'
import { count, dateLabel } from '../format'
import { days, doorNumber, links } from '../model'
import type { Day, TestPageProps } from '../model'
import { useUnsaved } from '../unsaved'
import { Bottle, Button, DoorTab, ErrorNote, Field, SodaMeta, cls, useRequest } from '../ui'
import { colorAdder, EditEntry, NewSoda, SodaPicker } from './product-form'
import { parseList, rearranged, savedFields, valuesOf } from './setup-data'
import type { ProductValues } from './setup-data'

const saved = (entry: Entry) => valuesOf(savedFields(entry, []))

// Sodas by the line, shown as they will be saved before they are.
function PasteList({
  p,
  free,
  text,
  onText,
  onClose,
}: {
  p: TestPageProps
  free: Day[]
  text: string
  onText: (text: string) => void
  // Absent in an empty calendar, where the list is the way in.
  onClose?: () => void
}) {
  const { test } = p
  const { busy, error, run } = useRequest()
  useUnsaved(!!text.trim() && 'Listen er ikke lagt inn i kalenderen.')
  const { products, options } = p.state
  const sodas = parseList(text, { products, options, tests: p.tests })
  const placed = sodas.slice(0, free.length)
  const left = sodas.slice(free.length)
  const lines = text.split(/\r\n|\r|\n/)
  const twin = (soda: ProductValues, index: number) => {
    const key = productKey(soda)
    const entry = test.entries.find((other) => productKey(saved(other)) === key)
    if (entry) return doorNumber(test, entry.date)
    const first = placed.findIndex((other) => productKey(other.soda) === key)
    return first >= 0 && first < index ? free[first].door : undefined
  }
  const useBrand = (line: number, soda: ProductValues, brand: string) =>
    onText(
      lines
        .map((old, i) =>
          i !== line
            ? old
            : old.includes('\t')
              ? [brand, soda.name, soda.color, soda.sugar, soda.container].join('\t')
              : brand + ' - ' + soda.name,
        )
        .join('\n'),
    )

  const save = () =>
    run(async () => {
      await post('tests/' + encodeURIComponent(test.id) + '/calendar', {
        entries: [
          ...rearranged(test, '', brandsOf(products), {}),
          ...placed.map(({ soda: { name, ...rest } }, i) => ({
            ...rest,
            productName: name,
            name: rest.brand + ' ' + name,
            date: free[i].date,
            bonus: false,
          })),
        ],
      })
      await p.reload()
      p.notify(count(placed.length, 'brus', 'bruser') + ' lagt inn.')
      // What found no door stays in the field.
      onText(left.map(({ line }) => lines[line]).join('\n'))
      if (!left.length) onClose?.()
    })

  return (
    <form
      className="card stack paste"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <Field
        label={onClose ? 'Lim inn en liste' : 'Skriv eller lim inn brusene'}
        hint={
          (onClose ? 'Én brus per linje, eller kolonnene' : 'Fra et regneark limer du inn kolonnene') +
          ' Merke, Navn, Farge, Sukker og Emballasje' +
          (onClose ? ' fra et regneark.' : '.')
        }
      >
        <textarea
          autoFocus={!!onClose}
          rows={onClose || text ? 6 : 3}
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          placeholder={'Ringnes Julebrus\nHansa Julebrus'}
          onChange={(event) => onText(event.currentTarget.value)}
        />
      </Field>
      {placed.length > 0 && (
        <ol className="paste-list" aria-label="Slik blir det">
          {placed.map(({ line, soda, isNew, similar, unknown }, i) => {
            const door = twin(soda, i)
            return (
              <li key={line}>
                <DoorTab n={free[i].door} />
                <div>
                  <span className="paste-name">
                    <b>{soda.brand}</b> {soda.name}
                  </span>
                  <SodaMeta entry={soda} />
                  {isNew && <span className="chip info">Ny</span>}
                  {similar.map((brand) => (
                    <button
                      key={brand}
                      type="button"
                      className="link"
                      onClick={() => useBrand(line, soda, brand)}
                    >
                      Mente du {brand}?
                    </button>
                  ))}
                  {unknown.length > 0 && (
                    <small>
                      {unknown.map((value) => `«${value}»`).join(' og ')} finnes ikke i valgene og tas ikke med.
                    </small>
                  )}
                  {door !== undefined && <small>Samme brus er også i luke {door}.</small>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {placed.some(({ isNew }) => isNew) && (
        <p className="muted small">
          «Ny» finnes ikke fra før. Er merket delt feil, skriv « - » mellom merke og navn.
        </p>
      )}
      {left.length > 0 && (
        <p className="error-note">
          <CircleAlert size={16} aria-hidden="true" />
          {free.length
            ? `Det er ${count(free.length, 'ledig luke', 'ledige luker')}. ${count(left.length, 'brus', 'bruser')} får ikke plass og blir stående i feltet.`
            : 'Alle lukene har en brus. Fjern en brus for å få plass til flere.'}
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      {(onClose || placed.length > 0) && (
        <div className="row">
          <Button type="submit" disabled={!placed.length} busy={busy && 'Legger inn …'}>
            {placed.length ? 'Legg inn ' + count(placed.length, 'brus', 'bruser') : 'Legg inn'}
          </Button>
          {onClose && (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => {
                onText('')
                onClose()
              }}
            >
              Avbryt
            </Button>
          )}
        </div>
      )}
    </form>
  )
}

// Every door with its soda. A soda opens the edit dialog, an empty door the list of sodas; both save at once.
export function Sodas({ p }: { p: TestPageProps }) {
  const { test } = p
  const path = 'tests/' + encodeURIComponent(test.id)
  const slots = days(test)
  const main = (day: Day) => day.entries.find((entry) => !entry.bonus)
  const free = slots.filter((day) => !main(day))
  const bonuses = test.entries.filter((entry) => entry.bonus).length
  const { busy, error, run } = useRequest()
  const [editing, setEditing] = useState<string>()
  // The door that gets the next picked soda. `on` goes on to the next empty door after each.
  const [picking, setPicking] = useState<{ date: string; bonus?: boolean; on?: boolean; status?: string }>()
  const [adding, setAdding] = useState<Pick<ProductValues, 'brand' | 'name'>>()
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [drag, setDrag] = useState<{ from: string; over?: string }>()

  // ?dato= opens that door's soda, or the list of sodas when it is empty.
  const wanted = p.route.query.dato
  useEffect(() => {
    const day = slots.find(({ date }) => date === wanted)
    if (!day) return
    const entry = day.entries[0]
    if (entry) setEditing(entry.id)
    else setPicking({ date: day.date })
  }, [wanted])
  const close = () => {
    setEditing(undefined)
    setPicking(undefined)
    setAdding(undefined)
    if (wanted) p.go(links.setup(test.id), true)
  }

  // A list copied from anywhere can be pasted straight onto the page.
  const paste = useRef<(event: ClipboardEvent) => void>(undefined)
  paste.current = (event) => {
    const target = event.target as HTMLElement
    const list = event.clipboardData?.getData('text') ?? ''
    if (!/[\n\t]/.test(list.trim()) || target.closest?.('input, textarea, dialog')) return
    if (document.querySelector('dialog[open]')) return
    event.preventDefault()
    setPasting(true)
    setText(list)
  }
  useEffect(() => {
    const listen = (event: ClipboardEvent) => paste.current?.(event)
    document.addEventListener('paste', listen)
    return () => document.removeEventListener('paste', listen)
  }, [])

  // A soda that is in the calendar twice is flagged on both rows.
  const groups = byProduct(test.entries.map((entry) => ({ ...saved(entry), entry })))
  const twins = (entry: Entry) =>
    (groups.get(productKey(saved(entry))) ?? []).flatMap((x) => (x.entry.id === entry.id ? [] : [x.entry]))
  const scores = (id: string) => test.scores.filter((score) => score.entryId === id).length

  function put({ brand, name, color, sugar, container }: ProductValues, photo?: string) {
    if (!picking) return
    const { date, bonus = false, on } = picking
    void run(async () => {
      await post(path + '/entries', {
        brand,
        productName: name,
        name: brand + ' ' + name,
        color,
        sugar,
        container,
        date,
        bonus,
        photo,
      })
      await p.reload()
      const done = `${brand} ${name} er lagt i luke ${doorNumber(test, date)}.`
      setAdding(undefined)
      const next = on && free.find((day) => day.date > date)
      if (next) return setPicking({ date: next.date, on, status: done })
      close()
      p.notify(done)
    })
  }

  function drop(to: Day) {
    const from = slots.find(({ date }) => date === drag?.from)
    const entry = from && main(from)
    setDrag(undefined)
    if (!entry || from === to) return
    void run(async () => {
      await post(path + '/calendar', {
        entries: rearranged(test, entry.id, brandsOf(p.state.products), { date: to.date }),
      })
      await p.reload()
      const other = main(to)
      p.notify(
        `${entry.name} er flyttet til luke ${to.door}.` +
          (other ? ` ${other.name} er flyttet til luke ${from.door}.` : ''),
      )
    })
  }

  function row(day: Day, entry?: Entry) {
    const given = entry ? scores(entry.id) : 0
    const movable = !!entry && !entry.bonus && !given
    const lacks = entry
      ? [!entry.color && 'farge', !entry.sugar && 'sukker', !entry.container && 'emballasje'].filter(
          (fact) => fact !== false,
        )
      : []
    const doubles = entry ? twins(entry) : []
    return (
      <li
        key={entry?.id ?? day.date}
        className={cls(
          entry?.bonus && 'bonus',
          !entry && 'vacant',
          drag?.over === day.date && !entry?.bonus && 'drop',
        )}
        onDragOver={(event) => {
          if (!drag || entry?.bonus || given || drag.from === day.date) return
          event.preventDefault()
          if (drag.over !== day.date) setDrag({ ...drag, over: day.date })
        }}
        onDrop={(event) => {
          event.preventDefault()
          drop(day)
        }}
      >
        {movable && (
          <span
            className="grip"
            draggable
            title="Dra for å bytte dag"
            aria-hidden="true"
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', entry.name)
              const line = event.currentTarget.closest('li')
              if (line) event.dataTransfer.setDragImage(line, 24, 24)
              // Chrome ends a drag when its source re-renders inside dragstart.
              setTimeout(() => setDrag({ from: day.date }))
            }}
            onDragEnd={() => setDrag(undefined)}
          >
            <GripVertical size={16} />
          </span>
        )}
        <button
          type="button"
          onClick={() => (entry ? setEditing(entry.id) : setPicking({ date: day.date, on: true }))}
        >
          {entry?.bonus ? (
            <CornerDownRight className="bonus-mark" size={16} aria-hidden="true" />
          ) : (
            <DoorTab n={day.door} />
          )}
          <Bottle entry={entry ?? { color: '', container: '' }} testId={test.id} size="s" />
          <span className="soda-line">
            {entry ? <b>{entry.name}</b> : <span>Velg brus</span>}
            <span>
              {entry?.bonus && 'Bonusbrus '}
              {day.date === p.today ? 'I dag' : dateLabel(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              {entry && <SodaMeta entry={entry} />}
              {given > 0 && <span>{`${given} av ${test.participants.length} har gitt poeng`}</span>}
              {lacks.length > 0 && (
                <span>{'Mangler ' + new Intl.ListFormat('nb').format(lacks)}</span>
              )}
              {doubles.length > 0 && (
                <span className="chip warn">
                  Også i luke {doubles.map((other) => doorNumber(test, other.date)).join(' og ')}
                </span>
              )}
            </span>
          </span>
          {entry ? (
            <Pencil size={18} aria-hidden="true" />
          ) : (
            <Plus size={18} aria-hidden="true" />
          )}
        </button>
      </li>
    )
  }

  const edited = test.entries.find((entry) => entry.id === editing)
  const empty = !test.entries.length
  const door = picking && doorNumber(test, picking.date)
  return (
    <section className="setup-panel setup-sodas" aria-labelledby="setup-sodas">
      <div className="setup-head">
        <div>
          <h2 id="setup-sodas">Bruser</h2>
          {empty ? (
            <p className="muted">
              Legg inn én brus per linje, eller trykk på en luke under. Har dere færre bruser enn luker, kan resten stå
              tomme.
            </p>
          ) : (
            <p className="muted">
              {slots.length - free.length} av {count(slots.length, 'luke', 'luker')} har brus
              {bonuses > 0 && ', pluss ' + count(bonuses, 'bonusbrus', 'bonusbruser')}.
            </p>
          )}
        </div>
        {!empty && !pasting && !text.trim() && free.length > 0 && (
          <Button variant="secondary" onClick={() => setPasting(true)}>
            <ClipboardList size={18} aria-hidden="true" />
            Lim inn liste
          </Button>
        )}
      </div>
      {(empty || pasting || text.trim()) && (
        <PasteList
          p={p}
          free={free}
          text={text}
          onText={setText}
          onClose={empty && !pasting ? undefined : () => setPasting(false)}
        />
      )}
      {!picking && <ErrorNote>{error}</ErrorNote>}
      <ul className="card soda-rows" aria-busy={busy || undefined}>
        {slots.map((day) => [
          row(day, main(day)),
          ...day.entries.filter((entry) => entry.bonus).map((entry) => row(day, entry)),
        ])}
      </ul>
      {!empty && (
        <div className="row">
          <Button
            variant="secondary"
            onClick={() =>
              setPicking({
                bonus: true,
                date: slots.some(({ date }) => date === p.today) ? p.today : test.startDate,
              })
            }
          >
            <Plus size={18} aria-hidden="true" />
            Legg til bonusbrus
          </Button>
        </div>
      )}
      {edited && <EditEntry key={edited.id} p={p} test={test} entry={edited} onClose={close} />}
      {picking && (
        <SodaPicker
          title={picking.bonus ? 'Velg bonusbrus' : `Velg brus til luke ${door}`}
          sodas={p.state.products}
          status={picking.status}
          busy={busy}
          error={adding ? '' : error}
          note={(soda) => {
            const other = test.entries.find((entry) => productKey(saved(entry)) === productKey(soda))
            return other && { text: 'I luke ' + doorNumber(test, other.date), blocked: true }
          }}
          onPick={put}
          onNew={setAdding}
          onClose={close}
        >
          {picking.bonus && (
            <Field label="Dag">
              <select
                value={picking.date}
                onChange={(event) => setPicking({ ...picking, date: event.currentTarget.value })}
              >
                {slots.map((day) => (
                  <option key={day.date} value={day.date}>
                    {`Luke ${day.door} · ${dateLabel(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}`}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </SodaPicker>
      )}
      {adding && (
        <NewSoda
          start={adding}
          options={p.state.options}
          products={p.state.products}
          addColor={p.state.user?.role === 'admin' ? colorAdder(p) : undefined}
          busy={busy}
          error={error}
          onAdd={put}
          onClose={() => setAdding(undefined)}
        />
      )}
    </section>
  )
}
