import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Circle, CircleCheck, Eye, Medal, Pencil, Plus, Trophy, Users } from 'lucide-react'
import type { Entry } from '../../shared/types'
import { InstallHint } from '../appearance'
import { count, dateLabel, longDate, points } from '../format'
import {
  days,
  isVisible,
  links,
  missing,
  pastel,
  ranking,
  ribbon,
  roundTable,
  satOut,
  scoreAverage,
  sealed,
  shows,
  testStatus,
  aheadText,
  topThree,
} from '../model'
import type { Day, TestPageProps } from '../model'
import {
  Bottle,
  DoorTab,
  NamePlate,
  PersonChip,
  RankMedal,
  ScoreBadge,
  Sealed,
  SodaMeta,
  SodaTitle,
  cls,
} from '../ui'
import { LeftList } from './CatchUp'
import { Finale, FinishCalendar } from './Finale'
import { catchUp, firstMissing, leftHeading, sheetLink, whoIsMissing } from './left'
import { EditSoda } from './product-form'
import './calendar.css'

export default function Calendar(p: TestPageProps) {
  const { test, today, me } = p
  // Date of the closed door that is asking "Tjuvtitte?", and of the door a peek just opened.
  const [asking, setAsking] = useState<string | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const grid = useRef<HTMLOListElement>(null)
  // The peek question swaps the door's element; focus follows to whatever the door is after the render.
  const focusDate = useRef<string | null>(null)
  useEffect(() => {
    if (!focusDate.current) return
    grid.current
      ?.querySelector<HTMLElement>(`[data-date="${focusDate.current}"] :is(a[href], button)`)
      ?.focus()
    focusDate.current = null
  })

  // Today's door swings open the first time each person sees it on this device.
  const doorKey = `brusklubben.luke.${test.id}.${p.state.user?.id}`
  const [doorSeen] = useState(() => {
    try {
      return localStorage.getItem(doorKey)
    } catch {
      return null
    }
  })
  const swings = doorSeen !== today
  // Shut until it is on the screen: on a phone it often starts below today's panel.
  const [doorInView, setDoorInView] = useState(false)
  useEffect(() => {
    const todays = grid.current?.querySelector('.door.today')
    if (!swings || !todays) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        setDoorInView(true)
        try {
          localStorage.setItem(doorKey, today)
        } catch {
          /* No storage: it swings open again next time. */
        }
      },
      { threshold: 0.6 },
    )
    observer.observe(todays)
    return () => observer.disconnect()
  }, [swings, doorKey, today])

  const manage = p.canManage
  const seen = (entry: Entry) => isVisible(test, entry, manage, today)
  const status = testStatus(test, today)
  const list = days(test)
  const standings = ranking(test, manage, today)
  const standing = (entry: Entry) => standings.find((row) => row.entryId === entry.id)
  // Scored, or sitting the soda out.
  const scored = (entryId: string, participantId: string) =>
    [...test.scores, ...(test.skips ?? [])].some(
      (s) => s.entryId === entryId && s.participantId === participantId,
    )
  const sheet = (entry: Entry, participantId: string) =>
    links.day(test.id, entry.date, { participantId, entryId: entry.id })

  // The door number is the date inside one month; otherwise the door needs the month as well.
  const oneMonth = test.startDate.slice(0, 7) === test.endDate.slice(0, 7)
  const doorDate = (date: string) =>
    dateLabel(date, oneMonth ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' })

  function ask(date: string) {
    focusDate.current = date
    setAsking(date)
  }
  function answer(day: Day, yes: boolean) {
    focusDate.current = day.date
    setAsking(null)
    if (!yes) return
    setOpened(day.date)
    for (const entry of day.entries) p.peek(entry.id)
  }

  // Once everyone is done, a participant may only change the notes.
  const editLabel = (entry: Entry) =>
    p.canManage || missing(test, entry.id).length ? 'Endre poeng' : 'Endre notat'

  // What the viewer can do with a soda's score sheet from here, most wanted first.
  function scoreLinks(entry: Entry) {
    const table = roundTable(test, entry.id)
    const mine = table.find((row) => row.participant.id === me?.id)
    // Scoring for others is offered only to a leader who is not at the table: the default is your own sheet.
    const waiting = p.canManage && !me ? firstMissing(missing(test, entry.id)) : undefined
    const actions: { href: string; label: string; primary: boolean }[] = []
    if (mine && !mine.score)
      actions.push({ href: sheet(entry, mine.participant.id), label: 'Gi poeng', primary: true })
    else if (waiting)
      actions.push({
        href: sheet(entry, waiting.id),
        label: 'Gi poeng for ' + waiting.name,
        primary: true,
      })
    if (mine?.score)
      actions.push({ href: sheet(entry, mine.participant.id), label: editLabel(entry), primary: false })
    return actions
  }

  function door(day: Day, index: number) {
    const main = day.entries[0]
    const isToday = day.date === today
    const numeral = (
      <span className="door-numeral">
        <span className="sr-only">Luke </span>
        {day.door}
      </span>
    )
    const date = <span className="door-date">{doorDate(day.date)}</span>

    if (!main) {
      const flag = isToday && <span className="door-flag">I dag</span>
      return manage ? (
        <a className="door blank" href={links.setup(test.id, 'bruser', day.date)}>
          {numeral}
          {date}
          {flag}
          <span className="door-add">
            <Plus size={16} aria-hidden="true" />
            <span>Legg inn brus</span>
          </span>
        </a>
      ) : (
        <div className="door blank">
          {numeral}
          {date}
          {flag}
          <span className="sr-only">Ingen brus</span>
        </div>
      )
    }

    if (!seen(main)) {
      const opens = 'Åpner ' + longDate(day.date)
      if (asking === day.date)
        return (
          <div
            className="cell door asking"
            role="group"
            aria-label={`Tjuvtitte på luke ${day.door}?`}
            onKeyDown={(event) => event.key === 'Escape' && answer(day, false)}
          >
            <span className="door-ask" aria-hidden="true">
              Tjuvtitte?
            </span>
            <button type="button" className="button compact" onClick={() => answer(day, true)}>
              Ja, vis
            </button>
            <button
              type="button"
              className="button secondary compact"
              onClick={() => answer(day, false)}
            >
              Nei
            </button>
          </div>
        )
      return test.reveal === 'peek' && !main.hidden ? (
        <button
          type="button"
          className="cell door closed"
          title={opens + '. Trykk for å tjuvtitte.'}
          onClick={() => ask(day.date)}
        >
          {numeral}
          {date}
          <Eye className="door-eye" size={14} aria-hidden="true" />
          <span className="sr-only">Lukket. {opens}. Tjuvtitte?</span>
        </button>
      ) : (
        <a className="cell door closed" role="link" aria-disabled="true" title={opens}>
          {numeral}
          {date}
          <span className="sr-only">Lukket. {opens}.</span>
        </a>
      )
    }

    const extra = day.entries.length - 1
    // `waiting`: the viewer has a bonus soda behind this door left to score.
    const bonus = (waiting = false) =>
      extra > 0 && (
        <span
          className={cls('door-bonus', waiting && 'waiting')}
          title={waiting ? 'Bonusbrus mangler poeng fra deg' : undefined}
        >
          +{extra}
          {waiting ? (
            <>
              <Pencil size={12} strokeWidth={2.5} aria-hidden="true" />
              <span className="sr-only"> bonus, mangler poeng fra deg</span>
            </>
          ) : (
            <span className="door-bonus-word"> bonus</span>
          )}
        </span>
      )

    if (day.date > today) {
      const peeked = !manage && test.reveal === 'peek'
      return (
        <a
          className={cls('cell door planned', peeked && 'peeked', opened === day.date && 'opens')}
          data-door={day.door}
          href={links.day(test.id, day.date)}
          title={main.name}
        >
          {numeral}
          {date}
          <span className="door-plan">
            <span>
              <Bottle entry={main} testId={test.id} size="s" />
              {bonus()}
            </span>
            <span className="door-plan-name">
              <SodaTitle soda={main} stack />
            </span>
          </span>
          {peeked && (
            <span className="door-peeked">
              <Eye size={14} aria-hidden="true" />
              <span className="sr-only">Tjuvtittet</span>
            </span>
          )}
        </a>
      )
    }

    const row = standing(main)
    // The sodas behind the door the viewer has not scored yet, ordinary soda first.
    const missing = me ? day.entries.filter((entry) => seen(entry) && !scored(entry.id, me.id)) : []
    const href = missing[0] && me ? sheet(missing[0], me.id) : links.day(test.id, day.date)
    const mainMissing = missing.includes(main)
    const value = (
      <span className="door-value">
        {mainMissing ? (
          <span className="door-cue" title="Du har ikke gitt poeng">
            <Pencil size={12} strokeWidth={2.5} aria-hidden="true" />
            <span className="door-cue-word">Gi poeng</span>
          </span>
        ) : (
          <>
            <span className="sr-only">Snitt </span>
            <ScoreBadge value={row?.average} color={main.color} star sealed={sealed(test, main.id)} />
          </>
        )}
        {bonus(missing.some((entry) => entry !== main))}
      </span>
    )
    // The top three show on their door. An icon replaces the digit, which read like a door number.
    const place = row?.rank
    const ahead = row && aheadText(row, standings)
    const PlaceIcon = place === 1 ? Trophy : Medal
    const medal = !!place && place <= 3 && (
      <span className={`medal medal-${place}`} title={[`${place}. plass totalt`, ahead].filter(Boolean).join(', ')}>
        <PlaceIcon size={12} strokeWidth={2.5} aria-hidden="true" />
        <span className="sr-only">{[`${place}. plass`, ahead].filter(Boolean).join(', ')}</span>
      </span>
    )

    if (isToday)
      return (
        <a
          className={cls('cell door today', swings && 'opens', swings && !doorInView && 'shut')}
          data-door={day.door}
          data-ribbon={ribbon(main.color)}
          href={href}
          title={main.name}
          aria-current="date"
        >
          <span className="door-top">
            {numeral}
            <span className="door-flag">I dag</span>
          </span>
          <span className="door-mid">
            <span className="door-portrait">
              <Bottle entry={main} testId={test.id} />
              {!mainMissing && medal}
            </span>
            {value}
          </span>
          <span className="door-today-name">
            <SodaTitle soda={main} stack />
          </span>
        </a>
      )

    const table = roundTable(test, main.id)
    const done = table.filter((r) => r.score).length
    return (
      <a className="cell door opened" data-pastel={pastel(index)} href={href} title={main.name}>
        <span className="door-top">
          <DoorTab n={day.door} />
          {date}
          {table.length > 0 &&
            (done === table.length ? (
              <span className="door-state all" title="Alle er ferdige">
                <Check size={14} strokeWidth={3} aria-hidden="true" />
                <span className="sr-only">Alle er ferdige</span>
              </span>
            ) : (
              <span className="door-state" title={`${done} av ${table.length} har gitt poeng`}>
                <Users size={12} strokeWidth={2.5} aria-hidden="true" />
                {done}/{table.length}
                <span className="sr-only"> har gitt poeng</span>
              </span>
            ))}
        </span>
        <span className="door-mid">
          <span className="door-portrait">
            <Bottle entry={main} testId={test.id} />
            {medal}
          </span>
          {value}
        </span>
        <NamePlate name={main} />
      </a>
    )
  }

  function people(entry: Entry) {
    const table = roundTable(test, entry.id, true)
    if (!table.length) return null
    const seated = table.filter((row) => !row.skipped)
    const done = seated.filter((row) => row.score).length
    const mineFirst = [...table].sort(
      (a, b) => Number(b.participant.id === me?.id) - Number(a.participant.id === me?.id),
    )
    return (
      <div className="today-table">
        <div className="row spread">
          <h3>Rundt bordet</h3>
          <span className="muted small">
            {done} av {seated.length} har gitt poeng
          </span>
        </div>
        <ul className="today-people">
          {mineFirst.map(({ participant, score, skipped }) => {
            const chip = (
              <PersonChip
                name={participant.name}
                userId={participant.userId}
                value={
                  score
                    ? shows(test, score, me?.id)
                      ? points(scoreAverage(score))
                      : <Sealed short />
                    : skipped
                      ? 'står over'
                      : undefined
                }
              />
            )
            return (
              <li key={participant.id}>
                {p.canManage || (participant.id === me?.id && !satOut(test, entry.id, participant.id)) ? (
                  <a href={sheet(entry, participant.id)}>
                    {chip}
                    <span className="sr-only">, {score ? editLabel(entry).toLowerCase() : 'gi poeng'}</span>
                  </a>
                ) : (
                  chip
                )}
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  const begun = !!me && test.scores.some((score) => score.participantId === me.id)
  // Above the viewer's own "Gi poeng", until their first points in this calendar.
  const howTo = !begun && (
    <p className="muted small">
      Smak brusen og gi poeng fra 0 til 10. De andre ser poengene dine først når alle er ferdige.
    </p>
  )

  const behind = catchUp(p)
  // Under the count of sodas left, the panel's own heading steps down.
  const Heading = behind ? 'h3' : 'h2'
  const titleId = behind ? undefined : 'today-title'

  // The table is behind: what is left, the oldest soda the viewer is missing, and who the rest wait for.
  function catchUpPanel({ left, card, rest }: NonNullable<typeof behind>) {
    const entry = card?.entry
    const index = list.findIndex((day) => day.date === entry?.date)
    const { title, note } = leftHeading(p, left)
    return (
      <>
        <div>
          <h2 id="today-title">{title}</h2>
          {note && <p className="muted">{note}</p>}
        </div>
        {entry ? (
          <>
            <div className="today-head">
              <span className="cell today-portrait" data-pastel={pastel(index)}>
                <Bottle entry={entry} testId={test.id} size="l" zoom />
              </span>
              <div className="today-title">
                <h3>
                  <a href={links.day(test.id, entry.date)}>
                    <SodaTitle soda={entry} stack />
                  </a>
                </h3>
                <p className="today-when">
                  <DoorTab n={list[index].door} /> {longDate(entry.date)}
                </p>
                <p className="muted small">
                  {entry.bonus && 'Bonusbrus · '}
                  {whoIsMissing(p, card)}
                </p>
              </div>
            </div>
            {howTo}
            <a className="button wide" href={sheetLink(p, entry)}>
              Gi poeng
            </a>
          </>
        ) : (
          status === 'running' && todayPanel()
        )}
        <LeftList v={p} rows={rest} />
        {status === 'ended' && p.canManage && <FinishCalendar p={p} left={left.length} />}
      </>
    )
  }

  function todayPanel() {
    // Ended with a winner or a leader shows the finale instead of this panel.
    if (status === 'ended')
      return (
        <div className="empty">
          <Bottle entry={{ color: '' }} size="l" />
          <h2 id="today-title">Kalenderen er avsluttet</h2>
          <p className="empty-text">Ingen bruser fikk poeng, så det ble ingen vinner.</p>
        </div>
      )

    if (status === 'planned') {
      const first = list.find((day) => day.entries.length)?.date ?? test.startDate
      const wait = Math.round((Date.parse(first) - Date.parse(today)) / 86_400_000)
      const planned = list.filter((day) => day.entries.length).length
      const steps = [
        {
          href: links.setup(test.id),
          title: 'Bruser',
          text: `${planned} av ${list.length} luker har brus`,
          done: planned === list.length,
        },
        {
          href: links.setup(test.id, 'deltakere'),
          title: 'Deltakere',
          text: count(test.participants.length, 'deltaker', 'deltakere') + ' rundt bordet',
          done: test.participants.length > 1,
        },
      ]
      return (
        <>
          <div className="empty">
            <Bottle entry={{ color: 'Rød' }} size="l" />
            <h2 id="today-title">Første luke åpner {longDate(first)}</h2>
            <p className="empty-text">
              {wait === 1 ? 'Det er i morgen. ' : wait <= 60 && `Det er om ${wait} dager. `}
              {manage
                ? 'Gjør kalenderen klar før bordet samles.'
                : 'Da åpner én luke hver dag, og alle rundt bordet gir poeng til brusen bak den. Du trenger ikke gjøre noe før da.'}
              {!manage && test.reveal === 'peek' && ' Trykk på en lukket luke hvis du vil tjuvtitte.'}
            </p>
          </div>
          {manage && (
            <ul className="checklist">
              {steps.map((step) => (
                <li key={step.title}>
                  <a href={step.href}>
                    {step.done ? (
                      <CircleCheck className="check-done" size={22} aria-hidden="true" />
                    ) : (
                      <Circle className="check-open" size={22} aria-hidden="true" />
                    )}
                    <span>
                      <b>{step.title}</b>
                      <small>
                        {step.text}
                        <span className="sr-only">{step.done ? ', klart' : ', gjenstår'}</span>
                      </small>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )
    }

    const index = list.findIndex((day) => day.date === today)
    const day = list[index]
    const [main, ...extras] = day.entries
    if (!main) {
      const next = list.find((d) => d.date > today && d.entries.length)
      const none = !test.entries.length
      return (
        <div className="empty">
          <Bottle entry={{ color: '' }} size="l" />
          <Heading id={titleId}>{none ? 'Ingen bruser ennå' : 'Ingen brus i dag'}</Heading>
          <p className="empty-text">
            {none
              ? manage
                ? 'Legg inn én brus per luke, gjerne en hel liste på én gang. Luker kan stå tomme.'
                : 'Testlederen legger inn brusene. Du trenger ikke gjøre noe.'
              : next
                ? `Neste luke åpner ${longDate(next.date)}.`
                : 'Det er ikke flere bruser i kalenderen.'}
          </p>
          {manage && (
            // An empty calendar has the field for a whole list; otherwise straight to today's door.
            <a className="button" href={none ? links.setup(test.id) : links.setup(test.id, 'bruser', today)}>
              <Plus size={18} aria-hidden="true" />
              Legg inn brus
            </a>
          )}
        </div>
      )
    }

    const row = standing(main)
    const actions = scoreLinks(main)
    const table = roundTable(test, main.id)
    const mine = table.find((r) => r.participant.id === me?.id)
    const next = list.find((d) => d.date > today && d.entries.length)
    return (
      <>
        <div className="today-head">
          <div className="photo-facts">
            <span className="cell today-portrait" data-pastel={pastel(index)}>
              <Bottle entry={main} testId={test.id} size="l" zoom />
            </span>
            <SodaMeta entry={main} />
          </div>
          <div className="today-title">
            {manage && <EditSoda p={p} entry={main} testId={test.id} />}
            <Heading id={titleId}>
              <a href={links.day(test.id, today)}>
                <SodaTitle soda={main} stack />
              </a>
            </Heading>
            <p className="today-when">
              <DoorTab n={day.door} /> I dag,{' '}
              {dateLabel(today, { day: 'numeric', month: 'long' }).replace(' ', ' ')}
            </p>
          </div>
        </div>
        {(row || mine?.score) && (
          <p className="today-score">
            {row && <RankMedal rank={row.rank} />}
            <ScoreBadge value={row?.average} color={main.color} sealed />
            <span>
              {row ? 'i snitt' : 'Snittet vises når alle har gitt poeng'}
              {mine?.score && ` · du ga ${points(scoreAverage(mine.score))}`}
            </span>
          </p>
        )}
        {mine && !mine.score && howTo}
        {row ? (
          // The evening is over: what comes next, and changing something is only a quiet link.
          <p className="today-next">
            {next && (
              <span>
                Neste luke åpner{' '}
                {Date.parse(next.date) - Date.parse(today) === 86_400_000 ? 'i morgen' : longDate(next.date)}.
              </span>
            )}
            <a className="link" href={actions[0]?.href ?? links.day(test.id, today)}>
              {actions[0]?.label ?? 'Åpne luken'}
            </a>
          </p>
        ) : actions.length > 0 ? (
          <div className="today-actions">
            {actions.map((action) => (
              <a
                key={action.label}
                className={cls('button', !action.primary && 'secondary')}
                href={action.href}
              >
                {action.label}
              </a>
            ))}
          </div>
        ) : (
          <a className="button secondary wide" href={links.day(test.id, today)}>
            Åpne luken
          </a>
        )}
        {people(main)}
        {extras.length > 0 && (
          <ul className="today-bonus">
            {extras.map((entry) => {
              const [action] = scoreLinks(entry)
              return (
                <li key={entry.id}>
                  <Bottle entry={entry} testId={test.id} size="s" zoom />
                  <a className="today-bonus-name" href={links.day(test.id, today)}>
                    <b>
                      <SodaTitle soda={entry} />
                    </b>
                    <small>Bonusbrus</small>
                  </a>
                  {action ? (
                    <a
                      className={cls('button compact', !action.primary && 'secondary')}
                      href={action.href}
                    >
                      {action.label}
                      <span className="sr-only"> til {entry.name}</span>
                    </a>
                  ) : (
                    <ScoreBadge value={standing(entry)?.average} color={entry.color} small sealed={sealed(test, entry.id)} />
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </>
    )
  }

  // Once the last door is behind us and a soda has a place, the podium takes over today's panel and the standings.
  const over = status === 'ended' && standings.length > 0
  return (
    <div className={cls('cal', over && 'over')}>
      {over ? (
        <Finale p={p} standings={standings} left={behind?.left ?? []} />
      ) : (
        <section className="card cal-today" aria-labelledby="today-title">
          {behind ? catchUpPanel(behind) : todayPanel()}
        </section>
      )}

      <section className="cal-doors" aria-labelledby="doors-title">
        <h2 className="sr-only" id="doors-title">
          Luker
        </h2>
        {!test.participants.length && (
          <p className="banner">
            <span>
              Ingen deltakere ennå.{' '}
              {manage
                ? 'Legg til dem som skal smake, med konto eller bare navn, så kan bordet gi poeng.'
                : 'Når testlederen har lagt til dem som skal smake, kan bordet gi poeng.'}
            </span>
            {manage && (
              <a className="link" href={links.setup(test.id, 'deltakere')}>
                Legg til deltakere
              </a>
            )}
          </p>
        )}
        <ol className="doors" ref={grid}>
          {list.map((day, index) => (
            <li key={day.date} data-date={day.date}>
              {door(day, index)}
            </li>
          ))}
        </ol>
      </section>

      {!over && (
      <section className="card cal-standings" aria-labelledby="standings-title">
        <h2 id="standings-title">Stillingen</h2>
        {standings.length ? (
          <>
            <ol className="standing">
              {topThree(standings).map((row) => {
                const entry = test.entries.find((e) => e.id === row.entryId)!
                const ahead = aheadText(row, standings)
                return (
                  <li key={row.entryId}>
                    <RankMedal rank={row.rank} />
                    <Bottle entry={entry} testId={test.id} zoom />
                    <a href={links.day(test.id, entry.date)}>
                      <span>
                        <SodaTitle soda={entry} stack />
                        {ahead && <small className="ahead">{ahead}</small>}
                      </span>
                    </a>
                    <b className="num">{points(row.average)}</b>
                  </li>
                )
              })}
            </ol>
            <a className="link" href={links.results(test.id)}>
              Se alle resultatene
            </a>
          </>
        ) : (
          <p className="muted">
            Stillingen kommer når alle har gitt poeng til den første brusen.
          </p>
        )}
      </section>
      )}
      {p.state.user && (status === 'planned' || (status === 'running' && begun)) && (
        <InstallHint userId={p.state.user.id} />
      )}
    </div>
  )
}
