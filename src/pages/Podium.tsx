import type { Entry } from '../../shared/types'
import { links } from '../model'
import { Bottle, RankMedal, ScoreBadge, SodaTitle, cls } from '../ui'

export interface Placed {
  entry: Entry
  testId: string
  rank: number
  average: number
  ahead?: string
}

// The top three as figures, second and third either side of the first. A shared place shares its step.
export function Podium({ rows, rises }: { rows: Placed[]; rises?: boolean }) {
  return (
    <ol className={cls('podium', rises && 'rises')}>
      {rows.slice(0, 3).map(({ entry, testId, rank, average, ahead }, place) => (
        <li key={testId + entry.id} className={'podium-' + (place + 1)}>
          <span
            className="cell podium-cell"
            // The medal's colour.
            data-pastel={(['butter', 'silver', 'bronze'] as const)[rank - 1]}
          >
            <Bottle entry={entry} testId={testId} size={rank > 1 ? 'm' : 'l'} zoom />
          </span>
          <RankMedal rank={rank} />
          <a href={links.day(testId, entry.date)}>
            <SodaTitle soda={entry} stack />
          </a>
          <ScoreBadge value={average} color={entry.color} small={rank > 1} />
          {ahead && <small className="ahead">{ahead}</small>}
        </li>
      ))}
    </ol>
  )
}
