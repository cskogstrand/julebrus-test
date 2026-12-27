import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import type { TasteTest } from '../../shared/types'
import { count, criteria, mean, points } from '../format'
import { aheadText, average, canManage, doorNumber, links, scoreAverage, testStatus } from '../model'
import type { PageProps } from '../model'
import { Bottle, Button, EmptyState, RankMedal, SodaMeta, SodaTitle, SubTabs, cls } from '../ui'
import { Podium } from './Podium'
import { Crit, Missing, SortHeads, SortSelect, Unused, listed } from './Results'
import type { Column } from './Results'
import { calendarLabels, chronological, filtered, label, readView, sortNames, sorted, tastings, uses } from './sodas-data'
import type { SodaRow, Sort, SortKey } from './sodas-data'
import './sodas.css'

const columns: Column<SortKey>[] = [
  { key: 'rank', label: 'Plass', first: 'asc', className: 'col-rank' },
  { key: 'name', label: 'Brus', first: 'asc', className: 'col-soda' },
  { key: 'calendars', label: 'Smakt i', first: 'desc', className: 'col-cals' },
  ...criteria.map(([key, label]) => ({ key, label, first: 'desc' as const, className: 'num' })),
  { key: 'average', label: 'Snitt', first: 'desc', className: 'num col-points' },
]
const mineColumn: Column<SortKey> = { key: 'mine', label: 'Du', first: 'desc', className: 'num col-mine' }

const byRank: Sort = { key: 'rank', dir: 'asc' }
const maxCompare = 6
const filterKeys = ['q', 'kalender', 'merke', 'farge', 'sukker', 'emballasje', 'min']

// Filters that only old links have: shown so they can be seen and removed.
const linkFilters: Record<string, string> = {
  merke: 'Merke',
  farge: 'Farge',
  sukker: 'Sukker',
  emballasje: 'Emballasje',
  min: 'Minste antall som har gitt poeng',
}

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
  const summary =
    picked === all.length ? 'Alle kalendere' : picked ? `${picked} av ${all.length} kalendere` : 'Ingen kalendere'
  return (
      <details
        ref={ref}
        className="sd-pop"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !ref.current?.open) return
          ref.current.open = false
          ref.current.querySelector('summary')?.focus()
        }}
      >
        <summary>{summary}</summary>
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
  )
}

// The chosen sodas side by side, a calendar per line.
function Compare({
  rows,
  calendars,
  labels,
  onRemove,
}: {
  rows: SodaRow[]
  calendars: TasteTest[]
  labels: Map<string, string>
  onRemove: (row: SodaRow) => void
}) {
  return (
    <div className="table-wrap">
      <table className="table compact sd-compare">
        <caption className="sr-only">Snitt per kalender for de valgte brusene</caption>
        <thead>
          <tr>
            <th scope="col">Kalender</th>
            {rows.map((row) => (
              <th scope="col" className="num" key={row.key}>
                <SodaTitle soda={{ name: row.brand, brand: row.brand, productName: row.name }} />
                <button type="button" aria-label={'Fjern ' + label(row) + ' fra sammenligningen'} onClick={() => onRemove(row)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {calendars.map((test) => (
            <tr key={test.id}>
              <th scope="row">{labels.get(test.id)}</th>
              {rows.map((row) => {
                const own = row.calendars.find((c) => c.test === test)
                return (
                  <td className="num" key={row.key}>
                    {own ? points(own.average) : <Missing text="ikke smakt" />}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---- Row detail ----

// Every tasting of the row. On a phone only the calendar, the points and your own fit.
function Detail({ row, labels, mine }: { row: SodaRow; labels: Map<string, string>; mine: boolean }) {
  const shown = criteria.filter(([key]) => row[key] != null)
  return (
    <table className="table compact sd-tastings">
      <caption className="sr-only">Snitt for {label(row)} per kalender</caption>
      <thead>
        <tr>
          <th scope="col">Kalender</th>
          <th scope="col" className="num sd-wide">
            Har gitt poeng
          </th>
          {shown.map(([key, name]) => (
            <th scope="col" className="num sd-wide" key={key}>
              {name}
            </th>
          ))}
          <th scope="col" className="num">
            Snitt
          </th>
          {mine && (
            <th scope="col" className="num">
              Du
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {row.tastings.map((t) => (
          <tr key={t.test.id + t.entry.id}>
            <th scope="row">
              {row.products > 1 && (
                <span className="sd-variant">
                  <SodaTitle soda={t.entry} /> <SodaMeta entry={t.entry} />
                </span>
              )}
              <a className="link" href={links.day(t.test.id, t.entry.date)}>
                {labels.get(t.test.id)}, luke {doorNumber(t.test, t.entry.date)}
              </a>
            </th>
            <td className="num sd-wide">{t.scores.length}</td>
            {shown.map(([key]) => {
              const value = mean(t.scores, key)
              return (
                <td className="num sd-wide" key={key}>
                  {!uses(t.test, key) ? <Unused /> : value == null ? <Missing /> : points(value)}
                </td>
              )
            })}
            <td className="num sd-strong">{points(average(t.scores)!)}</td>
            {mine && <td className="num sd-strong">{t.mine ? points(scoreAverage(t.mine)) : <Missing />}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---- Page ----

export default function Sodas(p: PageProps) {
  const id = useId()
  const [open, setOpen] = useState<string | null>(null)
  const compare = useRef<HTMLHeadingElement>(null)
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

  const all = tastings(p.tests, (test) => canManage(test, p.state.user), p.today, p.state.user?.id)

  if (!p.tests.length)
    return (
      <Shell>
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
          Her sammenligner du bruser fra alle kalenderne.
        </EmptyState>
      </Shell>
    )
  if (!all.length) {
    const running = p.tests.find((test) => testStatus(test, p.today) === 'running')
    return (
      <Shell>
        <EmptyState
          title="Ingen bruser er ferdige ennå"
          action={
            <a className="button" href={running ? links.test(running.id) : links.home}>
              {running ? 'Åpne ' + running.name : 'Se kalenderne'}
            </a>
          }
        >
          En brus kommer hit når alle rundt bordet har gitt poeng.
        </EmptyState>
      </Shell>
    )
  }

  const tests = [...new Set(all.map((t) => t.test))].sort(chronological)
  const labels = calendarLabels(tests)
  const view = filtered(all, level, filters)
  const shownCriteria = criteria.filter(([key]) => view.rows.some((row) => row[key] != null))
  // A link may sort by a criterion that none of the calendars shown here has.
  const noSuch = criteria.some(([key]) => key === sort.key) && !shownCriteria.some(([key]) => key === sort.key)
  const rows = sorted(view.rows, noSuch ? byRank : sort)
  const active = filterKeys.some((key) => key in query)
  // Old links may sort by the number of ratings, which no longer has a column of its own.
  const shownSort: Sort = noSuch ? byRank : sort.key === 'ratings' ? { ...sort, key: 'calendars' } : sort
  // A column with nothing to tell the sodas apart by stays away, unless they are sorted by it.
  const told = (key: SortKey, tells: (row: SodaRow) => boolean) =>
    shownSort.key === key || view.rows.some(tells)
  const mine = told('mine', (row) => row.mine != null)
  const cals = told('calendars', (row) => row.calendars.length > 1)
  const shownColumns = [...columns, ...(mine ? [mineColumn] : [])].filter(({ key }) =>
    key === 'calendars' ? cals : shownCriteria.some(([k]) => k === key) || !criteria.some(([k]) => k === key),
  )
  const top = level === 'produkt' && !filters.query && rows.length > 3 && shownSort.key === 'rank' && shownSort.dir === 'asc'
  const shownTests = [...new Set(view.tastings.map((t) => t.test))].sort(chronological)

  const picked = selected.flatMap((key) => view.rows.find((row) => row.key === key) ?? [])
  const hidden = selected.length - picked.length
  const setSelection = (keys: string[]) =>
    update({ valgt: keys.length ? keys.map(encodeURIComponent).join(',') : null }, true)
  function toggle(row: SodaRow) {
    if (selected.includes(row.key)) return setSelection(selected.filter((key) => key !== row.key))
    if (selected.length >= maxCompare) {
      p.notify(`Du kan sammenligne opptil seks bruser. Fjern en først.`, true)
      return
    }
    setSelection([...selected, row.key])
  }

  function setSort({ key, dir }: Sort) {
    const plain = key === 'rank' && dir === 'asc'
    update({
      sorter: plain ? null : sortNames[key],
      retning: plain ? null : dir === 'asc' ? 'stigende' : 'synkende',
    })
  }

  return (
    <Shell>
      <div className="sd-bar">
        <SubTabs
          label="Vis"
          current={level}
          items={[
            { key: 'produkt', label: 'Bruser', href: href({ vis: null, valgt: null }) },
            { key: 'merke', label: 'Merker', href: href({ vis: 'merke', valgt: null }) },
            // Only from old links.
            ...(level === 'navn' ? [{ key: 'navn', label: 'Merke og navn', href: href({}) }] : []),
          ]}
        />
        <div className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Søk etter merke eller brus"
            placeholder="Søk"
            autoComplete="off"
            autoCorrect="off"
            enterKeyHint="search"
            value={filters.query}
            onChange={(event) => update({ q: event.target.value || null }, true)}
          />
        </div>
        {(tests.length > 1 || filters.calendars) && (
          <CalendarPicker
            all={tests}
            chosen={filters.calendars}
            onChange={(ids) => update({ kalender: ids && ids.join(',') })}
          />
        )}
      </div>
      <p className="sr-only" role="status">
        {level === 'merke' ? count(rows.length, 'merke', 'merker') : count(rows.length, 'brus', 'bruser')}
      </p>
      {Object.keys(linkFilters).some((key) => query[key]) && (
        <div className="row">
          {Object.entries(linkFilters).map(
            ([key, name]) =>
              query[key] && (
                <Button key={key} variant="secondary" compact onClick={() => update({ [key]: null })}>
                  <span className="sr-only">Fjern filteret </span>
                  {name}: {query[key]}
                  <X size={16} aria-hidden="true" />
                </Button>
              ),
          )}
        </div>
      )}

      {top && (
        <Podium
          rows={rows.slice(0, 3).map((row) => ({
            entry: row.latest.entry,
            testId: row.latest.test.id,
            rank: row.rank!,
            average: row.average!,
            ahead: aheadText(row, rows),
          }))}
        />
      )}
      {!view.rows.length ? (
        <EmptyState
          title="Ingen bruser passer"
          action={
            active && (
              <Button variant="secondary" onClick={reset}>
                Fjern filtrene
              </Button>
            )
          }
        >
          Prøv et annet søk eller flere kalendere.
        </EmptyState>
      ) : (
        <div className="table-wrap sd-wrap">
          <SortSelect columns={shownColumns} sort={shownSort} setSort={setSort} />
          <table className="table sd-table" role="table">
            <caption className="sr-only">
              Alle bruser, etter snittet av {listed(shownCriteria)}.
            </caption>
            <thead role="rowgroup">
              <tr role="row">
                <SortHeads columns={shownColumns} sort={shownSort} setSort={setSort} />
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
                const ahead = aheadText(row, rows)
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
                        <Bottle entry={row.latest.entry} testId={row.latest.test.id} zoom />
                        <span className="sd-soda-text">
                          <button
                            type="button"
                            className="sd-name"
                            aria-expanded={expanded}
                            aria-controls={expanded ? detail : undefined}
                            onClick={() => setOpen(expanded ? null : row.key)}
                          >
                            <span>
                              <SodaTitle soda={{ name: row.brand, brand: row.brand, productName: row.name }} />{' '}
                              <ChevronDown className="sd-chevron" size={16} aria-hidden="true" />
                            </span>
                          </button>
                          {row.products === 1 ? (
                            <SodaMeta entry={row.latest.entry} />
                          ) : (
                            <span className="sd-sub">
                              {level === 'merke'
                                ? count(row.products, 'brus', 'bruser')
                                : count(row.products, 'utgave', 'utgaver')}
                            </span>
                          )}
                          {ahead && <small className="ahead">{ahead}</small>}
                        </span>
                      </div>
                    </th>
                    {cals && (
                      <td role="cell" className="col-cals">
                        {row.calendars.length > 1 && count(row.calendars.length, 'kalender', 'kalendere')}
                      </td>
                    )}
                    {shownCriteria.map(([key, name]) => (
                      <Crit
                        key={key}
                        label={name}
                        value={row[key]}
                        unused={!row.tastings.some((t) => uses(t.test, key))}
                      />
                    ))}
                    <td role="cell" className="num col-points">
                      {row.average == null ? <Missing /> : points(row.average)}
                    </td>
                    {mine && (
                      <td role="cell" className="num col-mine">
                        <span className="res-crit-label" aria-hidden="true">
                          Du
                        </span>
                        {row.mine == null ? <Missing /> : points(row.mine)}
                      </td>
                    )}
                    <td role="cell" className="col-pick">
                      <label className={cls('sd-pick', chosen && 'on')}>
                        <input type="checkbox" checked={chosen} onChange={() => toggle(row)} />
                        <span className="sr-only">Sammenlign {label(row)}</span>
                      </label>
                    </td>
                  </tr>,
                  expanded && (
                    <tr role="row" key={row.key + '-detail'} className="sd-detail">
                      <td role="cell" colSpan={shownColumns.length + 1} id={detail}>
                        <Detail row={row} labels={labels} mine={mine} />
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        </div>
      )}

      {selected.length > 0 && (
        <div className="sd-picked">
          <p role="status">
            {selected.length} valgt{hidden > 0 && `, ${hidden} skjult av filteret`}
          </p>
          {picked.length > 1 && (
            <Button
              onClick={() => {
                compare.current?.scrollIntoView({ block: 'start' })
                compare.current?.focus({ preventScroll: true })
              }}
            >
              Sammenlign
            </Button>
          )}
          <Button variant="quiet" onClick={() => setSelection([])}>
            Fjern<span className="sr-only"> valgte</span>
          </Button>
        </div>
      )}
      {picked.length > 1 && (
        <section className="stack tight" aria-labelledby={id + '-compare'}>
          <h2 id={id + '-compare'} ref={compare} tabIndex={-1} className="sd-compare-title">
            Snitt per kalender
          </h2>
          <Compare
            rows={picked}
            calendars={shownTests}
            labels={labels}
            onRemove={(row) => setSelection(selected.filter((key) => key !== row.key))}
          />
        </section>
      )}
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="stack sd-page">
      <div className="page-head">
        <h1>Alle bruser</h1>
      </div>
      {children}
    </div>
  )
}
