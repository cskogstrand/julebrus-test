import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import type { Entry, Score, TasteTest } from '../../shared/types'
import { criteria, criteriaOf, dateLabel, mean, points } from '../format'
import type { Criterion } from '../format'
import {
  aheadText,
  doorNumber,
  links,
  ranking,
  roundTable,
  scoreAverage,
  scoresFor,
  shows,
  testStatus,
  unscored,
  unsealed,
  visibleEntries,
} from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Bottle, DoorTab, EmptyState, RankMedal, Sealed, SodaMeta, SodaTitle, SubTabs, cls } from '../ui'
import { nextFor, sheetLink } from './left'
import './results.css'

// The sodas results are about: those this viewer may see that have opened or already have a score,
// in calendar order. Planned sodas stay on the calendar, also for the leader.
export function tasted(test: TasteTest, manage: boolean, today: string) {
  const scored = new Set(test.scores.map((score) => score.entryId))
  return visibleEntries(test, manage, today)
    .filter((entry) => entry.date <= today || scored.has(entry.id))
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus))
}

export function Missing({ text = 'ingen poeng' }: { text?: string }) {
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{text}</span>
    </>
  )
}

export const Unused = () => <span className="sr-only">brukes ikke</span>

// The soda as its character: portrait and name, linking to its day page. The link covers the
// whole row. `meta` is the standings row: the larger portrait and the soda's facts.
export function Soda({
  test,
  entry,
  door,
  meta,
  ahead,
}: {
  test: TasteTest
  entry: Entry
  door?: number
  meta?: boolean
  // What puts it ahead of a soda with the same points.
  ahead?: string
}) {
  return (
    <div className="res-soda">
      {door != null && <DoorTab n={door} />}
      <Bottle entry={entry} testId={test.id} size={meta ? 'm' : 's'} zoom />
      <span className="res-soda-text">
        <span>
          <a className="res-name" href={links.day(test.id, entry.date)}>
            <SodaTitle soda={entry} />
          </a>
          {entry.bonus && <span className="chip plain">Bonus</span>}
        </span>
        {meta && <SodaMeta entry={entry} />}
        {ahead && <small className="ahead">{ahead}</small>}
      </span>
    </div>
  )
}

// One criterion value. The label only shows where the table folds its rows into two lines. `unused`: the soda's
// calendars do not have the criterion, which is not the same as nobody having scored it.
export function Crit({
  label,
  value,
  unused,
}: {
  label: string
  value: number | null | undefined
  unused?: boolean
}) {
  if (unused)
    return (
      <td role="cell" className="num res-crit">
        <Unused />
      </td>
    )
  return (
    <td role="cell" className="num res-crit">
      <span className="res-crit-label" aria-hidden="true">
        {label}
      </span>
      {value == null ? <Missing /> : points(value)}
    </td>
  )
}

export interface Sort<K extends string> {
  key: K
  dir: 'asc' | 'desc'
}

// `first` is the direction of the first click: best first for values, natural order for the rest.
export interface Column<K extends string> {
  key: K
  label: string
  first: 'asc' | 'desc'
  className: string
}

type SortKey = 'rank' | 'door' | 'name' | Criterion | 'average'
export type ResultSort = Sort<SortKey>
export const columns: Column<SortKey>[] = [
  { key: 'rank', label: 'Plass', first: 'asc', className: 'col-rank' },
  { key: 'door', label: 'Luke', first: 'asc', className: 'col-door' },
  { key: 'name', label: 'Brus', first: 'asc', className: 'col-soda' },
  ...criteria.map(([key, label]) => ({ key, label, first: 'desc' as const, className: 'num' })),
  { key: 'average', label: 'Snitt', first: 'desc', className: 'num col-points' },
]

// The calendar's own criteria. Calendars from before "Lukt" have no points for it: one nobody has scored gets no
// column.
export const criteriaIn = (test: TasteTest) =>
  criteriaOf(test).filter(([key]) => test.scores.some((score) => score[key] != null))
export const columnsIn = (test: TasteTest, all: Column<SortKey>[]) =>
  all.filter(({ key }) => criteriaIn(test).some(([k]) => k === key) || !criteria.some(([k]) => k === key))

interface Row {
  entry: Entry
  // Position in the calendar.
  order: number
  scores: Score[]
  rank: number | null
  ahead?: string
  smell: number | null
  taste: number | null
  texture: number | null
  christmas: number | null
  average: number | null
  // The scores once the whole table is done, else none.
  open: Score[]
}

// What a sortable row needs: the soda, its calendar position and a value per sort column.
type Sortable = { entry: Entry; order: number } & Partial<
  Record<Exclude<SortKey, 'door' | 'name'>, number | null>
>

// Stable: equal rows keep their calendar order, and rows without a value come last in both
// directions.
export function sorted<T extends Sortable>(rows: T[], { key, dir }: ResultSort) {
  const pick = (row: T) =>
    key === 'door' ? row.order : key === 'name' ? row.entry.name : (row[key] ?? null)
  return [...rows].sort((a, b) => {
    const x = pick(a)
    const y = pick(b)
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    const order = typeof x === 'string' ? x.localeCompare(String(y), 'nb') : x - Number(y)
    return dir === 'asc' ? order : -order
  })
}

interface SortProps<K extends string> {
  columns: Column<K>[]
  sort: Sort<K>
  setSort: (sort: Sort<K>) => void
}

// ponytail: native select on narrow screens, the phone's own picker sheet is the modal.
// Without name and points: names are quicker to scan than to sort, and points order the rows as places do.
export function SortSelect<K extends string>({ columns, sort, setSort }: SortProps<K>) {
  return (
    <div className="res-sort">
      <label htmlFor="res-sort">Sorter etter</label>
      <select
        id="res-sort"
        value={sort.key}
        onChange={(event) => {
          const column = columns.find((c) => c.key === event.target.value)!
          setSort({ key: column.key, dir: column.first })
        }}
      >
        {columns
          .filter(({ key }) => key === sort.key || (key !== 'name' && key !== 'average'))
          .map((column) => (
            <option key={column.key} value={column.key}>
              {column.label}
            </option>
          ))}
      </select>
    </div>
  )
}

// The column headers as sort buttons: the first click sorts by `first`, the next turns it round.
export function SortHeads<K extends string>({ columns, sort, setSort }: SortProps<K>) {
  return columns.map((column) => {
    const active = sort.key === column.key
    const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
    return (
      <th
        key={column.key}
        role="columnheader"
        scope="col"
        className={column.className}
        aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          onClick={() =>
            setSort({
              key: column.key,
              dir: !active ? column.first : sort.dir === 'asc' ? 'desc' : 'asc',
            })
          }
        >
          {column.label}
          <Icon size={14} aria-hidden="true" />
        </button>
      </th>
    )
  })
}

const names = new Intl.ListFormat('nb')
// "lukt, smak og konsistens"
export const listed = (list: readonly (readonly [Criterion, string])[]) =>
  names.format(list.map(([, label]) => label.toLowerCase()))

function NoResults(p: TestPageProps) {
  const { test } = p
  const todays = visibleEntries(test, p.canManage, p.today).find((entry) => entry.date === p.today)
  const next = nextFor(p)
  const empty = !test.entries.length
  return (
    <EmptyState
      title={
        testStatus(test, p.today) === 'planned'
          ? 'Første luke åpner ' + dateLabel(test.startDate, { day: 'numeric', month: 'long' })
          : 'Ingen resultater ennå'
      }
      color={(next ?? todays)?.color}
      action={
        next ? (
          <a className="button" href={sheetLink(p, next)}>
            Gi poeng
          </a>
        ) : p.canManage && empty ? (
          <a className="button" href={links.setup(test.id)}>
            Legg inn brus
          </a>
        ) : todays ? (
          <a className="button secondary" href={links.day(test.id, p.today)}>
            Se hvem dere venter på
          </a>
        ) : (
          <a className="button secondary" href={links.test(test.id)}>
            Se lukene
          </a>
        )
      }
    >
      {empty && !p.canManage
        ? 'Testlederen legger inn brusene.'
        : `En brus får plass når alle rundt bordet er ferdige med den. Plassen går etter snittet av ${listed(criteriaOf(test))}.`}
    </EmptyState>
  )
}


// The sodas without a place yet, oldest first, with who the table is waiting for. Never their points.
function Unscored({ p }: { p: TestPageProps }) {
  const { test } = p
  const rows = unscored(test, p.today)
  if (!rows.length) return null
  return (
    <section className="card res-missing" aria-labelledby="res-missing">
      <h2 id="res-missing">Mangler poeng ({rows.length})</h2>
      <ul>
        {rows.map(({ entry, missing }) => {
          const table = roundTable(test, entry.id).length
          const given = table - missing.length
          return (
            <li key={entry.id}>
              <div>
                <Soda test={test} entry={entry} door={doorNumber(test, entry.date)} />
                <p>
                  {!given
                    ? 'Ingen har smakt'
                    : missing.length > 3
                      ? `${given} av ${table} har gitt poeng`
                      : `${given} av ${table} · mangler ${names.format(missing.map((person) => person.name))}`}
                </p>
              </div>
              {missing.some((person) => person.id === p.me?.id) && (
                <a className="link" href={links.day(test.id, entry.date, { entryId: entry.id, participantId: p.me!.id })}>
                  Gi poeng
                  <span className="sr-only"> til {entry.name}</span>
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Summary({ scores }: { scores: Score[] }) {
  return (
    <section className="card res-summary" aria-labelledby="res-summary">
      <h2 id="res-summary">Snitt for hele kalenderen</h2>
      <ul>
        {criteria.map(([key, label]) => {
          const value = mean(scores, key)
          if (value == null) return null
          return (
            <li key={key}>
              <span>{label}</span>
              <span className="res-meter" aria-hidden="true">
                <span style={{ width: value * 10 + '%' }} />
              </span>
              <b className="num">{points(value)}</b>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function Results(p: TestPageProps) {
  const { test } = p
  const [sort, setSort] = useState<ResultSort>({ key: 'rank', dir: 'asc' })

  const places = ranking(test, p.canManage, p.today)
  const standing = new Map(places.map((s) => [s.entryId, s]))
  const rows: Row[] = tasted(test, p.canManage, p.today).map((entry, order) => {
    const scores = scoresFor(test, entry.id)
    const open = unsealed(test, entry.id) ? scores : []
    const place = standing.get(entry.id)
    return {
      entry,
      order,
      scores,
      open,
      rank: place?.rank ?? null,
      ahead: place && aheadText(place, places),
      smell: mean(open, 'smell'),
      taste: mean(open, 'taste'),
      texture: mean(open, 'texture'),
      christmas: mean(open, 'christmas'),
      average: place?.average ?? null,
    }
  })
  if (!rows.length) return <NoResults {...p} />
  // Your own column first, so it is in view on a phone.
  const people = [...test.participants].sort((a, b) => Number(b.id === p.me?.id) - Number(a.id === p.me?.id))
  const matrix = p.route.query.visning === 'deltakere'
  const shown = criteriaIn(test)
  const shownColumns = columnsIn(test, columns)

  return (
    <div className="stack">
      <h2 className="sr-only">{matrix ? 'Poeng per deltaker' : 'Stillingen'}</h2>
      <SubTabs
        label="Visning"
        current={matrix ? 'deltakere' : 'stilling'}
        items={[
          { key: 'stilling', label: 'Stilling', href: links.results(test.id) },
          { key: 'deltakere', label: 'Per deltaker', href: links.byPerson(test.id) },
        ]}
      />

      {matrix ? (
        <div className="table-wrap res-matrix-wrap">
          <table className="table res-matrix">
            <caption className="sr-only">
              Poengene hver deltaker har gitt hver brus. Beste brus først.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="col-soda">
                  Brus
                </th>
                {people.map((person) => (
                  <th scope="col" className="num" key={person.id}>
                    <a href={links.people(test.id, person.id)} title={person.name}>
                      <Avatar name={person.name} userId={person.userId} />
                      <span>{person.name}</span>
                    </a>
                  </th>
                ))}
                <th scope="col" className="num col-points">
                  Snitt
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted(rows, { key: 'rank', dir: 'asc' }).map((row) => (
                <tr key={row.entry.id}>
                  <th scope="row" className="col-soda">
                    <Soda
                      test={test}
                      entry={row.entry}
                      door={doorNumber(test, row.entry.date)}
                      ahead={row.ahead}
                    />
                  </th>
                  {people.map((person) => {
                    const score = row.scores.find((s) => s.participantId === person.id)
                    return (
                      <td className="num" key={person.id}>
                        {!score ? (
                          <Missing />
                        ) : shows(test, score, p.me?.id) ? (
                          points(scoreAverage(score))
                        ) : (
                          <Sealed short />
                        )}
                      </td>
                    )
                  })}
                  <td className="num col-points">
                    <span className="res-place">
                      {row.rank != null && <RankMedal rank={row.rank} />}
                      {row.average != null ? points(row.average) : row.scores.length ? <Sealed lock /> : <Missing />}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {standing.size ? (
            <div className="table-wrap res-wrap">
              <SortSelect columns={shownColumns} sort={sort} setSort={setSort} />
              <table className="table res-table res-standings" role="table">
                <caption className="sr-only">
                  Stillingen, etter snittet av {listed(shown)}. Ved likt snitt teller smak først.
                </caption>
                <thead role="rowgroup">
                  <tr role="row">
                    <SortHeads columns={shownColumns} sort={sort} setSort={setSort} />
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {sorted(rows.filter((row) => row.rank != null), sort).map((row) => (
                    <tr role="row" key={row.entry.id} className={cls(row.rank! <= 3 && 'res-top-' + row.rank)}>
                      <td role="cell" className="col-rank">
                        <RankMedal rank={row.rank!} />
                      </td>
                      <td role="cell" className="col-door">
                        <DoorTab n={doorNumber(test, row.entry.date)} />
                      </td>
                      <th role="rowheader" scope="row" className="col-soda">
                        <Soda test={test} entry={row.entry} meta ahead={row.ahead} />
                      </th>
                      {shown.map(([key, label]) => (
                        <Crit key={key} label={label} value={row[key]} />
                      ))}
                      <td role="cell" className="num col-points">
                        {points(row.average!)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <NoResults {...p} />
          )}
          <Unscored p={p} />
          {standing.size > 0 && <Summary scores={rows.flatMap((row) => row.open)} />}
        </>
      )}
    </div>
  )
}
