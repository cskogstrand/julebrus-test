import { ArrowRight, CalendarDays } from 'lucide-react'
import { photoUrl } from '../../shared/photo'
import { count, dateLabel, periodLabel, points } from '../format'
import {
  average,
  links,
  partial,
  progress,
  ranking,
  revealOptions,
  statusLabel,
  testStatus,
} from '../model'
import type { TestPageProps } from '../model'
import { Bottle, PersonChip, RankMedal, ScoreBadge, SodaTitle } from '../ui'
import { statusChip } from './Home'
import { Finale } from './Finale'
import { Soda } from './Results'
import './results.css'

// The calendar's front page: its picture, how far it has come, and how the sodas stand.
export default function Overview(p: TestPageProps) {
  const { test, today } = p
  const status = testStatus(test, today)
  const chip = statusChip[status]
  const { opened, total } = progress(test, today)
  const standings = ranking(test, p.canManage, today)
  const rated = test.scores.filter((s) => standings.some((r) => r.entryId === s.entryId))
  const mean = average(rated)
  const owner = p.state.users.find((u) => u.id === test.ownerId)
  const [lead, ...rest] = standings
  const leader = lead && test.entries.find((e) => e.id === lead.entryId)!
  const note = lead && partial(test, lead)
  const todays = status === 'running' && test.entries.some((e) => e.date === today)

  return (
    <div className="medium ov">
      <section className="ov-hero">
        {test.photoId && <img className="ov-photo" src={photoUrl(test.id, test.photoId)} alt="" />}
        <div className="ov-hero-text">
          <span className={chip.className}>
            <chip.icon size={14} aria-hidden="true" />
            {statusLabel[status]}
          </span>
          <h1>{test.name}</h1>
          <p className="ov-period">{periodLabel(test, true)}</p>
          <div className="ov-progress">
            <span className="res-meter" aria-hidden="true">
              <span style={{ width: (opened / total) * 100 + '%' }} />
            </span>
            <span>
              {opened} av {count(total, 'luke', 'luker')} åpnet
            </span>
          </div>
          <a className="button" href={todays ? links.day(test.id, today) : links.test(test.id)}>
            <CalendarDays size={18} aria-hidden="true" />
            {todays ? 'Til dagens luke' : 'Til kalenderen'}
          </a>
        </div>
      </section>

      <ul className="ov-stats" aria-label="Tall">
        <li className="cell" data-pastel="mint">
          <b>{standings.length}</b> {standings.length === 1 ? 'brus smakt' : 'bruser smakt'}
        </li>
        <li className="cell" data-pastel="sky">
          <b>{rated.length}</b> {rated.length === 1 ? 'vurdering' : 'vurderinger'}
        </li>
        <li className="cell" data-pastel="butter">
          <b>{mean == null ? '–' : points(mean)}</b> snittpoeng
        </li>
      </ul>

      {status === 'ended' && leader ? (
        <Finale test={test} standings={standings} />
      ) : (
        <section className="card ov-standings" aria-labelledby="ov-standings">
          <div className="ov-head">
            <div>
              <h2 id="ov-standings">Stilling</h2>
              {leader && <p className="ov-meta">Foreløpig, til siste luke</p>}
            </div>
            {leader && (
              <a className="ov-more" href={links.results(test.id)}>
                Alle resultater
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            )}
          </div>
          {leader ? (
            <>
              <div className="cell ov-lead" data-pastel="butter">
                <Bottle entry={leader} testId={test.id} size="l" zoom />
                <div className="ov-lead-text">
                  <p className="ov-lead-label">
                    <RankMedal rank={lead.rank} />
                    Leder nå
                  </p>
                  <a href={links.day(test.id, leader.date)}>
                    <SodaTitle soda={leader} stack />
                  </a>
                  <p className="ov-lead-score">
                    <ScoreBadge value={lead.average} color={leader.color} />
                    {note && <span className="ov-note">{note} har gitt poeng</span>}
                  </p>
                </div>
              </div>
              {rest.length > 0 && (
                <ol className="ov-list" start={2}>
                  {rest.slice(0, 4).map((row) => {
                    const entry = test.entries.find((e) => e.id === row.entryId)!
                    return (
                      <li key={row.entryId}>
                        <RankMedal rank={row.rank} />
                        <Soda test={test} entry={entry} />
                        <ScoreBadge value={row.average} color={entry.color} small />
                      </li>
                    )
                  })}
                </ol>
              )}
            </>
          ) : (
            <p className="ov-empty">
              {status === 'planned'
                ? 'Første luke åpner ' + dateLabel(test.startDate, { day: 'numeric', month: 'long' }) + '.'
                : 'Stillingen kommer med første poeng.'}
            </p>
          )}
        </section>
      )}

      <section className="card ov-table" aria-labelledby="ov-table">
        <div className="ov-head">
          <div>
            <h2 id="ov-table">Rundt bordet</h2>
            <p className="ov-meta">Vurderinger per deltaker</p>
          </div>
          <a className="ov-more" href={links.people(test.id)}>
            Deltakere
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
        <ul className="ov-people">
          {test.participants.map((person) => (
            <li key={person.id}>
              <PersonChip
                name={person.name}
                userId={person.userId}
                value={
                  <>
                    {rated.filter((s) => s.participantId === person.id).length}
                    <span className="sr-only"> vurderinger</span>
                  </>
                }
              />
            </li>
          ))}
        </ul>
        <p className="ov-meta">
          {owner && <>Testleder {owner.name} · </>}
          {revealOptions.find((o) => o.value === test.reveal)?.label}
        </p>
      </section>
    </div>
  )
}
