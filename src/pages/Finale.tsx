import type { TasteTest } from '../../shared/types'
import { count } from '../format'
import { links } from '../model'
import type { Standing } from '../model'
import { Bottle, RankMedal, ScoreBadge, SodaTitle, cls } from '../ui'

// The cast's curtain call once the last door is behind us: the top three on a podium, the year in numbers.
export function Finale({
  test,
  standings,
  results = true,
}: {
  test: TasteTest
  standings: Standing[]
  // Link on to the full results; left out on the results page itself.
  results?: boolean
}) {
  const top = standings.slice(0, 3)
  const ratings = test.scores.filter((s) => standings.some((r) => r.entryId === s.entryId)).length
  return (
    <section className="card finale" aria-labelledby="finale-title">
      <h2 id="finale-title">Vinneren er kåret</h2>
      <ol className="podium">
        {top.map((row, place) => {
          const entry = test.entries.find((e) => e.id === row.entryId)!
          return (
            <li key={row.entryId} className={'podium-' + (place + 1)}>
              <span
                className={cls('cell podium-cell', place === 0 && 'settle')}
                // The medal's colour: a shared place shares its cell.
                data-pastel={(['butter', 'silver', 'bronze'] as const)[Math.min(row.rank, 3) - 1]}
              >
                <Bottle entry={entry} testId={test.id} size={place ? 'm' : 'l'} zoom />
              </span>
              <RankMedal rank={row.rank} />
              <a href={links.day(test.id, entry.date)}>
                <SodaTitle soda={entry} stack />
              </a>
              <ScoreBadge value={row.average} color={entry.color} small={place > 0} />
            </li>
          )
        })}
      </ol>
      <p className="finale-tally">
        {count(standings.length, 'brus', 'bruser')} smakt ·{' '}
        {count(ratings, 'vurdering', 'vurderinger')} ·{' '}
        {count(test.participants.length, 'deltaker', 'deltakere')}
      </p>
      {results && (
        <a className="button secondary" href={links.results(test.id)}>
          Se alle resultatene
        </a>
      )}
    </section>
  )
}
