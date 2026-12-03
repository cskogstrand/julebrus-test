import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Minus, Plus, Settings2 } from 'lucide-react'
import type { Entry, Participant, Score, TasteTest } from '../../shared/types'
import { count, criteria, dateLabel, points } from '../format'
import {
  average,
  canManage,
  doorNumber,
  isVisible,
  links,
  scoreAverage,
  shows,
  unsealed,
  visibleEntries,
} from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Bottle, Button, DoorTab, EmptyState, SodaTitle, cls } from '../ui'
import { Crit, Missing, Soda, tasted } from './Results'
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

// Name and labels. In the list the name links to the participant's sheet; on the sheet it is
// the heading.
function Who({ p, person, list }: { p: TestPageProps; person: Participant; list?: boolean }) {
  return (
    <div className="ppl-who">
      {list ? (
        <h3>
          <a
            href={links.people(p.test.id, person.id)}
            aria-current={p.route.participantId === person.id ? 'page' : undefined}
          >
            {person.name}
          </a>
        </h3>
      ) : (
        <h2 id="ppl-sheet-name">{person.name}</h2>
      )}
      <span className="chip plain">{person.userId ? 'Konto' : 'Gjest'}</span>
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
  const stats = statsFor(test, entries, person, p.me?.id)
  const mayScore = p.canManage || p.me?.id === person.id
  const notes = stats.given.some(({ score }) => score.positive || score.negative)
  return (
    <section className="ppl-sheet stack" aria-labelledby="ppl-sheet-name">
      <a className="back-link ppl-back" href={links.people(test.id)}>
        <ArrowLeft size={18} aria-hidden="true" />
        Deltakere
      </a>
      <div className="card ppl-head">
        <Avatar name={person.name} userId={person.userId} />
        <Who p={p} person={person} />
        <PersonStats test={test} stats={stats} />
      </div>
      {entries.length ? (
        <div className="table-wrap res-wrap">
          <table className="table res-table ppl-scores" role="table">
            <caption className="sr-only">Poengene {person.name} har gitt, brus for brus</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col" className="col-door">
                  Luke
                </th>
                <th role="columnheader" scope="col" className="col-soda">
                  Brus
                </th>
                {criteria.map(([key, label]) => (
                  <th role="columnheader" scope="col" className="num" key={key}>
                    {label}
                  </th>
                ))}
                <th role="columnheader" scope="col" className="num col-points">
                  Poeng
                </th>
                {notes && (
                  <th role="columnheader" scope="col" className="col-notes">
                    Notater
                  </th>
                )}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {entries.map((entry) => {
                const score = stats.given.find((row) => row.entry === entry)?.score
                return (
                  <tr role="row" key={entry.id}>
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
      ) : (
        <p className="card muted">
          Ingen luker er åpnet ennå. Poengene til {person.name} kommer her, brus for brus.
        </p>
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

function Log({ p }: { p: TestPageProps }) {
  const { test } = p
  const [all, setAll] = useState(false)
  // Lines that name a soda the viewer may not see yet stay out, like on the server.
  const secret = test.entries
    .filter((entry) => entry.name && !isVisible(test, entry, p.canManage, p.today))
    .map((entry) => entry.name)
  const lines = test.activity
    .filter((line) => !secret.some((name) => line.text.includes(name)))
    .sort((a, b) => b.at.localeCompare(a.at))
  // ponytail: a line has only text, so its author is the participant or account whose name starts it,
  // longest name first. Store the author's id on Activity if names ever start lines by coincidence.
  const people = [
    ...test.participants.map((person) => ({ name: person.name, userId: person.userId })),
    ...p.state.users.map((user) => ({ name: user.name, userId: user.id })),
  ].sort((a, b) => b.name.length - a.name.length)
  const author = (text: string) => people.find((who) => text.startsWith(who.name + ' '))
  return (
    <section className="card stack tight ppl-log" aria-labelledby="ppl-log">
      <h2 id="ppl-log">Aktivitet</h2>
      {lines.length ? (
        <ol>
          {(all ? lines : lines.slice(0, 10)).map((line) => {
            const who = author(line.text)
            return (
              <li key={line.id}>
                {who && <Avatar name={who.name} userId={who.userId} />}
                <time dateTime={line.at}>
                  {dateLabel(line.at, { dateStyle: 'medium', timeStyle: 'short' })}
                </time>
                <span>{line.text}</span>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="muted">Her kommer poeng, nye bruser og endringer i kalenderen.</p>
      )}
      {lines.length > 10 && (
        <Button variant="secondary" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Vis de 10 siste' : `Vis alle ${lines.length}`}
        </Button>
      )}
    </section>
  )
}

export default function People(p: TestPageProps) {
  const { test, go, notify } = p
  const routeId = p.route.participantId
  const picked = test.participants.find((person) => person.id === routeId)
  const unknown = !!routeId && !picked
  useEffect(() => {
    if (!unknown) return
    notify('Fant ikke deltakeren. Velg en fra listen.', true)
    go(links.people(test.id), true)
  }, [unknown, test.id, go, notify])

  if (!test.participants.length)
    return (
      <EmptyState
        title="Ingen deltakere ennå"
        action={
          p.canManage && (
            <a className="button" href={links.setup(test.id, 'deltakere')}>
              Legg til deltakere
            </a>
          )
        }
      >
        Alle som skal smake og gi poeng legges til som deltakere, med konto eller som gjest.
      </EmptyState>
    )

  const entries = tasted(test, p.canManage, p.today)
  // With room for two columns a sheet is always open: the chosen person, else the viewer, else
  // the first participant.
  const shown = picked ?? p.me ?? test.participants[0]
  return (
    <div className={cls('ppl', picked && 'ppl-picked')}>
      <div className="ppl-side">
        <div className="page-head">
          <h2>Deltakere</h2>
          {p.canManage && (
            <a className="button secondary" href={links.setup(test.id, 'deltakere')}>
              <Settings2 size={16} aria-hidden="true" />
              Administrer deltakere
            </a>
          )}
        </div>
        <ul className="card ppl-list">
          {test.participants.map((person) => (
            <li key={person.id} className={cls(person.id === shown.id && 'ppl-shown')}>
              <Avatar name={person.name} userId={person.userId} />
              <Who p={p} person={person} list />
              <ChevronRight size={18} aria-hidden="true" />
              <PersonStats test={test} stats={statsFor(test, entries, person, p.me?.id)} />
            </li>
          ))}
        </ul>
        <Log p={p} />
      </div>
      <Sheet p={p} person={shown} entries={entries} />
    </div>
  )
}
