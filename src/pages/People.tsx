import { useEffect, useState } from 'react'
import { ArrowLeft, Minus, Plus } from 'lucide-react'
import { standings } from '../../shared/ranking'
import type { Entry, Participant, Score, TasteTest } from '../../shared/types'
import { count, points } from '../format'
import {
  aheadText,
  average,
  canManage,
  doorNumber,
  links,
  satOut,
  scoreAverage,
  shows,
  unsealed,
  visibleEntries,
} from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Bottle, DoorTab, RankMedal, Sealed, SodaTitle } from '../ui'
import { Crit, Missing, Soda, SortHeads, SortSelect, columns as resultColumns, columnsIn, criteriaIn, sorted, tasted } from './Results'
import type { ResultSort } from './Results'
import './people.css'

// What one participant has given the sodas in play, as far as the viewer `meId` may see it.
function statsFor(test: TasteTest, entries: Entry[], person: Participant, meId?: string) {
  const given = entries.flatMap((entry) => {
    const score = test.scores.find(
      (s) => s.entryId === entry.id && s.participantId === person.id,
    )
    return score && shows(test, score, meId) ? [{ entry, score }] : []
  })
  // The person's own places: the standings of a table with only them, over the scores the viewer may see, and
  // without the winner picked for the whole table.
  const places = standings({
    ...test,
    entries,
    participants: [person],
    scores: given.map((row) => row.score),
    skips: [],
    winnerId: undefined,
  })
  // Of equally good sodas the earliest stays the favourite.
  const favourite = given.find((row) => places.find((s) => s.entryId === row.entry.id)?.rank === 1)
  return {
    given,
    places,
    average: average(given.map((row) => row.score)),
    favourite,
    total: entries.length,
  }
}

// One person's own points and places, where the results have the table's.
const ownLabels: Partial<Record<string, string>> = { rank: 'Egen plass', average: 'Poeng' }
const columns = resultColumns.map((column) => ({ ...column, label: ownLabels[column.key] ?? column.label }))

type Stats = ReturnType<typeof statsFor>

function PersonStats({ test, stats, done }: { test: TasteTest; stats: Stats; done: number }) {
  return (
    <dl className="ppl-stats">
      <div>
        <dt>Har gitt poeng</dt>
        {stats.total ? (
          <dd>
            {done} av {count(stats.total, 'brus', 'bruser')}
            <span className="ppl-meter" aria-hidden="true">
              <span style={{ width: (done / stats.total) * 100 + '%' }} />
            </span>
          </dd>
        ) : (
          <dd>Ingen luker er åpnet</dd>
        )}
      </div>
      <div>
        <dt>Snitt</dt>
        <dd>{stats.average == null ? <Missing /> : points(stats.average)}</dd>
      </div>
      <div>
        <dt>Favoritt</dt>
        <dd>
          {stats.favourite ? (
            <>
              <Bottle entry={stats.favourite.entry} testId={test.id} size="s" zoom />
              <SodaTitle soda={stats.favourite.entry} />
            </>
          ) : (
            <Missing text="ingen ennå" />
          )}
        </dd>
      </div>
    </dl>
  )
}

// Name and labels.
function Who({ p, person }: { p: TestPageProps; person: Participant }) {
  return (
    <div className="ppl-who">
      <h2 id="ppl-sheet-name">{person.name}</h2>
      {!person.userId && <span className="chip plain">Gjest</span>}
      {!!person.userId && person.userId === p.test.ownerId && (
        <span className="chip">Testleder</span>
      )}
      {person.id === p.me?.id && <span className="chip solid">Deg</span>}
    </div>
  )
}

function Notes({ score }: { score: Score }) {
  return (
    <>
      {score.positive && (
        <p className="ppl-plus">
          <Plus size={14} strokeWidth={3} aria-hidden="true" />
          <span>
            <span className="sr-only">Likte: </span>
            {score.positive}
          </span>
        </p>
      )}
      {score.negative && (
        <p className="ppl-minus">
          <Minus size={14} strokeWidth={3} aria-hidden="true" />
          <span>
            <span className="sr-only">Trakk ned: </span>
            {score.negative}
          </span>
        </p>
      )}
    </>
  )
}

// Totals for an account across every calendar the viewer can see.
function AcrossCalendars({ p, person }: { p: TestPageProps; person: Participant }) {
  const rows = p.tests.flatMap((test) => {
    const member = test.participants.find((other) => other.userId === person.userId)
    if (!member) return []
    const visible = new Set(
      visibleEntries(test, canManage(test, p.state.user), p.today).map((entry) => entry.id),
    )
    const scores = test.scores.filter(
      (score) =>
        score.participantId === member.id &&
        visible.has(score.entryId) &&
        (person.userId === p.state.user?.id || unsealed(test, score.entryId)),
    )
    return scores.length ? [{ test, member, scores }] : []
  })
  if (!rows.length) return null
  const all = rows.flatMap((row) => row.scores)
  const mean = average(all)
  return (
    <section className="stack tight" aria-labelledby="ppl-across">
      <h3 id="ppl-across">I alle kalendere</h3>
      <p className="muted">
        Har gitt poeng til {count(all.length, 'brus', 'bruser')} i{' '}
        {count(rows.length, 'kalender', 'kalendere')}
        {mean != null && <>, med {points(mean)} i snitt</>}.
      </p>
      <div className="table-wrap">
        <table className="table compact">
          <caption className="sr-only">Poengene {person.name} har gitt, per kalender</caption>
          <thead>
            <tr>
              <th scope="col">Kalender</th>
              <th scope="col" className="num">
                Bruser
              </th>
              <th scope="col" className="num">
                Snitt
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const given = average(row.scores)
              return (
                <tr key={row.test.id}>
                  <th scope="row">
                    <a className="link" href={links.people(row.test.id, row.member.id)}>
                      {row.test.name}
                    </a>
                  </th>
                  <td className="num">{row.scores.length}</td>
                  <td className="num">{given == null ? <Missing /> : points(given)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Sheet({
  p,
  person,
  entries,
}: {
  p: TestPageProps
  person: Participant
  entries: Entry[]
}) {
  const { test } = p
  const [sort, setSort] = useState<ResultSort>({ key: 'door', dir: 'asc' })
  const stats = statsFor(test, entries, person, p.me?.id)
  // Also those whose points are still hidden from the viewer.
  const given = new Set(test.scores.filter((s) => s.participantId === person.id).map((s) => s.entryId))
  const mayScore = p.canManage || p.me?.id === person.id
  const notes = stats.given.some(({ score }) => score.positive || score.negative)
  const rows = entries.map((entry, order) => {
    const score = stats.given.find((row) => row.entry === entry)?.score
    const place = stats.places.find((row) => row.entryId === entry.id)
    return {
      entry,
      order,
      score,
      rank: place?.rank ?? null,
      ahead: place && aheadText(place, stats.places),
      smell: score?.smell ?? null,
      taste: score?.taste ?? null,
      texture: score?.texture ?? null,
      christmas: score?.christmas ?? null,
      average: score ? scoreAverage(score) : null,
    }
  })
  const shownColumns = columnsIn(test, columns)
  return (
    <section className="stack" aria-labelledby="ppl-sheet-name">
      <a className="back-link" href={links.byPerson(test.id)}>
        <ArrowLeft size={18} aria-hidden="true" />
        Per deltaker
      </a>
      <div className="card ppl-head">
        <Avatar name={person.name} userId={person.userId} />
        <Who p={p} person={person} />
        <PersonStats test={test} stats={stats} done={entries.filter((entry) => given.has(entry.id)).length} />
      </div>
      {!entries.length ? (
        <p className="card muted">
          Ingen luker er åpnet ennå. Poengene til {person.name} kommer her, brus for brus.
        </p>
      ) : (
        <div className="table-wrap res-wrap">
          <SortSelect columns={shownColumns} sort={sort} setSort={setSort} />
          <table className="table res-table ppl-scores" role="table">
            <caption className="sr-only">Poengene {person.name} har gitt, brus for brus</caption>
            <thead role="rowgroup">
              <tr role="row">
                <SortHeads columns={shownColumns} sort={sort} setSort={setSort} />
                {notes && (
                  <th role="columnheader" scope="col" className="col-notes">
                    Notater
                  </th>
                )}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {sorted(rows, sort).map(({ entry, score, rank, ahead }) => {
                return (
                  <tr role="row" key={entry.id} className={score ? undefined : 'ppl-empty'}>
                    <td role="cell" className="col-rank">
                      <RankMedal rank={rank ?? undefined} />
                    </td>
                    <td role="cell" className="col-door">
                      <DoorTab n={doorNumber(test, entry.date)} />
                    </td>
                    <th role="rowheader" scope="row" className="col-soda">
                      <Soda test={test} entry={entry} ahead={ahead} />
                    </th>
                    {criteriaIn(test).map(([key, label]) => (
                      <Crit key={key} label={label} value={score?.[key]} />
                    ))}
                    <td role="cell" className="num col-points">
                      {score ? (
                        points(scoreAverage(score))
                      ) : given.has(entry.id) ? (
                        <Sealed />
                      ) : mayScore && (p.canManage || !satOut(test, entry.id, person.id)) ? (
                        <a
                          className="link"
                          href={links.day(test.id, entry.date, {
                            participantId: person.id,
                            entryId: entry.id,
                          })}
                        >
                          Gi poeng
                        </a>
                      ) : (
                        <Missing />
                      )}
                    </td>
                    {notes && (
                      <td role="cell" className="col-notes">
                        {score && <Notes score={score} />}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {person.userId ? (
        <AcrossCalendars p={p} person={person} />
      ) : (
        <p className="muted small">
          {person.name} er gjest. Poengene gjelder bare denne kalenderen.
        </p>
      )}
    </section>
  )
}

// One participant's sheet: what they have given, soda by soda.
export default function People(p: TestPageProps) {
  const { test, go, notify } = p
  const person = test.participants.find((other) => other.id === p.route.participantId)
  useEffect(() => {
    if (person) return
    notify('Fant ikke deltakeren. Velg en fra listen.', true)
    go(links.byPerson(test.id), true)
  }, [person, test.id, go, notify])
  return person && <Sheet p={p} person={person} entries={tasted(test, p.canManage, p.today)} />
}
