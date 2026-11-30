import { useState } from 'react'
import {
  ArrowDownWideNarrow,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronRight,
  CirclePlus,
  ClipboardPenLine,
  Crown,
  Gift,
  ListOrdered,
  MessageSquareText,
  PencilLine,
  Search,
  Star,
  Trophy,
  Users,
} from 'lucide-react'
import type { AppState, Entry, TasteTest } from '../shared/types'
import { photoUrl } from '../shared/photo'
import { standings } from '../shared/ranking'
import { criteria, dateLabel, mean, osloToday, points } from './format'

function Bottle({ entry, testId }: { entry: Entry; testId: string }) {
  if (entry.photoId)
    return <img className="bottle-mark bottle-photo" src={photoUrl(testId, entry.photoId)} alt="" />
  const tone =
    ({ brun: 'amber', rød: 'red', oransje: 'orange', lilla: 'purple' } as Record<string, string>)[
      entry.color.toLowerCase()
    ] || 'neutral'
  return (
    <span aria-hidden="true" className={'bottle-mark ' + tone}>
      <svg viewBox="0 0 20 28" fill="none">
        <path
          d="M7.5 2h5v2h-5zM8.2 4h3.6v5.5c0 1.6 3.2 3.5 3.2 6v9.2c0 .9-.8 1.5-1.8 1.5H6.8c-1 0-1.8-.6-1.8-1.5v-9.2c0-2.5 3.2-4.4 3.2-6z"
          fill="currentColor"
        />
        <path d="M6 16h8v5.5H6z" fill="#fff2d0" />
        <path
          d="m10 17 .5 1.1 1.2.2-.9.8.2 1.2-1-.6-1 .6.2-1.2-.9-.8 1.2-.2z"
          fill="currentColor"
        />
      </svg>
    </span>
  )
}

function DrinkMeta({ entry }: { entry: Entry }) {
  return (
    <span>
      {[
        entry.color && entry.color + ' brus',
        entry.container,
        entry.sugar === 'Nei' ? 'Sukkerfri' : '',
      ]
        .filter(Boolean)
        .join(' · ')}
    </span>
  )
}

export function ResultTable({
  test,
  full = false,
  onEntry,
  onMore,
}: {
  test: TasteTest
  full?: boolean
  onEntry: (e: Entry) => void
  onMore?: () => void
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('rank')
  const ranks = standings(test)
  const rows = test.entries
    .map((entry) => ({
      entry,
      rank: ranks.find((item) => item.entryId === entry.id),
      scores: test.scores.filter((score) => score.entryId === entry.id),
    }))
    .filter((row) => row.entry.name.toLocaleLowerCase('nb').includes(query.toLocaleLowerCase('nb')))
    .sort((a, b) =>
      sort === 'name'
        ? a.entry.name.localeCompare(b.entry.name, 'nb')
        : sort === 'date'
          ? a.entry.date.localeCompare(b.entry.date)
          : (a.rank?.rank ?? Infinity) - (b.rank?.rank ?? Infinity) ||
            a.entry.name.localeCompare(b.entry.name, 'nb'),
    )
  const shown = full ? rows : rows.filter((r) => r.rank).slice(0, 5)
  return (
    <section className="panel ranking">
      <div className="panel-head">
        <div>
          <h2>
            <Trophy className="gold-ink" />
            Resultatliste
          </h2>
          <p>Gjennomsnitt av smak, konsistens og julescore</p>
        </div>
        {!full && (
          <button className="text-action" onClick={onMore}>
            Se alle <ChevronRight size={15} />
          </button>
        )}
      </div>
      {full && (
        <div className="filter-row">
          <label className="search-control">
            <Search size={17} />
            <input
              aria-label="Søk etter brus"
              placeholder="Søk etter brus"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="sort-control">
            <ArrowDownWideNarrow size={17} />
            <select
              aria-label="Sorter resultater"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="rank">Plassering</option>
              <option value="name">Navn</option>
              <option value="date">Dato</option>
            </select>
          </label>
        </div>
      )}
      <div className="tablewrap">
        <table className={'results-table ' + (full ? 'full' : '')}>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr">Plass</span>#
              </th>
              <th scope="col">Julebrus</th>
              {full &&
                criteria.map(([key, label]) => (
                  <th key={key} className="criterion">
                    {label}
                  </th>
                ))}
              <th className="count">Vurderinger</th>
              <th>Poeng</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ entry, rank, scores }) => (
              <tr key={entry.id} className={rank?.rank === 1 ? 'first' : ''}>
                <td>
                  <span className={'rank rank-' + rank?.rank}>{rank?.rank ?? '–'}</span>
                </td>
                <td>
                  <button className="drink-link" onClick={() => onEntry(entry)}>
                    <Bottle entry={entry} testId={test.id} />
                    <span>
                      <strong>{entry.name}</strong>
                      <small>
                        <DrinkMeta entry={entry} />
                      </small>
                    </span>
                  </button>
                </td>
                {full &&
                  criteria.map(([key]) => (
                    <td className="criterion" key={key}>
                      {scores.length ? points(mean(scores, key)!) : '–'}
                    </td>
                  ))}
                <td className="count">{scores.length}</td>
                <td>
                  <span className={'score-value ' + (rank?.rank === 1 ? 'best' : '')}>
                    {rank && rank.rank === 1 && <Crown size={14} />}{' '}
                    {rank ? points(rank.average) : '–'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && (
        <p className="empty">
          {query
            ? 'Ingen bruser passer søket.'
            : 'Resultatene kommer når første vurdering er lagret.'}
        </p>
      )}
      {!full && !!shown.length && (
        <div className="panel-foot">
          <span className="status-dot" />
          {ranks.length} av {test.entries.length} bruser har fått poeng
        </div>
      )}
    </section>
  )
}

export function ProfileChart({ test, entry }: { test: TasteTest; entry?: Entry }) {
  const scores = entry ? test.scores.filter((s) => s.entryId === entry.id) : test.scores
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>
            <ChartNoAxesColumnIncreasing />
            Smaksprofil
          </h2>
          <p>{entry ? 'Gjennomsnitt for denne brusen' : 'Gjennomsnitt for alle vurderinger'}</p>
        </div>
        <span className="small-muted">0–10</span>
      </div>
      {scores.length ? (
        <div className="profile-chart">
          {criteria.map(([k, label]) => {
            const value = mean(scores, k)!
            return (
              <div key={k}>
                <span>{label}</span>
                <progress aria-label={label} value={value} max={10} />
                <b>{points(value)}</b>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="empty">Venter på første vurdering.</p>
      )}
    </section>
  )
}

interface DashboardProps {
  test: TasteTest
  onEntry: (entry: Entry) => void
  onScore: (entry: Entry) => void
  onNav: (page: 'Resultater' | 'Kalender' | 'Aktivitetslogg') => void
  onAdd: () => void
  canEdit: boolean
}
export function Dashboard({ test, onEntry, onScore, onNav, onAdd, canEdit }: DashboardProps) {
  const today = osloToday()
  const ordered = [...test.entries].sort(
    (a, b) => a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus),
  )
  const dayEntries = ordered.filter((e) => e.date === today)
  const next = ordered.find((e) => e.date > today)
  const featured = dayEntries[0] ?? next ?? ordered.at(-1)
  const tasted = new Set(test.scores.map((s) => s.entryId)).size
  const upcoming = ordered.filter((e) => e.date > today).slice(0, 3)
  const active = featured?.date === today
  const bonus = dayEntries.find((e) => e.bonus && e.id !== featured?.id)
  return (
    <div className="dashboard-grid">
      <section className="daily">
        <div
          className="daily-art"
          aria-hidden="true"
          style={
            featured?.photoId
              ? { backgroundImage: 'url(' + photoUrl(test.id, featured.photoId) + ')' }
              : undefined
          }
        />
        <div className="daily-copy">
          <span className="day-label">
            <CalendarDays size={14} />
            {active
              ? 'Dagens smaking'
              : next
                ? 'Neste smaking'
                : featured
                  ? 'Siste smaking'
                  : 'Smakskalender'}
          </span>
          <h2>{featured?.name ?? 'Legg til første brus'}</h2>
          <p>
            {featured ? (
              <>
                <DrinkMeta entry={featured} />
                {!active && ' · ' + dateLabel(featured.date)}
              </>
            ) : (
              'Velg en dato for første smaking.'
            )}
          </p>
          <div className="daily-actions">
            {featured ? (
              <>
                <button
                  className="button"
                  onClick={() => (active ? onScore(featured) : onEntry(featured))}
                >
                  {active ? <PencilLine size={16} /> : <CalendarDays size={16} />}{' '}
                  {active ? 'Gi poeng' : 'Se smaking'}
                </button>
                {bonus && (
                  <button
                    className="hero-link"
                    onClick={() => (dayEntries.length > 2 ? onNav('Kalender') : onScore(bonus))}
                  >
                    <Gift size={15} />
                    {dayEntries.length > 2 ? 'Se bonusbruser' : 'Smak bonusbrus'}
                  </button>
                )}
              </>
            ) : (
              canEdit && (
                <button className="button" onClick={onAdd}>
                  <CirclePlus size={16} />
                  Legg til brus
                </button>
              )
            )}
          </div>
        </div>
      </section>
      <section className="panel test-status">
        <div className="panel-head">
          <h2>
            <ListOrdered />
            Teststatus
          </h2>
        </div>
        <div className="progress-value">
          <strong>{tasted}</strong>
          <span>/ {test.entries.length}</span>
        </div>
        <p>bruser har fått poeng</p>
        <progress aria-label="Bruser med poeng" value={tasted} max={test.entries.length || 1} />
        <div className="status-bottom">
          <span>
            <Users />
            {test.participants.length} deltakere
          </span>
          <span>
            <ClipboardPenLine />
            {test.scores.length} vurderinger
          </span>
        </div>
      </section>
      <ResultTable test={test} onEntry={onEntry} onMore={() => onNav('Resultater')} />
      <section className="panel upcoming">
        <div className="panel-head">
          <div>
            <h2>
              <CalendarDays />
              Neste smakinger
            </h2>
          </div>
        </div>
        {upcoming.length ? (
          upcoming.map((e) => (
            <button key={e.id} className="schedule-row" onClick={() => onEntry(e)}>
              <span className="date-block">
                <b>{Number(e.date.slice(-2))}</b>
                <small>{dateLabel(e.date, { month: 'short' }).replace('.', '')}</small>
              </span>
              <span className="row-name">
                <strong>{e.name}</strong>
                <small>{e.bonus ? 'Bonusbrus' : dateLabel(e.date, { weekday: 'long' })}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))
        ) : (
          <p className="empty">Ingen kommende smakinger.</p>
        )}
        <button className="panel-link" onClick={() => onNav('Kalender')}>
          Åpne kalender
          <ChevronRight size={15} />
        </button>
      </section>
      <ProfileChart test={test} />
      <section className="panel">
        <div className="panel-head">
          <h2>
            <MessageSquareText />
            Siste aktivitet
          </h2>
        </div>
        {test.activity.length ? (
          test.activity.slice(0, 2).map((a) => (
            <div className="activity-mini" key={a.id}>
              <Check size={14} />
              <span>
                {a.text}
                <small>{dateLabel(a.at)}</small>
              </span>
            </div>
          ))
        ) : (
          <p className="empty">Ingen hendelser ennå.</p>
        )}
        <button className="panel-link" onClick={() => onNav('Aktivitetslogg')}>
          Åpne loggen
          <ChevronRight size={15} />
        </button>
      </section>
    </div>
  )
}

export function EntryDetails({
  entry,
  test,
  state,
  onScore,
  onEdit,
}: {
  entry: Entry
  test: TasteTest
  state: AppState
  onScore: () => void
  onEdit: () => void
}) {
  const scores = test.scores.filter((s) => s.entryId === entry.id)
  const rank = standings(test).find((r) => r.entryId === entry.id)
  const manager = !!state.user && (state.user.role === 'admin' || test.ownerId === state.user.id)
  return (
    <>
      <div className="detail-intro">
        <Bottle entry={entry} testId={test.id} />
        <div>
          <span className="small-muted">
            {dateLabel(entry.date, { weekday: 'long', day: 'numeric', month: 'long' })}
            {entry.bonus ? ' · Bonusbrus' : ''}
          </span>
          <h2>{entry.name}</h2>
          <p>
            <DrinkMeta entry={entry} />
          </p>
        </div>
      </div>
      <div className="detail-actions">
        <button className="button" onClick={onScore}>
          <PencilLine size={16} />
          Gi poeng
        </button>
        {manager && (
          <button className="button secondary" onClick={onEdit}>
            Rediger brus
          </button>
        )}
      </div>
      <div className="detail-numbers">
        <span>
          <Star size={16} /> {rank ? points(rank.average) + ' / 10' : 'Ingen poeng'}
        </span>
        <span>
          <Users size={16} />
          {scores.length} vurderinger
        </span>
      </div>
      <ProfileChart test={test} entry={entry} />
      {scores.length > 0 && (
        <section className="detail-scores">
          <h3>Vurderinger</h3>
          {scores.map((s) => (
            <details key={s.participantId}>
              <summary>
                {test.participants.find((p) => p.id === s.participantId)?.name}{' '}
                <b>{points((s.taste + s.texture + s.christmas) / 3)}</b>
              </summary>
              <p>{criteria.map(([key, label]) => label + ' ' + points(s[key])).join(' · ')}</p>
              {s.positive && (
                <p>
                  <strong>Pluss</strong> {s.positive}
                </p>
              )}
              {s.negative && (
                <p>
                  <strong>Minus</strong> {s.negative}
                </p>
              )}
            </details>
          ))}
        </section>
      )}
    </>
  )
}
