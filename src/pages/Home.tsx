import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Check, DoorClosed, DoorOpen, Plus } from 'lucide-react'
import type { Reveal, TasteTest } from '../../shared/types'
import { photoUrl } from '../../shared/photo'
import { post } from '../api'
import { count, dateLabel, periodLabel } from '../format'
import {
  canManage,
  doorCount,
  links,
  pastel,
  progress,
  ranking,
  statusLabel,
  testStatus,
  partial,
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
  RevealField,
  ScoreBadge,
  useRequest,
} from '../ui'
import './home.css'

export const statusChip = {
  planned: { className: 'chip info', icon: DoorClosed },
  running: { className: 'chip ok', icon: DoorOpen },
  ended: { className: 'chip', icon: Check },
}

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
  const chip = statusChip[status]
  const { opened, total } = progress(test, p.today)
  const top = ranking(test, canManage(test, p.state.user), p.today)[0]
  const lead = top && test.entries.find((entry) => entry.id === top.entryId)
  const note = top && partial(test, top)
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
            {statusLabel[status]}
          </span>
        </div>
        <p className="muted">{periodLabel(test, true)}</p>
        <p className="muted">
          {count(test.participants.length, 'deltaker', 'deltakere')} · {opened} av {total} luker
          åpnet
        </p>
      </div>
      <div className="cell calendar-lead" data-pastel={pastel(index)}>
        {lead ? (
          <>
            <p className="lead-label">
              <RankMedal rank={1} />
              {status === 'ended' ? 'Vinner' : note ? 'Leder foreløpig' : 'Leder nå'}
              {status !== 'ended' && note && <span className="lead-note">{note} har gitt poeng</span>}
            </p>
            <Bottle entry={lead} testId={test.id} />
            <NamePlate name={lead} />
            <ScoreBadge value={top.average} color={lead.color} />
          </>
        ) : (
          <p className="lead-none">
            {status === 'planned'
              ? 'Første luke åpner ' + dateLabel(test.startDate, { day: 'numeric', month: 'long' })
              : 'Ingen poeng ennå'}
          </p>
        )}
      </div>
    </li>
  )
}

function NewCalendar(p: PageProps) {
  const year = p.today.slice(0, 4)
  const [start, setStart] = useState(year + '-12-01')
  const [end, setEnd] = useState(year + '-12-24')
  const [reveal, setReveal] = useState<Reveal>('hidden')
  const { busy, error, run } = useRequest()
  const doors = start && end && start <= end ? doorCount({ startDate: start, endDate: end }) : 0

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name')).trim()
    void run(async () => {
      const { id } = await post<{ id: string }>('tests', {
        name,
        startDate: start,
        endDate: end,
        reveal,
      })
      await p.reload()
      p.notify('Kalenderen er opprettet. Legg inn brusene.')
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
          <input name="name" required maxLength={160} placeholder="Familiens julebrustest" />
        </Field>
        <div className="cols-2">
          <Field label="Første dag">
            <input
              type="date"
              required
              value={start}
              onChange={(event) => {
                const date = event.currentTarget.value
                setStart(date)
                if (date > end) setEnd(date)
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
        <RevealField value={reveal} onChange={setReveal} />
        <ErrorNote>{error}</ErrorNote>
        <div className="row">
          <Button type="submit" busy={busy && 'Oppretter …'}>
            Opprett kalender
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
      p.notify('2025-arkivet er importert.')
      p.go(links.test(id))
    })
  const ended = p.tests.filter((test) => testStatus(test, p.today) === 'ended')
  // The running calendar first, then the planned ones.
  const current = p.tests
    .filter((test) => !ended.includes(test))
    .sort(
      (a, b) =>
        Number(testStatus(b, p.today) === 'running') - Number(testStatus(a, p.today) === 'running'),
    )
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
        {create}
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
      ) : (
        <EmptyState
          title="Lag familiens første kalender"
          action={
            <>
              {create}
              {p.state.user?.role === 'admin' && (
                <Button
                  variant="secondary"
                  busy={busy && 'Importerer …'}
                  onClick={() => void importArchive()}
                >
                  Importer 2025-arkivet
                </Button>
              )}
            </>
          }
        >
          <p>
            En kalender er en julebrustest med én luke per dag. Bak hver luke ligger en brus som
            bordet smaker og gir poeng.
          </p>
          <ol className="steps">
            <li>
              <b>Lag kalender.</b> Velg navn og datoer.
            </li>
            <li>
              <b>Legg inn brus.</b> Én per luke. Du kan lime inn en hel liste.
            </li>
            <li>
              <b>Inviter bordet.</b> Legg til deltakerne, med konto eller bare navn.
            </li>
          </ol>
        </EmptyState>
      )}
    </div>
  )
}
