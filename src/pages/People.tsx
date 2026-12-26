import { useEffect, useState } from 'react'
import { ArrowLeft, Minus, Plus, Search } from 'lucide-react'
import { standings } from '../../shared/ranking'
import type { Entry, Participant, Score, TasteTest } from '../../shared/types'
import { count, criteria, points } from '../format'
import {
  average,
  canManage,
  doorNumber,
  links,
  scoreAverage,
  shows,
  unsealed,
  visibleEntries,
} from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Bottle, Button, DoorTab, RankMedal, SodaTitle } from '../ui'
import { Crit, Missing, Soda, SortHeads, SortSelect, columns, fold, sorted, tasted } from './Results'
import type { Sort } from './Results'
import './people.css'

// What one participant has given the sodas in play, as far as the viewer `meId` may see it.
function statsFor(test: TasteTest, entries: Entry[], person: Participant, meId?: string) {
  const given = entries.flatMap((entry) => {
    const score = test.scores.find(
      (s) => s.entryId === entry.id && s.participantId === person.id,
    )
    return score && shows(test, score, meId) ? [{ entry, score }] : []
  })
  // Of equally good sodas the earliest stays the favourite.
  const favourite = given.reduce<(typeof given)[number] | undefined>(
    (best, row) => (best && scoreAverage(best.score) >= scoreAverage(row.score) ? best : row),
    undefined,
  )
  return {
    given,
    average: average(given.map((row) => row.score)),
    favourite,
    total: entries.length,
  }
}

type Stats = ReturnType<typeof statsFor>

function PersonStats({ test, stats }: { test: TasteTest; stats: Stats }) {
  const done = stats.given.length
  return (
    <dl className="ppl-stats">
      <div>
        <dt>Vurdert</dt>
        {stats.total ? (
          <dd>
            {done} av {count(stats.total, 'brus', 'bruser')}
            <span className="ppl-meter" aria-hidden="true">
              <span style={{ width: (done / stats.total) * 100 + '%' }} />
            </span>
          </dd>
        ) : (
          <dd>Ingen luker åpnet</dd>
        )}
      </div>
      <div>
        <dt>Snitt gitt</dt>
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
    return [{ test, member, scores }]
  })
  const all = rows.flatMap((row) => row.scores)
  const mean = average(all)
  return (
    <section className="stack tight" aria-labelledby="ppl-across">
      <h3 id="ppl-across">På tvers av kalendere</h3>
      <p className="muted">
        {count(all.length, 'vurdering', 'vurderinger')} i{' '}
        {count(rows.length, 'kalender', 'kalendere')}
        {mean != null && <>, med {points(mean)} i snitt</>}.
      </p>
      <div className="table-wrap">
        <table className="table compact">
          <caption className="sr-only">Vurderinger fra {person.name} per kalender</caption>
          <thead>
            <tr>
              <th scope="col">Kalender</th>
              <th scope="col" className="num">
                Vurderinger
              </th>
              <th scope="col" className="num">
                Snitt gitt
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

// The standings columns without the count, which is always one here.
const personal = columns.filter((column) => column.key !== 'count')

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
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>({ key: 'door', dir: 'asc' })
  const stats = statsFor(test, entries, person, p.me?.id)
  const mayScore = p.canManage || p.me?.id === person.id
  const notes = stats.given.some(({ score }) => score.positive || score.negative)
  // The person's own places: the standings of a table with only them, over the scores the viewer may see.
  const places = new Map(
    standings({
      ...test,
      entries,
      participants: [person],
      scores: stats.given.map((row) => row.score),
      skips: [],
    }).map((row) => [row.entryId, row.rank]),
  )
  const rows = entries.map((entry, order) => {
    const score = stats.given.find((row) => row.entry === entry)?.score
    return {
      entry,
      order,
      score,
      rank: places.get(entry.id) ?? null,
      smell: score?.smell ?? null,
      taste: score?.taste ?? null,
      texture: score?.texture ?? null,
      christmas: score?.christmas ?? null,
      average: score ? scoreAverage(score) : null,
    }
  })
  const needle = fold(query)
  const shown = sorted(
    rows.filter((row) => fold(row.entry.name).includes(needle)),
    sort,
  )
  return (
    <section className="stack" aria-labelledby="ppl-sheet-name">
      <a className="back-link" href={links.byPerson(test.id)}>
        <ArrowLeft size={18} aria-hidden="true" />
        Per deltaker
      </a>
      <div className="card ppl-head">
        <Avatar name={person.name} userId={person.userId} />
        <Who p={p} person={person} />
        <PersonStats test={test} stats={stats} />
      </div>
      {entries.length > 0 && (
        <div className="search-field ppl-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label={'Søk etter brus i poengene til ' + person.name}
            placeholder="Søk etter brus"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      {needle && (
        <p className="muted small res-status" role="status">
          {shown.length
            ? `Viser ${shown.length} av ${count(rows.length, 'brus', 'bruser')}.`
            : `Ingen bruser passer «${query.trim()}».`}
          {!shown.length && (
            <Button variant="secondary" onClick={() => setQuery('')}>
              Vis alle bruser
            </Button>
          )}
        </p>
      )}
      {!entries.length ? (
        <p className="card muted">
          Ingen luker er åpnet ennå. Poengene til {person.name} kommer her, brus for brus.
        </p>
      ) : shown.length > 0 && (
        <div className="table-wrap res-wrap">
          <SortSelect sort={sort} setSort={setSort} only={personal} />
          <table className="table res-table ppl-scores" role="table">
            <caption className="sr-only">Poengene {person.name} har gitt, brus for brus</caption>
            <thead role="rowgroup">
              <tr role="row">
                <SortHeads sort={sort} setSort={setSort} only={personal} />
                {notes && (
                  <th role="columnheader" scope="col" className="col-notes">
                    Notater
                  </th>
                )}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map(({ entry, score, rank }) => {
                return (
                  <tr role="row" key={entry.id}>
                    <td role="cell" className="col-rank">
                      <RankMedal rank={rank ?? undefined} />
                    </td>
                    <td role="cell" className="col-door">
                      <DoorTab n={doorNumber(test, entry.date)} />
                    </td>
                    <th role="rowheader" scope="row" className="col-soda">
                      <Soda test={test} entry={entry} />
                    </th>
                    {criteria.map(([key, label]) => (
                      <Crit key={key} label={label} value={score?.[key]} />
                    ))}
                    <td role="cell" className="num col-points">
                      {score ? (
                        points(scoreAverage(score))
                      ) : mayScore ? (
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
          {person.name} er gjest, så poengene gjelder bare denne kalenderen.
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
