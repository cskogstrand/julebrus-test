import { useState } from 'react'
import {
  CalendarDays,
  Check,
  ChevronRight,
  FileSpreadsheet,
  Pencil,
  Plus,
  UsersRound,
} from 'lucide-react'
import type { AppState, Entry, Participant, Score, TasteTest } from '../shared/types'
import type { FormAction } from './Forms'
import { dateLabel, osloToday, points } from './format'
import './explore.css'

interface ExploreProps {
  page: 'Kalender' | 'Tester' | 'Deltakere' | 'Aktivitetslogg'
  state: AppState
  test?: TasteTest
  tests: TasteTest[]
  selectedPersonId?: string
  onTest: (id: string) => void
  onEntry: (entry: Entry) => void
  onAction: (action: FormAction) => void
  onImport: () => void
}

const dateFormat = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function dateRange(test: TasteTest) {
  return dateFormat.formatRange(new Date(test.startDate), new Date(test.endDate))
}

function Calendar({
  test,
  manage,
  onEntry,
  onAction,
}: {
  test: TasteTest
  manage: boolean
  onEntry: ExploreProps['onEntry']
  onAction: ExploreProps['onAction']
}) {
  const days = new Map<string, Entry[]>()
  for (const entry of [...test.entries].sort(
    (a, b) => a.date.localeCompare(b.date) || Number(a.bonus) - Number(b.bonus),
  )) {
    const entries = days.get(entry.date) ?? []
    entries.push(entry)
    days.set(entry.date, entries)
  }
  const counts = new Map<string, number>()
  for (const score of test.scores) counts.set(score.entryId, (counts.get(score.entryId) ?? 0) + 1)
  const today = osloToday()

  return (
    <section className="panel explore">
      <div className="ex-head">
        <div>
          <h2>{test.name}</h2>
          <p>{dateRange(test)}</p>
        </div>
        {manage && (
          <button className="button secondary" onClick={() => onAction('entry')}>
            <Plus size={16} />
            Legg til brus
          </button>
        )}
      </div>
      {!days.size && (
        <p className="ex-empty">Kalenderen er tom. Legg en brus på den første smaksdagen.</p>
      )}
      {[...days].map(([date, entries]) => (
        <section className={'ex-day' + (date === today ? ' ex-today' : '')} key={date}>
          <h3>
            <time dateTime={date}>
              {dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}
            </time>
            {date === today && <span className="ex-status">I dag</span>}
          </h3>
          <ul className="ex-clean">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button className="ex-line" onClick={() => onEntry(entry)}>
                  <span className="ex-line-main">
                    <strong>{entry.name}</strong>
                    <small>
                      {[entry.color, entry.container, entry.sugar === 'Nei' ? 'Sukkerfri' : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  {entry.bonus && <span className="ex-status">Bonus</span>}
                  <span
                    className="ex-count"
                    aria-label={`${counts.get(entry.id) ?? 0} av ${test.participants.length} vurderinger`}
                  >
                    {test.participants.length > 0 &&
                      counts.get(entry.id) === test.participants.length && <Check size={15} />}
                    {counts.get(entry.id) ?? 0}/{test.participants.length}
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  )
}

function Tests({ state, test, tests, onAction, onTest, onImport }: ExploreProps) {
  const today = osloToday()
  return (
    <section className="panel explore">
      <div className="ex-head">
        <h2>Mine tester</h2>
        <div className="ex-actions">
          {state.user?.role === 'admin' && (
            <button className="button secondary" onClick={onImport}>
              <FileSpreadsheet size={16} />
              Importer 2025
            </button>
          )}
          <button
            className="button"
            onClick={() => onAction(state.user ? 'test' : state.setupRequired ? 'setup' : 'login')}
          >
            <Plus size={16} />
            Opprett test
          </button>
        </div>
      </div>
      {!tests.length && (
        <p className="ex-empty">
          Du har ingen tester ennå. Opprett en test for å sette opp kalenderen.
        </p>
      )}
      <ul className="ex-clean">
        {[...tests]
          .sort((a, b) => b.startDate.localeCompare(a.startDate))
          .map((item) => (
            <li key={item.id} className="ex-test-item">
              <button className="ex-line ex-test" onClick={() => onTest(item.id)}>
                <CalendarDays size={21} aria-hidden="true" />
                <span className="ex-line-main">
                  <strong>{item.name}</strong>
                  <small>
                    {dateRange(item)} · {item.entries.length} bruser · {item.participants.length}{' '}
                    deltakere
                  </small>
                </span>
                <span className="ex-status">
                  {item.id === test?.id
                    ? 'Valgt'
                    : today < item.startDate
                      ? 'Planlagt'
                      : today > item.endDate
                        ? 'Avsluttet'
                        : 'Pågår'}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              {item.id === test?.id &&
                state.user &&
                (state.user.role === 'admin' || item.ownerId === state.user.id) && (
                  <button
                    className="button secondary ex-edit-test"
                    onClick={() => onAction('edit-test')}
                  >
                    <Pencil size={15} />
                    Rediger test
                  </button>
                )}
            </li>
          ))}
      </ul>
    </section>
  )
}

function average(scores: Score[]) {
  if (!scores.length) return '–'
  const sum = scores.reduce((total, s) => total + s.taste + s.texture + s.christmas, 0)
  return points(sum / (3 * scores.length))
}

function Profile({
  person,
  test,
  tests,
  onTest,
}: {
  person: Participant
  test: TasteTest
  tests: TasteTest[]
  onTest: ExploreProps['onTest']
}) {
  const rows = tests
    .flatMap((item) => {
      const member = person.userId
        ? item.participants.find((other) => other.userId === person.userId)
        : item.id === test.id
          ? person
          : undefined
      if (!member) return []
      return [
        { test: item, scores: item.scores.filter((score) => score.participantId === member.id) },
      ]
    })
    .sort((a, b) => b.test.startDate.localeCompare(a.test.startDate))
  const scores = rows.flatMap((row) => row.scores)

  return (
    <section className="panel explore" aria-label={'Statistikk for ' + person.name}>
      <div className="ex-head">
        <div>
          <h2>{person.name}</h2>
          <p>
            {person.userId
              ? 'Statistikk på tvers av tester du har tilgang til'
              : 'Gjest i ' + test.name}
          </p>
        </div>
      </div>
      <div className="ex-profile-stats">
        <div>
          <small>Vurderinger</small>
          <strong>{scores.length}</strong>
        </div>
        <div>
          <small>Snittpoeng</small>
          <strong>{average(scores)}</strong>
        </div>
        <div>
          <small>Tester</small>
          <strong>{rows.length}</strong>
        </div>
      </div>
      <table className="ex-table">
        <caption>Vurderinger per test</caption>
        <thead>
          <tr>
            <th>Test</th>
            <th>Vurderinger</th>
            <th>Snitt</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.test.id}>
              <th scope="row">
                <button onClick={() => onTest(row.test.id)}>{row.test.name}</button>
              </th>
              <td>{row.scores.length}</td>
              <td>{average(row.scores)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function People({
  test,
  tests,
  state,
  onTest,
  manage,
  onAction,
  selectedPersonId,
}: {
  test: TasteTest
  tests: TasteTest[]
  state: AppState
  manage: boolean
  onTest: ExploreProps['onTest']
  onAction: ExploreProps['onAction']
  selectedPersonId?: string
}) {
  const [selected, setSelected] = useState(
    () =>
      selectedPersonId ?? test.participants.find((person) => person.userId === state.user?.id)?.id,
  )
  const person = test.participants.find((person) => person.id === selected) ?? test.participants[0]
  return (
    <div className="ex-people">
      <section className="panel explore">
        <div className="ex-head">
          <div>
            <h2>Deltakere i testen</h2>
            <p>{test.name}</p>
          </div>
          {manage && (
            <button className="button secondary" onClick={() => onAction('participant')}>
              <UsersRound size={16} />
              Administrer deltakere
            </button>
          )}
        </div>
        {!person && <p className="ex-empty">Testen venter på sin første deltaker.</p>}
        {person && (
          <label className="ex-person-picker">
            Velg deltaker
            <select value={person.id} onChange={(event) => setSelected(event.target.value)}>
              {test.participants.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} · {member.userId ? 'Brukerkonto' : 'Gjest'}
                </option>
              ))}
            </select>
          </label>
        )}
        <ul className="ex-clean ex-person-list">
          {test.participants.map((member) => (
            <li key={member.id}>
              <button
                className="ex-line ex-person"
                aria-pressed={member.id === person?.id}
                onClick={() => setSelected(member.id)}
              >
                <span className="ex-line-main">
                  <strong>{member.name}</strong>
                  <small>{member.userId ? 'Brukerkonto' : 'Gjest'}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>
      {person && <Profile person={person} test={test} tests={tests} onTest={onTest} />}
    </div>
  )
}

export function Explore(props: ExploreProps) {
  const { page, test, state, tests, onTest, onEntry, onAction } = props
  if (page === 'Tester') return <Tests {...props} />
  if (!test)
    return (
      <section className="panel explore">
        <p className="ex-empty">
          Velg eller opprett en test for å se {page.toLocaleLowerCase('nb')}.
        </p>
      </section>
    )
  const manage = Boolean(
    state.user && (state.user.role === 'admin' || test.ownerId === state.user.id),
  )
  if (page === 'Kalender')
    return <Calendar test={test} manage={manage} onEntry={onEntry} onAction={onAction} />
  if (page === 'Deltakere')
    return (
      <People
        key={test.id + '/' + (props.selectedPersonId ?? '')}
        selectedPersonId={props.selectedPersonId}
        test={test}
        tests={tests}
        state={state}
        manage={manage}
        onTest={onTest}
        onAction={onAction}
      />
    )
  return (
    <section className="panel explore">
      <div className="ex-head">
        <h2>{test.name}</h2>
      </div>
      {!test.activity.length && <p className="ex-empty">Ingen hendelser er registrert i testen.</p>}
      <ol className="ex-clean ex-log">
        {[...test.activity]
          .sort((a, b) => b.at.localeCompare(a.at))
          .map((activity) => (
            <li key={activity.id}>
              <time dateTime={activity.at}>
                {dateLabel(activity.at, { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
              <span>{activity.text}</span>
            </li>
          ))}
      </ol>
    </section>
  )
}
