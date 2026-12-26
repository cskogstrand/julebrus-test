import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from 'lucide-react'
import type { Entry, Score, TasteTest } from '../../shared/types'
import { count, criteria, dateLabel, mean, points } from '../format'
import {
  doorNumber,
  links,
  ranking,
  roundTable,
  scoreAverage,
  scoresFor,
  shows,
  testStatus,
  unsealed,
  visibleEntries,
} from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Bottle, Button, DoorTab, EmptyState, RankMedal, Sealed, SodaMeta, SodaTitle, SubTabs, cls } from '../ui'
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

// The soda as its character: portrait and name, linking to its day page. The link covers the
// whole row. `meta` is the standings row: the larger portrait and the soda's facts.
export function Soda({
  test,
  entry,
  door,
  meta,
}: {
  test: TasteTest
  entry: Entry
  door?: number
  meta?: boolean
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
      </span>
    </div>
  )
}

// One criterion value. The label only shows where the table folds its rows into two lines.
export function Crit({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <td role="cell" className="num res-crit">
      <span className="res-crit-label" aria-hidden="true">
        {label}
      </span>
      {value == null ? <Missing /> : points(value)}
    </td>
  )
}

type SortKey = 'rank' | 'door' | 'name' | 'smell' | 'taste' | 'texture' | 'christmas' | 'count' | 'average'
export interface Sort {
  key: SortKey
  dir: 'asc' | 'desc'
}

// `first` is the direction of the first click: best first for values, natural order for the rest.
type Column = { key: SortKey; label: string; first: Sort['dir']; className: string }
export const columns: Column[] = [
  { key: 'rank', label: 'Plass', first: 'asc', className: 'col-rank' },
  { key: 'door', label: 'Luke', first: 'asc', className: 'col-door' },
  { key: 'name', label: 'Brus', first: 'asc', className: 'col-soda' },
  ...criteria.map(([key, label]) => ({ key, label, first: 'desc' as const, className: 'num' })),
  { key: 'count', label: 'Vurderinger', first: 'desc', className: 'num col-count' },
  { key: 'average', label: 'Poeng', first: 'desc', className: 'num col-points' },
]

interface Row {
  entry: Entry
  // Position in the calendar.
  order: number
  scores: Score[]
  rank: number | null
  smell: number | null
  taste: number | null
  texture: number | null
  christmas: number | null
  count: number | null
  average: number | null
  // Every score, also those still sealed. The means use only `open`.
  open: Score[]
  // "2 av 4" while not everyone at the table has scored it, and the points are sealed.
  partial?: string
}

// What a sortable row needs: the soda, its calendar position and a value per sort column.
type Sortable = { entry: Entry; order: number } & Partial<
  Record<Exclude<SortKey, 'door' | 'name'>, number | null>
>

// Stable: equal rows keep their calendar order, and rows without a value come last in both
// directions.
export function sorted<T extends Sortable>(rows: T[], { key, dir }: Sort) {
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

export const fold = (text: string) => text.toLocaleLowerCase('nb').trim()

// ponytail: native select on narrow screens, the phone's own picker sheet is the modal
export function SortSelect({
  sort,
  setSort,
  only = columns,
}: {
  sort: Sort
  setSort: (sort: Sort) => void
  only?: Column[]
}) {
  return (
    <div className="res-sort">
      <label htmlFor="res-sort">Sorter etter</label>
      <select
        id="res-sort"
        value={sort.key}
        onChange={(event) => {
          const column = only.find((c) => c.key === event.target.value)!
          setSort({ key: column.key, dir: column.first })
        }}
      >
        {only.map((column) => (
          <option key={column.key} value={column.key}>
            {column.label}
          </option>
        ))}
      </select>
      <Button
        variant="secondary"
        aria-label={sort.dir === 'asc' ? 'Stigende, bytt til synkende' : 'Synkende, bytt til stigende'}
        onClick={() => setSort({ ...sort, dir: sort.dir === 'asc' ? 'desc' : 'asc' })}
      >
        {sort.dir === 'asc' ? <ArrowUp size={18} aria-hidden="true" /> : <ArrowDown size={18} aria-hidden="true" />}
      </Button>
    </div>
  )
}

// The column headers as sort buttons: the first click sorts by `first`, the next turns it round.
export function SortHeads({
  sort,
  setSort,
  only = columns,
}: {
  sort: Sort
  setSort: (sort: Sort) => void
  only?: Column[]
}) {
  return only.map((column) => {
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

function NoResults(p: TestPageProps) {
  const { test } = p
  const todays = visibleEntries(test, p.canManage, p.today).find((entry) => entry.date === p.today)
  return (
    <EmptyState
      title={
        testStatus(test, p.today) === 'planned'
          ? 'Første luke åpner ' + dateLabel(test.startDate, { day: 'numeric', month: 'long' })
          : 'Stillingen kommer med første poeng'
      }
      color={todays?.color}
      action={
        todays ? (
          <a className="button" href={links.day(test.id, p.today)}>
            Åpne dagens luke
          </a>
        ) : p.canManage && !test.entries.length ? (
          <a className="button" href={links.setup(test.id)}>
            Legg inn brus
          </a>
        ) : (
          <a className="button secondary" href={links.test(test.id)}>
            Åpne kalenderen
          </a>
        )
      }
    >
      Når noen ved bordet har gitt poeng, rangeres brusene her etter snittet av lukt, smak,
      konsistens og julescore.
    </EmptyState>
  )
}

export default function Results(p: TestPageProps) {
  const { test } = p
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>({ key: 'rank', dir: 'asc' })

  const ranked = ranking(test, p.canManage, p.today)
  const standing = new Map(ranked.map((s) => [s.entryId, s]))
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
      smell: mean(open, 'smell'),
      taste: mean(open, 'taste'),
      texture: mean(open, 'texture'),
      christmas: mean(open, 'christmas'),
      count: scores.length || null,
      average: place?.average ?? null,
      partial:
        scores.length && !open.length
          ? `${scores.length} av ${roundTable(test, entry.id).length}`
          : undefined,
    }
  })
  if (!rows.length) return <NoResults {...p} />
  const all = rows.flatMap((row) => row.open)
  const needle = fold(query)
  // Your own column first, so it is in view on a phone.
  const people = [...test.participants].sort((a, b) => Number(b.id === p.me?.id) - Number(a.id === p.me?.id))
  const matrix = p.route.query.visning === 'deltakere'
  const shown = sorted(
    rows.filter((row) => fold(row.entry.name).includes(needle)),
    matrix ? { key: 'rank', dir: 'asc' } : sort,
  )

  return (
    <div className="stack">
      {standing.size > 0 && (
        <section className="card res-summary" aria-labelledby="res-summary">
          <div>
            <h2 id="res-summary">Snitt for hele kalenderen</h2>
            <p className="muted small">
              {count(all.length, 'vurdering', 'vurderinger')} av{' '}
              {count(standing.size, 'brus', 'bruser')}
            </p>
          </div>
          <ul>
            {criteria.map(([key, label]) => {
              const value = mean(all, key)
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
      )}

      <div className="res-bar">
        <h2 className="sr-only">{matrix ? 'Poeng per deltaker' : 'Stillingen'}</h2>
        <SubTabs
          label="Visning"
          current={matrix ? 'deltakere' : 'stilling'}
          items={[
            { key: 'stilling', label: 'Stilling', href: links.results(test.id) },
            {
              key: 'deltakere',
              label: 'Per deltaker',
              href: links.byPerson(test.id),
            },
          ]}
        />
        <div className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Søk etter brus i resultatene"
            placeholder="Søk etter brus"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      <p className="muted small res-status" role="status">
        {needle &&
          (shown.length
            ? `Viser ${shown.length} av ${count(rows.length, 'brus', 'bruser')}.`
            : `Ingen bruser passer «${query.trim()}».`)}
        {needle && !shown.length && (
          <Button variant="secondary" onClick={() => setQuery('')}>
            Vis alle bruser
          </Button>
        )}
      </p>

      {!shown.length ? null : !matrix && !standing.size ? (
        <NoResults {...p} />
      ) : matrix ? (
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
              {shown.map((row) => (
                <tr key={row.entry.id}>
                  <th scope="row" className="col-soda">
                    <Soda test={test} entry={row.entry} door={doorNumber(test, row.entry.date)} />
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
                          <Sealed />
                        )}
                      </td>
                    )
                  })}
                  <td className="num col-points">
                    <span className="res-place">
                      {row.rank != null && <RankMedal rank={row.rank} />}
                      {row.average != null ? points(row.average) : row.partial ? <Sealed lock /> : <Missing />}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap res-wrap">
          <SortSelect sort={sort} setSort={setSort} />
          <table className="table res-table res-standings" role="table">
            <caption className="sr-only">
              Stillingen: poeng er snittet av lukt, smak, konsistens og julescore.
            </caption>
            <thead role="rowgroup">
              <tr role="row">
                <SortHeads sort={sort} setSort={setSort} />
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((row) => (
                <tr role="row" key={row.entry.id} className={cls(!!row.rank && row.rank <= 3 && 'res-top-' + row.rank)}>
                  <td role="cell" className="col-rank">
                    <RankMedal rank={row.rank ?? undefined} />
                  </td>
                  <td role="cell" className="col-door">
                    <DoorTab n={doorNumber(test, row.entry.date)} />
                  </td>
                  <th role="rowheader" scope="row" className="col-soda">
                    <Soda test={test} entry={row.entry} meta />
                  </th>
                  {criteria.map(([key, label]) => (
                    <Crit key={key} label={label} value={row[key]} />
                  ))}
                  <td role="cell" className="num col-count">
                    {row.partial ?? row.count ?? <Missing text="ingen vurderinger" />}
                  </td>
                  <td role="cell" className="num col-points">
                    {row.average != null ? points(row.average) : row.partial ? <Sealed lock /> : <Missing />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
