import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Check, DoorClosed, DoorOpen, Hourglass, Plus } from 'lucide-react'
import type { TasteTest } from '../../shared/types'
import { photoUrl } from '../../shared/photo'
import { post } from '../api'
import { count, dateLabel, periodLabel } from '../format'
import {
  addDays,
  canManage,
  doorCount,
  finished,
  links,
  myUnscored,
  pastel,
  progress,
  ranking,
  statusLabel,
  testStatus,
  viewerParticipant,
} from '../model'
import type { PageProps } from '../model'
import {
  Bottle,
  Button,
  EmptyState,
  ErrorNote,
  Field,
  NamePlate,
  RankMedal,
  ScoreBadge,
  useRequest,
} from '../ui'
import { useUnsaved } from '../unsaved'
import './home.css'

export const statusChip = {
  planned: { className: 'chip info', icon: DoorClosed },
  running: { className: 'chip ok', icon: DoorOpen },
  ended: { className: 'chip', icon: Check },
}
// Past its last day with sodas still left to score: not over yet.
const unfinished = (test: TasteTest, today: string) =>
  testStatus(test, today) === 'ended' && !finished(test, today)

function CalendarCard({
  test,
  index,
  p,
  heading: Heading = 'h2',
}: {
  test: TasteTest
  index: number
  p: PageProps
  heading?: 'h2' | 'h3'
}) {
  const status = testStatus(test, p.today)
  const chip = unfinished(test, p.today)
    ? { className: 'chip waiting', icon: Hourglass, label: 'Mangler poeng' }
    : { ...statusChip[status], label: statusLabel[status] }
  const mine = myUnscored(test, viewerParticipant(test, p.state.user), p.today).length
  const { opened, total } = progress(test, p.today)
  const top = ranking(test, canManage(test, p.state.user), p.today)[0]
  const lead = top && test.entries.find((entry) => entry.id === top.entryId)
  return (
    <li className="card calendar-card">
      <div className="calendar-info">
        {test.photoId && (
          <img className="calendar-photo" src={photoUrl(test.id, test.photoId)} alt="" />
        )}
        <div className="row">
          <Heading>
            <a href={links.test(test.id)}>{test.name}</a>
          </Heading>
          <span className={chip.className}>
            <chip.icon size={14} aria-hidden="true" />
            {chip.label}
          </span>
        </div>
        <p className="muted">{periodLabel(test, true)}</p>
        <p className="muted">
          {count(test.participants.length, 'deltaker', 'deltakere')} · {opened} av {total} luker
          åpnet
        </p>
        {mine > 0 && (
          <p>
            <b>Du mangler {count(mine, 'brus', 'bruser')}</b>
          </p>
        )}
      </div>
      <div className="cell calendar-lead" data-pastel={pastel(index)}>
        {lead ? (
          <>
            <p className="lead-label">
              <RankMedal rank={1} />
              {finished(test, p.today) ? 'Vinner' : 'Leder nå'}
            </p>
            <Bottle entry={lead} testId={test.id} />
            <NamePlate name={lead} />
            <ScoreBadge value={top.average} color={lead.color} />
          </>
        ) : (
          <p className="lead-none">
            {status === 'planned'
              ? 'Første luke åpner ' + dateLabel(test.startDate, { day: 'numeric', month: 'long' })
              : 'Ingen stilling ennå'}
          </p>
        )}
      </div>
    </li>
  )
}

function NewCalendar(p: PageProps) {
  // This December, or the next one when it is over.
  const year = Number(p.today.slice(0, 4)) + (p.today.slice(5) > '12-24' ? 1 : 0)
  const [start, setStart] = useState(year + '-12-01')
  const [end, setEnd] = useState(year + '-12-24')
  // The suggested name follows the year until the leader writes one.
  const [typed, setTyped] = useState<string>()
  const name = typed ?? 'Julebrus ' + (start.slice(0, 4) || year)
  const { busy, error, run } = useRequest()
  useUnsaved(
    (typed !== undefined || start !== year + '-12-01' || end !== year + '-12-24') &&
      'Kalenderen er ikke lagret.',
  )
  const doors = start && end && start <= end ? doorCount({ startDate: start, endDate: end }) : 0

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      const { id } = await post<{ id: string }>('tests', {
        name: name.trim(),
        startDate: start,
        endDate: end,
      })
      await p.reload()
      p.notify('Kalenderen er klar. Legg inn brusene.')
      p.go(links.setup(id))
    })
  }

  return (
    <div className="narrow stack">
      <a className="back-link" href={links.home}>
        <ArrowLeft size={18} aria-hidden="true" />
        Kalendere
      </a>
      <h1>Ny kalender</h1>
      <form className="card stack" onSubmit={submit}>
        <Field label="Navn">
          <input
            required
            maxLength={160}
            autoComplete="off"
            value={name}
            onChange={(event) => setTyped(event.currentTarget.value)}
          />
        </Field>
        <div className="cols-2">
          <Field label="Første dag">
            <input
              type="date"
              required
              value={start}
              onChange={(event) => {
                const date = event.currentTarget.value
                // The last day follows, so the number of doors stays.
                if (date && doors) setEnd(addDays(date, doors - 1))
                setStart(date)
              }}
            />
          </Field>
          <Field label="Siste dag">
            <input
              type="date"
              required
              min={start}
              value={end}
              onChange={(event) => setEnd(event.currentTarget.value)}
            />
          </Field>
        </div>
        <p className="field-hint">
          {doors > 0 && count(doors, 'luke', 'luker') + ', én per dag. '}
          Du blir testleder og første deltaker.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <div className="row">
          <Button type="submit" busy={busy && 'Lager …'}>
            Lag kalenderen
          </Button>
          <a className="button quiet" href={links.home}>
            Avbryt
          </a>
        </div>
      </form>
    </div>
  )
}

export default function Home(p: PageProps) {
  const { busy, error, run } = useRequest()
  if (p.route.page === 'new') return <NewCalendar {...p} />

  const importArchive = () =>
    run(async () => {
      const { id } = await post<{ id: string }>('tests/import-2025')
      await p.reload()
      p.notify('Kalenderen fra 2025 er hentet inn.')
      p.go(links.test(id))
    })
  const ended = p.tests.filter((test) => finished(test, p.today))
  // The running calendar first, then those past their last day with sodas left, then the planned ones.
  const order = (test: TasteTest) =>
    ['running', 'ended', 'planned'].indexOf(testStatus(test, p.today))
  const current = p.tests
    .filter((test) => !ended.includes(test))
    .sort((a, b) => order(a) - order(b))
  const create = (
    <a className="button" href={links.create}>
      <Plus size={18} aria-hidden="true" />
      Ny kalender
    </a>
  )

  return (
    <div className="medium">
      <div className="page-head">
        <h1>Kalendere</h1>
        {p.tests.length > 0 && create}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {p.tests.length ? (
        <div className="stack loose">
          {current.length > 0 && (
            <ul className="stack">
              {current.map((test, index) => (
                <CalendarCard key={test.id} test={test} index={index} p={p} />
              ))}
            </ul>
          )}
          {ended.length > 0 && (
            <section className="stack" aria-labelledby="home-ended">
              <h2 id="home-ended">Avsluttede kalendere</h2>
              <ul className="stack">
                {ended.map((test, index) => (
                  <CalendarCard
                    key={test.id}
                    test={test}
                    index={current.length + index}
                    p={p}
                    heading="h3"
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : p.state.user?.role !== 'admin' ? (
        <EmptyState
          title="Du er ikke med i noen kalender ennå"
          action={
            <a className="button secondary" href={links.create}>
              <Plus size={18} aria-hidden="true" />
              Ny kalender
            </a>
          }
        >
          <p>Be testlederen legge deg til. Du kan også lage din egen kalender.</p>
        </EmptyState>
      ) : (
        <EmptyState
          title="Lag den første kalenderen"
          action={
            <>
              {create}
              <Button
                variant="secondary"
                busy={busy && 'Henter inn …'}
                onClick={() => void importArchive()}
              >
                Hent inn kalenderen fra 2025
              </Button>
            </>
          }
        >
          <p>
            En kalender har én luke per dag. Bak hver luke er det en brus som dere smaker og gir
            poeng.
          </p>
          <ol className="steps">
            <li>
              <b>Lag kalender.</b> Velg navn og datoer.
            </li>
            <li>
              <b>Legg inn brus.</b> Én per luke. Du kan lime inn en hel liste.
            </li>
            <li>
              <b>Legg til deltakerne.</b> Med konto eller bare navn.
            </li>
          </ol>
        </EmptyState>
      )}
    </div>
  )
}
