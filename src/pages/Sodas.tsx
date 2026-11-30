import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronsUpDown,
  Info,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { SodaOptions, TasteTest } from '../../shared/types'
import { brandsOf } from '../../shared/products'
import { count, criteria, dateLabel, mean, points } from '../format'
import { canManage, doorNumber, links, testStatus } from '../model'
import type { PageProps } from '../model'
import { Bottle, Button, EmptyState, Field, RankMedal, SodaMeta, SubTabs, cls } from '../ui'
import {
  activeFilters,
  calendarLabels,
  chronological,
  filtered,
  label,
  noFilters,
  rowKey,
  seriesColors,
  sorted,
  tastings,
} from './sodas-data'
import type { Filters, Level, SodaRow, Sort, SortKey, Tasting } from './sodas-data'
import './sodas.css'

const levels: { key: Level; label: string }[] = [
  { key: 'produkt', label: 'Produkt' },
  { key: 'navn', label: 'Merke og navn' },
  { key: 'merke', label: 'Merke' },
]

const sortNames: Record<SortKey, string> = {
  rank: 'plass',
  name: 'brus',
  calendars: 'kalendere',
  ratings: 'vurderinger',
  taste: 'smak',
  texture: 'konsistens',
  christmas: 'julescore',
  average: 'poeng',
}

// `first` is the direction of the first click: best first for values, natural order for the rest.
const columns: { key: SortKey; label: string; first: Sort['dir']; className: string }[] = [
  { key: 'rank', label: 'Plass', first: 'asc', className: 'col-rank' },
  { key: 'name', label: 'Brus', first: 'asc', className: 'col-soda' },
  { key: 'calendars', label: 'Kalendere', first: 'desc', className: 'num col-cals' },
  { key: 'ratings', label: 'Vurderinger', first: 'desc', className: 'num col-count' },
  ...criteria.map(([key, label]) => ({ key, label, first: 'desc' as const, className: 'num col-crit' })),
  { key: 'average', label: 'Poeng', first: 'desc', className: 'num col-points' },
]

const maxCompare = 6
const filterKeys = ['q', 'kalender', 'merke', 'farge', 'sukker', 'emballasje', 'min']

function readView(query: Record<string, string>) {
  const level: Level = query.vis === 'navn' || query.vis === 'merke' ? query.vis : 'produkt'
  const filters: Filters = {
    query: query.q ?? '',
    calendars: 'kalender' in query ? query.kalender.split(',').filter(Boolean) : null,
    brand: query.merke ?? '',
    color: query.farge ?? '',
    sugar: query.sukker ?? '',
    container: query.emballasje ?? '',
    minRatings: Math.max(1, Number.parseInt(query.min ?? '', 10) || 1),
  }
  const key = (Object.keys(sortNames) as SortKey[]).find((k) => sortNames[k] === query.sorter)
  const sort: Sort = key
    ? { key, dir: query.retning === 'synkende' ? 'desc' : 'asc' }
    : { key: 'rank', dir: 'asc' }
  const selected = (query.valgt ?? '')
    .split(',')
    .filter(Boolean)
    .map((key) => {
      try {
        return decodeURIComponent(key)
      } catch {
        return key
      }
    })
  return { level, filters, sort, selected }
}

// Values found on the sodas, in the order of the admin's list, then the rest alphabetically.
function choices(values: string[], list: { name: string }[]) {
  const seen = new Map<string, string>()
  for (const value of values) {
    const key = value.trim().toLocaleLowerCase('nb')
    if (key && !seen.has(key)) seen.set(key, value.trim())
  }
  const position = (value: string) => {
    const i = list.findIndex((o) => o.name.toLocaleLowerCase('nb') === value.toLocaleLowerCase('nb'))
    return i < 0 ? list.length : i
  }
  return [...seen.values()].sort((a, b) => position(a) - position(b) || a.localeCompare(b, 'nb'))
}

function Missing({ text = 'ingen poeng' }: { text?: string }) {
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{text}</span>
    </>
  )
}

function Crit({ label, value }: { label: string; value: number | null }) {
  return (
    <td role="cell" className="num col-crit">
      <span className="sd-crit-label" aria-hidden="true">
        {label}
      </span>
      {value == null ? <Missing /> : points(value)}
    </td>
  )
}

// One dot per calendar on a 0–10 track: earlier calendars hollow, the latest filled.
function DotStrip({ row, labels }: { row: SodaRow; labels: Map<string, string> }) {
  const text = row.calendars
    .map((c) => labels.get(c.test.id) + ': ' + points(c.average))
    .join(' · ')
  const x = (value: number) => 6 + value * 9.2
  return (
    <span className="sd-strip" title={text}>
      <svg viewBox="0 0 104 20" aria-hidden="true">
        <line className="sd-strip-track" x1={x(0)} x2={x(10)} y1="10" y2="10" />
        {[0, 5, 10].map((tick) => (
          <line key={tick} className="sd-strip-tick" x1={x(tick)} x2={x(tick)} y1="6" y2="14" />
        ))}
        {row.calendars.map((c, i) => (
          <circle
            key={c.test.id}
            className={i === row.calendars.length - 1 ? 'sd-strip-last' : 'sd-strip-dot'}
            cx={x(c.average)}
            cy="10"
            r="4"
          />
        ))}
      </svg>
      <span className="sr-only">{text}</span>
    </span>
  )
}

// ---- The compare chart ----

const shapes = [
  (x: number, y: number) => `M${x - 5.5} ${y}a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z`,
  (x: number, y: number) => `M${x - 5} ${y - 5}h10v10h-10Z`,
  (x: number, y: number) => `M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}L${x - 7} ${y}Z`,
  (x: number, y: number) => `M${x} ${y - 6.5}L${x + 6.5} ${y + 5}H${x - 6.5}Z`,
  (x: number, y: number) => `M${x} ${y + 6.5}L${x + 6.5} ${y - 5}H${x - 6.5}Z`,
  (x: number, y: number) =>
    `M${x - 2.5} ${y - 6.5}h5v4h4v5h-4v4h-5v-4h-4v-5h4Z`,
]

function Marker({ shape, color, x = 8, y = 8 }: { shape: number; color: string; x?: number; y?: number }) {
  return <path d={shapes[shape](x, y)} fill={color} className="sd-marker" />
}

const truncate = (text: string, max: number) =>
  text.length > max ? text.slice(0, Math.max(1, max - 1)).trimEnd() + '…' : text

function CompareChart({
  rows,
  calendars,
  labels,
  hidden,
  onRemove,
  onClear,
}: {
  rows: SodaRow[]
  calendars: TasteTest[]
  labels: Map<string, string>
  hidden: number
  onRemove: (row: SodaRow) => void
  onClear: () => void
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  useLayoutEffect(() => {
    const element = frame.current!
    const measure = () => setWidth(Math.max(240, Math.floor(element.clientWidth)))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const colors = seriesColors(rows.map((row) => row.latest.entry.color))
  const n = calendars.length
  const narrow = width < 520
  const labelSpace = Math.round(Math.min(150, width * (narrow ? 0.3 : 0.22)))
  // More than six calendars scroll inside the frame instead of squeezing.
  const W = n > 6 ? Math.max(width, 36 + labelSpace + n * 88) : width
  const H = 280
  const top = 18
  const bottom = 40
  const left = 34
  const step = (W - left - labelSpace) / n
  const xAt = (i: number) => left + step * (i + 0.5)
  const yAt = (value: number) => top + ((10 - value) / 10) * (H - top - bottom)

  const series = rows.map((row, i) => {
    const values = calendars.map(
      (test) => row.calendars.find((c) => c.test.id === test.id)?.average ?? null,
    )
    const last = values.findLastIndex((v) => v != null)
    return { row, color: colors[i], shape: i, values, last }
  })

  // Direct labels after each series' last point, pushed apart where they would overlap.
  const tags = series
    .map((s) => ({ s, x: xAt(s.last) + 12, y: yAt(s.values[s.last]!) }))
    .sort((a, b) => a.x - b.x || a.y - b.y)
  tags.forEach((tag, i) => {
    const prev = tags.slice(0, i).filter((t) => Math.abs(t.x - tag.x) < 1)
    for (const t of prev) if (tag.y - t.y < 16) tag.y = t.y + 16
  })
  const overflow = Math.max(0, ...tags.map((t) => t.y - (H - bottom + 4)))
  for (const t of tags) t.y -= overflow

  return (
    <section className="card sd-chart" aria-labelledby="sd-chart-title">
      <div className="card-head">
        <h2 id="sd-chart-title">Poeng per kalender</h2>
        <Button variant="quiet" compact onClick={onClear}>
          Fjern alle
        </Button>
      </div>
      <ul className="sd-legend" aria-label="Valgte bruser">
        {series.map((s) => (
          <li key={s.row.key}>
            <svg viewBox="0 0 28 16" aria-hidden="true">
              <line x1="0" x2="28" y1="8" y2="8" stroke={s.color} strokeWidth="2" />
              <Marker shape={s.shape} color={s.color} x={14} />
            </svg>
            <span>{label(s.row)}</span>
            <button
              type="button"
              className="sd-legend-remove"
              aria-label={'Fjern ' + label(s.row) + ' fra sammenligningen'}
              onClick={() => onRemove(s.row)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="sd-chart-frame" ref={frame} tabIndex={n > 6 ? 0 : undefined}>
        <svg
          className="sd-chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          preserveAspectRatio="xMinYMin meet"
          role="group"
          aria-label="Poeng per kalender for de valgte brusene, fra 0 til 10"
        >
          {Array.from({ length: 11 }, (_, v) => (
            <line
              key={v}
              className={v % 5 ? 'sd-grid-minor' : 'sd-grid'}
              x1={left}
              x2={W - labelSpace + 8}
              y1={yAt(v)}
              y2={yAt(v)}
            />
          ))}
          {[0, 5, 10].map((v) => (
            <text key={v} className="sd-axis" x={left - 10} y={yAt(v) + 4} textAnchor="end">
              {v}
            </text>
          ))}
          {calendars.map((test, i) => (
            <text key={test.id} className="sd-axis" x={xAt(i)} y={H - 14} textAnchor="middle">
              <title>{test.name}</title>
              {truncate(labels.get(test.id)!, Math.max(4, Math.floor(step / 7.5)))}
            </text>
          ))}
          {series.map((s) =>
            s.values.map((v, i) => {
              const next = s.values[i + 1]
              if (v == null || next == null) return null
              return (
                <line
                  key={s.row.key + i}
                  className="sd-series-line"
                  stroke={s.color}
                  x1={xAt(i)}
                  y1={yAt(v)}
                  x2={xAt(i + 1)}
                  y2={yAt(next)}
                />
              )
            }),
          )}
          {series.map((s) =>
            s.values.map((v, i) => {
              if (v == null) return null
              const text = `${label(s.row)}, ${labels.get(calendars[i].id)}: ${points(v)} poeng`
              return (
                <g key={s.row.key + i} className="sd-mark" tabIndex={0} role="img" aria-label={text}>
                  <title>{text}</title>
                  <circle className="sd-mark-ring" cx={xAt(i)} cy={yAt(v)} r="11" />
                  <Marker shape={s.shape} color={s.color} x={xAt(i)} y={yAt(v)} />
                  <text className="sd-mark-value" x={xAt(i) - 14} y={yAt(v) + 4} textAnchor="end">
                    {points(v)}
                  </text>
                </g>
              )
            }),
          )}
          {tags.map((t) => (
            <text key={t.s.row.key} className="sd-tag" x={t.x} y={t.y + 4}>
              {truncate(label(t.s.row), Math.max(6, Math.floor((W - t.x - 4) / 7.4)))}
            </text>
          ))}
        </svg>
      </div>
      {hidden > 0 && (
        <p className="muted small">
          {count(hidden, 'valgt brus er', 'valgte bruser er')} skjult av filteret.
        </p>
      )}
      <details className="sd-chart-table">
        <summary>Vis som tabell</summary>
        <div className="table-wrap">
          <table className="table compact">
            <caption className="sr-only">Poeng per kalender for de valgte brusene</caption>
            <thead>
              <tr>
                <th scope="col">Brus</th>
                {calendars.map((test) => (
                  <th scope="col" className="num" key={test.id}>
                    {labels.get(test.id)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.row.key}>
                  <th scope="row">{label(s.row)}</th>
                  {s.values.map((v, i) => (
                    <td className="num" key={calendars[i].id}>
                      {v == null ? <Missing text="ikke smakt" /> : points(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

// ---- Filters ----

function CalendarPicker({
  all,
  chosen,
  onChange,
}: {
  all: TasteTest[]
  chosen: string[] | null
  onChange: (ids: string[] | null) => void
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (event: Event) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  const on = (id: string) => !chosen || chosen.includes(id)
  const picked = all.filter((test) => on(test.id)).length
  const summary = picked === all.length ? 'Alle' : picked ? `${picked} av ${all.length}` : 'Ingen'
  return (
    <div className="field sd-calendars">
      <span className="sd-label" aria-hidden="true">
        Kalender
      </span>
      <details
        ref={ref}
        className="sd-pop"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !ref.current?.open) return
          ref.current.open = false
          ref.current.querySelector('summary')?.focus()
        }}
      >
        <summary>
          <span className="sr-only">Kalender: </span>
          {summary}
        </summary>
        <fieldset className="sd-pop-panel">
          <legend className="sr-only">Kalendere som tas med</legend>
          {all.map((test) => (
            <label key={test.id} className="sd-check">
              <input
                type="checkbox"
                checked={on(test.id)}
                onChange={() => {
                  const ids = all
                    .filter((t) => (t.id === test.id ? !on(t.id) : on(t.id)))
                    .map((t) => t.id)
                  onChange(ids.length === all.length ? null : ids)
                }}
              />
              <span>{test.name}</span>
            </label>
          ))}
        </fieldset>
      </details>
    </div>
  )
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  // A value from the link that no soda in view has stays selectable, so the filter can be seen and undone.
  const list = value && !options.some((o) => o.toLocaleLowerCase('nb') === value.toLocaleLowerCase('nb'))
    ? [value, ...options]
    : options
  return (
    <Field label={label}>
      <select
        value={list.find((o) => o.toLocaleLowerCase('nb') === value.toLocaleLowerCase('nb')) ?? ''}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Alle</option>
        {list.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </Field>
  )
}

// ---- Row detail ----

function Detail({
  row,
  labels,
  variants,
}: {
  row: SodaRow
  labels: Map<string, string>
  variants: boolean
}) {
  return (
    <div className="sd-detail-body">
      <p className="small muted">
        Best i {labels.get(row.best.test.id)} med {points(row.best.average)} poeng
        {row.calendars.length > 1 &&
          ` · sist smakt i ${labels.get(row.calendars[row.calendars.length - 1].test.id)}`}
      </p>
      <div className="table-wrap">
        <table className="table compact sd-tastings">
          <caption className="sr-only">Hver smaking av {label(row)}</caption>
          <thead>
            <tr>
              <th scope="col">Kalender</th>
              <th scope="col">Luke</th>
              {variants && <th scope="col">Variant</th>}
              <th scope="col" className="num">
                Vurderinger
              </th>
              {criteria.map(([key, name]) => (
                <th scope="col" className="num" key={key}>
                  {name}
                </th>
              ))}
              <th scope="col" className="num">
                Poeng
              </th>
            </tr>
          </thead>
          <tbody>
            {row.tastings.map((t: Tasting) => {
              const total = t.scores.reduce(
                (sum, s) => sum + (s.taste + s.texture + s.christmas) / 3,
                0,
              )
              return (
                <tr key={t.test.id + t.entry.id}>
                  <td title={t.test.name}>{labels.get(t.test.id)}</td>
                  <td>
                    <a className="link" href={links.day(t.test.id, t.entry.date)}>
                      Luke {doorNumber(t.test, t.entry.date)}
                      <span className="sd-date"> · {dateLabel(t.entry.date)}</span>
                    </a>
                  </td>
                  {variants && (
                    <td className="sd-variant">
                      {t.entry.name}
                      <SodaMeta entry={t.entry} />
                    </td>
                  )}
                  <td className="num">{t.scores.length}</td>
                  {criteria.map(([key]) => (
                    <td className="num" key={key}>
                      {points(mean(t.scores, key)!)}
                    </td>
                  ))}
                  <td className="num sd-detail-points">{points(total / t.scores.length)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---- Page ----

export default function Sodas(p: PageProps) {
  const id = useId()
  const [open, setOpen] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const query = p.route.query
  const { level, filters, sort, selected } = readView(query)

  function href(changes: Record<string, string | null>) {
    const next: Record<string, string> = { ...query }
    for (const [key, value] of Object.entries(changes)) {
      if (value == null || (value === '' && key !== 'kalender')) delete next[key]
      else next[key] = value
    }
    return links.sodas(next)
  }
  const update = (changes: Record<string, string | null>, replace = false) =>
    p.go(href(changes), replace)
  const reset = () => update(Object.fromEntries(filterKeys.map((key) => [key, null])))

  const all = tastings(p.tests, (test) => canManage(test, p.state.user), p.today)

  if (!p.tests.length)
    return (
      <Shell p={p}>
        <EmptyState
          title="Ingen kalendere ennå"
          action={
            p.state.user && (
              <a className="button" href={links.create}>
                Ny kalender
              </a>
            )
          }
        >
          Når en kalender har fått sine første poeng, samles alle brusene her, og du kan se hvordan
          de står seg mot hverandre på tvers av år.
        </EmptyState>
      </Shell>
    )
  if (!all.length) {
    const running = p.tests.find((test) => testStatus(test, p.today) === 'running')
    return (
      <Shell p={p}>
        <EmptyState
          title="Ingen vurderinger ennå"
          action={
            <a className="button" href={running ? links.test(running.id) : links.home}>
              {running ? 'Åpne ' + running.name : 'Se kalenderne'}
            </a>
          }
        >
          Brusene dukker opp her når noen ved bordet har gitt poeng. Da kan du sortere, filtrere og
          sammenligne dem på tvers av kalendere.
        </EmptyState>
      </Shell>
    )
  }

  const tests = [...new Set(all.map((t) => t.test))].sort(chronological)
  const labels = calendarLabels(tests)
  const inCalendars = all.filter((t) => !filters.calendars || filters.calendars.includes(t.test.id))
  const options: SodaOptions = p.state.options
  const view = filtered(all, level, filters)
  const rows = sorted(view.rows, sort)
  const active = activeFilters(filters)
  const shownTests = [...new Set(view.tastings.map((t) => t.test))].sort(chronological)
  const chartLabels = calendarLabels(shownTests)

  const picked = selected.flatMap((key) => view.rows.find((row) => row.key === key) ?? [])
  const missing = selected.filter((key) => !view.rows.some((row) => row.key === key)).length
  const setSelection = (keys: string[]) =>
    update({ valgt: keys.length ? keys.map(encodeURIComponent).join(',') : null })
  function toggle(row: SodaRow) {
    if (selected.includes(row.key)) return setSelection(selected.filter((key) => key !== row.key))
    if (selected.length >= maxCompare) {
      p.notify(`Du kan sammenligne opptil seks bruser. Fjern en først.`, true)
      return
    }
    setSelection([...selected, row.key])
  }

  const productCount = new Set(view.tastings.map((t) => rowKey(t, 'produkt'))).size
  const brandCount = new Set(view.tastings.map((t) => rowKey(t, 'merke'))).size
  const ratingCount = view.tastings.reduce((sum, t) => sum + t.scores.length, 0)

  return (
    <Shell p={p}>
      <div className="sd-top">
        <p className="sd-summary" role="status">
          {view.rows.length ? (
            <>
              {count(productCount, 'produkt', 'produkter')} fra{' '}
              {count(brandCount, 'merke', 'merker')}, {count(view.tastings.length, 'smaking', 'smakinger')}{' '}
              og {count(ratingCount, 'vurdering', 'vurderinger')} fra{' '}
              {count(shownTests.length, 'kalender', 'kalendere')}.
            </>
          ) : (
            'Ingen bruser passer filteret.'
          )}
        </p>
        <SubTabs
          label="Vis"
          current={level}
          items={levels.map((item) => ({
            key: item.key,
            label: item.label,
            href: href({ vis: item.key === 'produkt' ? null : item.key, valgt: null }),
          }))}
        />
      </div>

      <section className={cls('sd-filters', filtersOpen && 'open')} aria-label="Filter">
        <button
          type="button"
          className="button secondary sd-filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls={id + '-filters'}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          Filter
          {active > 0 && (
            <span className="chip solid">
              {active}
              <span className="sr-only"> aktive</span>
            </span>
          )}
          <ChevronDown className="sd-chevron" size={16} aria-hidden="true" />
        </button>
        <div className="sd-filter-grid" id={id + '-filters'}>
          <div className="field sd-search">
            <label htmlFor={id + '-q'}>Søk</label>
            <div className="search-field">
              <Search size={18} aria-hidden="true" />
              <input
                id={id + '-q'}
                type="search"
                placeholder="Merke eller navn"
                value={filters.query}
                onChange={(event) => update({ q: event.target.value || null }, true)}
              />
            </div>
          </div>
          <CalendarPicker
            all={tests}
            chosen={filters.calendars}
            onChange={(ids) => update({ kalender: ids && ids.join(','), valgt: null })}
          />
          <Select
            label="Merke"
            value={filters.brand}
            options={brandsOf(inCalendars)}
            onChange={(value) => update({ merke: value })}
          />
          <Select
            label="Farge"
            value={filters.color}
            options={choices(inCalendars.map((t) => t.entry.color), options.colors)}
            onChange={(value) => update({ farge: value })}
          />
          <Select
            label="Sukker"
            value={filters.sugar}
            options={choices(inCalendars.map((t) => t.entry.sugar), options.sugars)}
            onChange={(value) => update({ sukker: value })}
          />
          <Select
            label="Emballasje"
            value={filters.container}
            options={choices(inCalendars.map((t) => t.entry.container), options.containers)}
            onChange={(value) => update({ emballasje: value })}
          />
          <Field label="Minst antall vurderinger">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={query.min ?? '1'}
              onChange={(event) => {
                const value = event.target.value
                if (/^\d*$/.test(value)) update({ min: value === '1' ? null : value }, true)
              }}
            />
          </Field>
          {active > 0 && (
            <Button variant="quiet" className="sd-reset" onClick={reset}>
              <X size={16} aria-hidden="true" />
              Nullstill
            </Button>
          )}
        </div>
      </section>

      {picked.length > 0 && view.rows.length > 0 && (
        <CompareChart
          rows={picked}
          calendars={shownTests}
          labels={chartLabels}
          hidden={missing}
          onRemove={(row) => setSelection(selected.filter((key) => key !== row.key))}
          onClear={() => setSelection([])}
        />
      )}

      {!view.rows.length ? (
        <EmptyState
          title="Ingen bruser passer filteret"
          action={
            <Button variant="secondary" onClick={reset}>
              Nullstill
            </Button>
          }
        >
          Prøv et annet søk, flere kalendere eller færre vurderinger som krav.
        </EmptyState>
      ) : (
        <div className="table-wrap sd-wrap">
          <table className="table sd-table" role="table">
            <caption className="sr-only">
              Alle bruser du kan se, rangert etter poeng: snittet av smak, konsistens og julescore
              over alle vurderinger.
            </caption>
            <thead role="rowgroup">
              <tr role="row" data-label="Sorter etter">
                {columns.map((column) => {
                  const current = sort.key === column.key
                  const Icon = !current ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
                  return (
                    <th
                      key={column.key}
                      role="columnheader"
                      scope="col"
                      className={column.className}
                      aria-sort={current ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const dir = !current ? column.first : sort.dir === 'asc' ? 'desc' : 'asc'
                          const plain = column.key === 'rank' && dir === 'asc'
                          update({
                            sorter: plain ? null : sortNames[column.key],
                            retning: plain ? null : dir === 'asc' ? 'stigende' : 'synkende',
                          })
                        }}
                      >
                        {column.label}
                        <Icon size={14} aria-hidden="true" />
                      </button>
                    </th>
                  )
                })}
                <th role="columnheader" scope="col" className="col-trend">
                  <span title="Poeng per kalender på en skala fra 0 til 10. Den fylte prikken er den siste.">
                    Utvikling
                  </span>
                </th>
                <th role="columnheader" scope="col" className="col-pick">
                  Sammenlign
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map((row) => {
                const expanded = open === row.key
                const detail = id + '-d-' + rows.indexOf(row)
                const chosen = selected.includes(row.key)
                return [
                  <tr
                    role="row"
                    key={row.key}
                    className={cls('sd-row', row.rank === 1 && 'sd-first', expanded && 'is-open')}
                  >
                    <td role="cell" className="col-rank">
                      <RankMedal rank={row.rank ?? undefined} />
                    </td>
                    <th role="rowheader" scope="row" className="col-soda">
                      <div className="sd-soda">
                        <Bottle entry={row.latest.entry} testId={row.latest.test.id} />
                        <span className="sd-soda-text">
                          <button
                            type="button"
                            className="sd-name"
                            aria-expanded={expanded}
                            aria-controls={expanded ? detail : undefined}
                            onClick={() => setOpen(expanded ? null : row.key)}
                          >
                            <span>
                              <b>{row.brand}</b>
                              {row.name && ' ' + row.name}{' '}
                              <ChevronDown className="sd-chevron" size={16} aria-hidden="true" />
                            </span>
                          </button>
                          {row.products === 1 ? (
                            <SodaMeta entry={row.latest.entry} />
                          ) : (
                            <span className="sd-sub">
                              {level === 'merke'
                                ? count(row.products, 'produkt', 'produkter')
                                : count(row.products, 'variant', 'varianter')}
                            </span>
                          )}
                        </span>
                      </div>
                    </th>
                    <td role="cell" className="num col-cals">
                      {row.calendars.length}
                    </td>
                    <td role="cell" className="num col-count">
                      {row.ratings}
                    </td>
                    {criteria.map(([key, name]) => (
                      <Crit key={key} label={name} value={row[key]} />
                    ))}
                    <td role="cell" className="num col-points">
                      {row.average == null ? <Missing /> : points(row.average)}
                    </td>
                    <td role="cell" className="col-trend">
                      <DotStrip row={row} labels={labels} />
                    </td>
                    <td role="cell" className="col-pick">
                      <label className={cls('sd-pick', chosen && 'on')}>
                        <input type="checkbox" checked={chosen} onChange={() => toggle(row)} />
                        <span className="sr-only">Sammenlign {label(row)}</span>
                      </label>
                    </td>
                  </tr>,
                  expanded && (
                    <tr role="row" key={row.key + '-detail'} className="sd-detail">
                      <td role="cell" colSpan={columns.length + 2} id={detail}>
                        <Detail row={row} labels={labels} variants={row.products > 1} />
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  )
}

function Shell({ p, children }: { p: PageProps; children: ReactNode }) {
  return (
    <div className="stack sd-page">
      <div className="page-head">
        <h1>Bruser</h1>
        {p.demo && <span className="chip solid">Eksempel</span>}
      </div>
      {p.demo && (
        <div className="banner">
          <Info size={18} aria-hidden="true" />
          <span>Dette er brusene i eksempelkalenderen. Logg inn for å se familiens egne.</span>
          <a className="link" href={links.login}>
            {p.state.setupRequired ? 'Sett opp appen' : 'Logg inn'}
          </a>
        </div>
      )}
      {children}
    </div>
  )
}
