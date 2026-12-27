import { useEffect, useState } from 'react'
import { post } from '../api'
import { count } from '../format'
import { aheadText, links, splitName, topThree } from '../model'
import type { Standing, TestPageProps } from '../model'
import { Bottle, Button, Dialog, ErrorNote, RankMedal, ScoreBadge, SodaTitle, cls, useRequest } from '../ui'
import { LeftList, NextButton } from './CatchUp'
import { listed, nextFor } from './left'
import type { Left } from './left'

// The cast's curtain call once the last door is behind us: the top three on a podium. Nobody has won until
// every soda is scored, so while some are left the leader only leads, and the way on comes first.
export function Finale({
  p,
  standings,
  left,
}: {
  p: TestPageProps
  standings: Standing[]
  left: Left[]
}) {
  const { test } = p
  const entryOf = (row: Standing) => test.entries.find((e) => e.id === row.entryId)!
  const top = topThree(standings)
  const first = top.filter((row) => row.rank === 1)
  // Places are shared, so anyone past the third step stands on the same place as the last one there.
  const shared = top.slice(3)
  const leaders = new Set(first.map((row) => splitName(entryOf(row))[0]))
  const next = nextFor(p)
  // The podium rises the first time this device sees a winner, and never again for the same one.
  const winner = !left.length && first.length === 1 ? first[0].entryId : ''
  const key = 'brusklubben.winner.' + test.id
  const [seen] = useState(() => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  })
  useEffect(() => {
    if (!winner) return
    try {
      localStorage.setItem(key, winner)
    } catch {
      /* No storage: it rises again next time. */
    }
  }, [key, winner])
  return (
    <section className="card finale" aria-labelledby="finale-title">
      <h2 id="finale-title" tabIndex={-1}>
        {left.length || first.length < 2
          ? listed.format(leaders) + (left.length ? ' leder' : ' vant')
          : 'Delt førsteplass'}
      </h2>
      {left.length > 0 && (
        <p>
          {count(left.length, 'brus', 'bruser')} {p.me && !next ? 'venter på andre' : 'mangler poeng'}, så
          vinneren kan endre seg.
        </p>
      )}
      <ol className={cls('podium', !!winner && winner !== seen && 'rises')}>
        {top.slice(0, 3).map((row, place) => {
          const entry = entryOf(row)
          const ahead = aheadText(row, standings)
          return (
            <li key={row.entryId} className={'podium-' + (place + 1)}>
              <span
                className="cell podium-cell"
                // The medal's colour: a shared place shares its cell.
                data-pastel={(['butter', 'silver', 'bronze'] as const)[row.rank - 1]}
              >
                <Bottle entry={entry} testId={test.id} size={row.rank > 1 ? 'm' : 'l'} zoom />
              </span>
              <RankMedal rank={row.rank} />
              <a href={links.day(test.id, entry.date)}>
                <SodaTitle soda={entry} stack />
              </a>
              <ScoreBadge value={row.average} color={entry.color} small={row.rank > 1} />
              {ahead && <small className="ahead">{ahead}</small>}
            </li>
          )
        })}
      </ol>
      {shared.length > 0 && (
        <p>
          Delt {shared[0].rank}. plass med{' '}
          {shared.map((row, i) => (
            <span key={row.entryId}>
              {i > 0 && (i === shared.length - 1 ? ' og ' : ', ')}
              <a className="link" href={links.day(test.id, entryOf(row).date)}>
                {row.name}
              </a>
            </span>
          ))}
        </p>
      )}
      {!left.length && p.canManage && <PickWinner p={p} first={first} />}
      {left.length ? (
        <div className="finale-left">
          {next && <NextButton v={p} entry={next} />}
          <LeftList v={p} rows={left} />
        </div>
      ) : (
        <p className="finale-tally">
          {count(standings.length, 'brus', 'bruser')} smakt ·{' '}
          {count(test.participants.length, 'deltaker', 'deltakere')}
        </p>
      )}
      <a className="button secondary" href={links.results(test.id)}>
        Se alle resultatene
      </a>
      {left.length > 0 && p.canManage && <FinishCalendar p={p} left={left.length} />}
    </section>
  )
}

// Nothing in the points tells the sodas on first place apart: the leader decides, and can undo it.
function PickWinner({ p, first }: { p: TestPageProps; first: Standing[] }) {
  const { test } = p
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useRequest()
  const save = (entryId: string | null, message: string) =>
    void run(async () => {
      await post('tests/' + encodeURIComponent(test.id) + '/winner', { entryId })
      await p.reload()
      setAsking(false)
      p.notify(message)
      // The button that was pressed is gone.
      document.getElementById('finale-title')?.focus({ preventScroll: true })
    })
  // A tie that goes away takes the dialog with it, so it does not come back by itself with the next tie.
  if (asking && first.length < 2) setAsking(false)
  if (first[0].ahead === 'pick')
    return (
      <>
        <ErrorNote>{error}</ErrorNote>
        <Button
          variant="quiet"
          busy={busy && 'Angrer …'}
          onClick={() => save(null, 'Valget er angret. Førsteplassen er delt igjen.')}
        >
          Angre valget av vinner
        </Button>
      </>
    )
  if (first.length < 2) return null
  return (
    <>
      <Button onClick={() => setAsking(true)}>Velg vinneren</Button>
      {asking && (
        <Dialog title="Hvem vinner?" onClose={() => setAsking(false)}>
          <div className="stack">
            <p>Poengene skiller ikke disse brusene. Du kan angre valget etterpå.</p>
            {first.map((row) => (
              <Button
                key={row.entryId}
                variant="secondary"
                disabled={busy}
                onClick={() => save(row.entryId, row.name + ' er kåret til vinner.')}
              >
                {row.name}
              </Button>
            ))}
            <ErrorNote>{error}</ErrorNote>
          </div>
        </Dialog>
      )}
    </>
  )
}

// The leader's way out when some sodas will never be tasted.
export function FinishCalendar({ p, left }: { p: TestPageProps; left: number }) {
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useRequest()
  const them = left === 1 ? 'den' : 'dem'
  return (
    <>
      <Button variant="secondary" onClick={() => setAsking(true)}>
        Avslutt kalenderen
      </Button>
      {asking && (
        <Dialog title="Avslutte kalenderen?" onClose={() => setAsking(false)}>
          <div className="stack">
            <p>
              {count(left, 'brus', 'bruser')} mangler poeng. Alle som mangler, står over {them}. Poengene som er
              gitt, avgjør hvem som vinner.
            </p>
            <p className="muted small">
              En brus ingen har gitt poeng, får ingen plass. Vil noen likevel smake, trykker du «Angre» for dem
              i luken.
            </p>
            <ErrorNote>{error}</ErrorNote>
            <Button
              busy={busy && 'Avslutter …'}
              onClick={() =>
                void run(async () => {
                  await post('tests/' + encodeURIComponent(p.test.id) + '/finish')
                  // The button goes away with the last missing score, and this dialog with it.
                  await p.reload()
                  p.notify('Kalenderen er avsluttet.')
                  // The button sat below the list; the winner stands at the top.
                  document.getElementById('finale-title')?.focus({ preventScroll: true })
                  window.scrollTo(0, 0)
                })
              }
            >
              Avslutt kalenderen
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              Avbryt
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
