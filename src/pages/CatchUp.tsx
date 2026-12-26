import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import type { Entry } from '../../shared/types'
import { doorNumber, links } from '../model'
import { Bottle, DoorTab, SodaTitle, cls } from '../ui'
import { firstRows, sheetLink, whoIsMissing } from './left'
import type { Left, Viewer } from './left'
import './catch-up.css'

// The sodas left to score and who is missing on them. Each row leads to its door.
export function LeftList({ v, rows }: { v: Viewer; rows: Left[] }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const { test, today } = v
  const shown = all ? rows : firstRows(rows, today)
  return (
    <div className="left">
      <ul aria-label="Bruser som mangler poeng">
        {shown.map((row) => {
          const { entry } = row
          return (
            <li key={entry.id}>
              <a href={links.day(test.id, entry.date)}>
                <DoorTab n={doorNumber(test, entry.date)} />
                <Bottle entry={entry} testId={test.id} size="s" />
                <span className="left-text">
                  <b>
                    <SodaTitle soda={entry} />
                  </b>
                  <small>
                    {entry.bonus && 'Bonusbrus · '}
                    {entry.date === today ? 'I dag' : whoIsMissing(test, row)}
                  </small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </a>
            </li>
          )
        })}
      </ul>
      {shown.length < rows.length && (
        <button type="button" className="button quiet" onClick={() => setAll(true)}>
          Vis alle {rows.length}
        </button>
      )}
    </div>
  )
}

// On to the next soda's score sheet. `from` is the soda the viewer comes from.
export function NextButton({
  v,
  entry,
  from,
  quiet,
}: {
  v: Viewer
  entry: Entry
  from?: Entry
  quiet?: boolean
}) {
  return (
    <a className={cls('button next-soda', quiet && 'secondary')} href={sheetLink(v, entry)}>
      <span>
        Neste: {from?.date === entry.date && entry.bonus ? 'bonusbrus' : doorNumber(v.test, entry.date)}{' '}
        {entry.name}
      </span>
    </a>
  )
}
