import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Droplets,
  Eye,
  Flower2,
  Lollipop,
  Minus,
  Pencil,
  Plus,
  TreePine,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { criteriaOf, samePoints, tenHolders } from '../../shared/ranking'
import type { Entry, Lowered, Participant, Score } from '../../shared/types'
import { ApiError, post } from '../api'
import { count, longDate, points } from '../format'
import type { Criterion } from '../format'
import {
  aheadText,
  days,
  isVisible,
  links,
  missing,
  pastel,
  ranking,
  roundTable,
  satOut,
  scoreAverage,
  shows,
  testStatus,
  unscored,
} from '../model'
import type { Day as Door, Standing, TestPageProps } from '../model'
import {
  Avatar,
  Bottle,
  Button,
  Dialog,
  DoorTab,
  ErrorNote,
  Field,
  ScoreBadge,
  Sealed,
  SodaMeta,
  cls,
  useRequest,
  SodaTitle,
} from '../ui'
import { NextButton } from './CatchUp'
import { dropDraft, keepDraft, loadDrafts } from './drafts'
import type { Draft } from './drafts'
import { firstMissing, listed, names, nextFor, through } from './left'
import { EditSoda, FactChoice } from './product-form'
import type { Fact } from './product-form'
import { confirmDiscard, useUnsaved } from '../unsaved'
import './day.css'

const sameScore = (a?: Score | null, b?: Score | null) =>
  samePoints(a, b) && a?.positive === b?.positive && a?.negative === b?.negative

const fromScore = (score?: Score): Draft => ({
  values: {
    smell: score?.smell ?? null,
    taste: score?.taste ?? null,
    texture: score?.texture ?? null,
    christmas: score?.christmas ?? null,
  },
  positive: score?.positive ?? '',
  negative: score?.negative ?? '',
  previous: score ?? null,
  lower: [],
})

const criterionIcons: Record<Criterion, LucideIcon> = {
  smell: Flower2,
  taste: Lollipop,
  texture: Droplets,
  christmas: TreePine,
}

// What to judge, for someone who has not given points in the calendar before.
const criterionHint = (key: Criterion, who: string) =>
  ({
    smell: 'Hvor godt den lukter',
    taste: 'Hvor godt den smaker',
    texture: 'Hvordan den føles i munnen',
    christmas: `Hvor julete ${who} synes den er`,
  })[key]

const decimal = (n: number) => n.toLocaleString('nb-NO', { maximumFractionDigits: 2 })
// Everyone at the table, including those sitting the soda out.
const mineFirst = (test: TestPageProps['test'], entryId: string, meId?: string) =>
  roundTable(test, entryId, true).sort(
    (a, b) => Number(b.participant.id === meId) - Number(a.participant.id === meId),
  )

// What a person liked and what pulled the soda down, as two short tags; nothing when both are empty.
function Notes({ positive, negative }: { positive?: string; negative?: string }) {
  if (!positive && !negative) return null
  return (
    <ul className="notes">
      {positive && (
        <li className="note plus">
          <Plus size={14} strokeWidth={3} aria-hidden="true" />
          <span>
            <span className="sr-only">Likte: </span>
            {positive}
          </span>
        </li>
      )}
      {negative && (
        <li className="note minus">
          <Minus size={14} strokeWidth={3} aria-hidden="true" />
          <span>
            <span className="sr-only">Trakk ned: </span>
            {negative}
          </span>
        </li>
      )}
    </ul>
  )
}

function NoteFields({
  draft,
  onChange,
}: {
  draft: Draft
  onChange: (patch: Partial<Draft>) => void
}) {
  return (
    <>
      <Field label="Hva likte du?">
        <textarea
          rows={3}
          maxLength={1500}
          data-autofocus
          value={draft.positive}
          onChange={(event) => onChange({ positive: event.currentTarget.value })}
        />
      </Field>
      <Field label="Hva trakk ned?">
        <textarea
          rows={3}
          maxLength={1500}
          value={draft.negative}
          onChange={(event) => onChange({ negative: event.currentTarget.value })}
        />
      </Field>
    </>
  )
}

// The person has given their one ten for the criterion to another soda: move it here, with a new number there,
// or keep it. More than one soda only when the tens are older than the rule.
function MoveTen({
  p,
  person,
  label,
  held,
  saves,
  onMove,
  onClose,
}: {
  p: TestPageProps
  person: Participant
  label: string
  held: { other: Entry; saved: Score; to?: number }[]
  // Moving the ten also saves the sheet.
  saves: boolean
  onMove: (to: number[]) => void
  onClose: () => void
}) {
  const [to, setTo] = useState(() => held.map((row) => row.to ?? 9.5))
  // The dialog opens under the finger that just tapped: a slow double tap must neither close it nor answer it.
  // A click from the keyboard has no detail and always counts.
  useEffect(() => {
    const opened = performance.now()
    const stop = (event: MouseEvent) => {
      if (!event.detail || event.timeStamp - opened > 500) return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('click', stop, true)
    return () => window.removeEventListener('click', stop, true)
  }, [])
  const done = held.filter(({ other }) => !missing(p.test, other.id).length).map(({ other }) => other.name)
  const criterion = label.toLowerCase()
  const mine = person.id === p.me?.id
  const ten =
    held.length > 1 ? 'en tier fra ' + (mine ? 'deg' : person.name) : 'tieren ' + (mine ? 'din' : 'til ' + person.name)
  return (
    <Dialog title="Flytte tieren?" onClose={onClose}>
      <div className="stack">
        <p>
          {listed.format(held.map(({ other }) => other.name))} har alt {ten} for {criterion}.{' '}
          {mine ? 'Du' : person.name} kan bare gi én.
        </p>
        {held.map(({ other }, i) => (
          <Field key={other.id} label={other.name + ' får i stedet'}>
            <select
              value={to[i]}
              onChange={(event) => setTo(to.with(i, Number(event.currentTarget.value)))}
            >
              {Array.from({ length: 20 }, (_, n) => 9.5 - n / 2).map((n) => (
                <option key={n} value={n}>
                  {decimal(n)}
                </option>
              ))}
            </select>
          </Field>
        ))}
        {done.length > 0 && (
          <p className="muted small">
            Alle er ferdige med {listed.format(done)}, så stillingen kan endre seg.
            {!p.canManage && ' Du kan ikke sette poengene opp igjen selv.'}
          </p>
        )}
        <Button data-autofocus onClick={() => onMove(to)}>
          {saves ? 'Flytt tieren og lagre' : 'Flytt tieren hit'}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Velg et annet tall
        </Button>
      </div>
    </Dialog>
  )
}

function Sheet({
  p,
  entry,
  person,
  existing,
  locked,
  done,
  last,
  final,
  draft,
  restored,
  onDraft,
  onClose,
  onSave,
  onSkip,
}: {
  p: TestPageProps
  entry: Entry
  person: Participant
  existing?: Score
  // The whole table is done, so a participant may only change the notes.
  locked: boolean
  // Nobody is missing on the soda.
  done: boolean
  // Everyone else is done: saving locks the points.
  last: boolean
  // Saving or sitting out finishes the soda, and its points are shown to everyone.
  final: boolean
  draft?: Draft
  // The draft was left here earlier, before the page was closed or reloaded.
  restored: boolean
  // Called with every change, and with null when the changes are dropped.
  onDraft: (draft: Draft | null) => void
  onClose: () => void
  onSave: (
    score: Omit<Score, 'entryId' | 'participantId'> & { previous: Score | null; lower?: Lowered[] },
  ) => Promise<void>
  // Present while the person's points can change: they may sit the soda out, which clears saved points.
  onSkip?: (previous: Score | null) => Promise<void>
}) {
  const criteria = criteriaOf(p.test)
  // Settled when the sheet opens, so the lines do not vanish under the finger that saves.
  const [explain] = useState(() => !p.test.scores.some((s) => s.participantId === person.id))
  // Until something is changed the sheet follows what is saved, also when that comes from another phone.
  const [edited, setEdited] = useState(draft)
  const state = edited ?? fromScore(existing)
  const [broughtBack, setBroughtBack] = useState(restored)
  const [noting, setNoting] = useState(false)
  // Asking before sitting out throws away points or cannot be undone.
  const [leaving, setLeaving] = useState(false)
  // Sitting out as the last one, which the viewer could not undo themselves.
  const stuck = final && !p.canManage
  // The leader is asked before the last points: they often type for others, and cannot hide the result again.
  // Holds the saved score to write on top of, once asked.
  const [closing, setClosing] = useState<{ previous: Score | null } | null>(null)
  const asksLast = final && p.canManage
  if (closing && !asksLast) setClosing(null)
  // What the server said when a score had been saved in the meantime: this one, or else the one giving up a ten.
  const [refused, setRefused] = useState({ text: '', here: true })
  const conflict = refused.here ? refused.text : ''
  const latest = useRef(existing)
  latest.current = existing
  const { busy, error, run } = useRequest()
  const id = useId()
  const mine = person.id === p.me?.id
  // Not for points saved elsewhere after this draft was begun: those are the conflict's to explain.
  const changing = !!existing && !!state.previous && !locked && !conflict

  function change(patch: Partial<Draft>) {
    const draft = { ...state, ...patch }
    setEdited(draft)
    onDraft(draft)
  }
  // Any other number than ten lets go of the ten this sheet was about to take over.
  const set = (key: Criterion, value: number, lower?: Draft['lower']) =>
    change({
      values: { ...state.values, [key]: value },
      lower:
        value === 10 && !lower
          ? state.lower
          : [...state.lower.filter((item) => item.key !== key), ...(lower ?? [])],
    })

  // The other sodas that must give up their ten for this one, each with what it gets, once that is chosen and
  // its points are still the ones it was chosen for. Read from what is saved now, so another phone's changes count.
  const held = (key: Criterion, lower = state.lower) =>
    existing?.[key] === 10
      ? []
      : tenHolders(p.test, person.id, entry.id, key, p.canManage, p.today).map((other) => {
          const saved = p.test.scores.find(
            (s) => s.entryId === other.id && s.participantId === person.id,
          )!
          const chosen = lower.find((item) => item.key === key && item.entryId === other.id)
          return { other, saved, to: chosen && samePoints(chosen.previous, saved) ? chosen.to : undefined }
        })
  const taking = locked ? [] : criteria.filter(([key]) => state.values[key] === 10)
  const unsettled = (lower?: Draft['lower']) =>
    taking.flatMap(([key]) => (held(key, lower).some((row) => row.to === undefined) ? [key] : []))
  // `saving` when asked on the way to saving, which then goes on by itself.
  const [moving, setMoving] = useState<{
    key: Criterion
    advance?: boolean
    saving?: { previous: Score | null }
  } | null>(null)
  // With no ten left to move the question is gone, also if one turns up again.
  if (moving && !held(moving.key).length) setMoving(null)
  // Back on the number that counts: the dialog returns the focus to the 10 that was tried.
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!moving) form.current?.querySelector<HTMLElement>('.pad-numbers:focus-within :checked')?.focus()
  }, [moving])
  // True when ten first needs an answer, so the number must stay as it is.
  function asks(key: Criterion, n: number, advance: boolean) {
    if (n !== 10 || !held(key).some((row) => row.to === undefined)) return false
    // A tap arrives both as a click and as a change; the click comes first and decides.
    setMoving((now) => (now?.key === key ? now : { key, advance }))
    return true
  }
  // One pad open at a time: the first criterion still without a number, or none when all have one.
  const firstMissing = (values: Draft['values'], after = -1) =>
    criteria.find(([key], i) => i > after && values[key] == null)?.[0] ??
    criteria.find(([key]) => values[key] == null)?.[0] ??
    null
  const [open, setOpen] = useState<Criterion | null>(() => firstMissing(state.values))
  // A tapped number moves on to the next criterion still missing one; arrow keys stay put.
  const picked = useRef(-Infinity)
  function pick(key: Criterion, n: number, lower?: Draft['lower']) {
    const values = { ...state.values, [key]: n }
    set(key, n, lower)
    setOpen(firstMissing(values, criteria.findIndex(([k]) => k === key)))
  }
  // Saving waits for a number on every criterion.
  const left = criteria.filter(([key]) => state.values[key] == null).length

  const request = (previous: Score | null, work: () => Promise<void>) =>
    void run(async () => {
      setRefused({ text: '', here: true })
      try {
        await work()
      } catch (cause) {
        if (!(cause instanceof ApiError) || cause.status !== 409) throw cause
        // Fresh data shows what is saved, beside what was entered here.
        await p.reload()
        setRefused({ text: cause.message, here: !sameScore(latest.current, previous) })
      }
    })

  function save(previous = state.previous, chosen = state.lower, sure = false) {
    const { smell, taste, texture, christmas } = state.values
    // The table may have finished while the sheet was open: then only the notes are still ours to change.
    const values =
      locked && existing
        ? {
            smell: existing.smell,
            taste: existing.taste,
            texture: existing.texture,
            christmas: existing.christmas,
          }
        : left > 0 || smell == null || taste == null || texture == null
          ? null
          : // The server refuses a julescore where the calendar has none, also from a draft begun before that.
            { smell, taste, texture, ...(p.test.christmasScore !== false && { christmas: christmas! }) }
    if (!values) return
    const [ask] = unsettled(chosen)
    if (ask) return setMoving({ key: ask, saving: { previous } })
    if (asksLast && !sure) return setClosing({ previous })
    const lower = new Map<string, Lowered>()
    for (const [key] of taking)
      for (const { other, saved, to } of held(key, chosen)) {
        const item = lower.get(other.id) ?? { entryId: other.id, values: {}, previous: saved }
        lower.set(other.id, { ...item, values: { ...item.values, [key]: to } })
      }
    request(previous, () =>
      onSave({
        ...values,
        positive: state.positive.trim(),
        negative: state.negative.trim(),
        previous,
        ...(lower.size > 0 && { lower: [...lower.values()] }),
      }),
    )
  }

  function useSaved() {
    setRefused({ text: '', here: true })
    setEdited(undefined)
    setBroughtBack(false)
    onDraft(null)
    setOpen(firstMissing(fromScore(existing).values))
  }

  const their = mine ? 'dine' : 'til ' + person.name
  const leader = p.state.users.find((user) => user.id === p.test.ownerId)?.firstName
  return (
    <form
      ref={form}
      className="card sheet"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!conflict) save()
      }}
    >
      <div className="sheet-head">
        <h2
          className="sheet-title"
          tabIndex={-1}
          aria-describedby={changing || broughtBack ? id + 'about' : undefined}
        >
          <Avatar name={person.name} userId={person.userId} />
          {locked ? 'Notatet ditt' : mine ? 'Dine poeng' : `Poengene til ${person.name}`}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Lukk uten å lagre"
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {(changing || broughtBack) && (
        <p className="banner" id={id + 'about'}>
          <Pencil size={18} aria-hidden="true" />
          <span>
            {broughtBack && 'Det du ikke rakk å lagre, er hentet fram igjen. '}
            {changing && (
              <>
                Du endrer poeng som er lagret{!mine && ' for ' + person.name}.
                {done && ' Snittet og stillingen kan endre seg.'}
              </>
            )}
          </span>
        </p>
      )}
      {locked ? (
        <div className="stack">
          <p className="muted small">
            Alle er ferdige, så poengene er låst. Feil poeng? Be testlederen {leader && leader + ' '}rette dem.
          </p>
          <NoteFields draft={state} onChange={change} />
        </div>
      ) : (
        <>
          {criteria.map(([key, label]) => {
            const value = state.values[key]
            const whole = value == null ? null : Math.floor(value)
            const half = value != null && value !== whole
            const expanded = open === key
            const Icon = criterionIcons[key]
            return (
              <div className={cls('criterion', expanded && 'open')} key={key}>
                <div className="criterion-row">
                  <button
                    type="button"
                    className="criterion-toggle"
                    aria-expanded={expanded}
                    aria-controls={id + key + 'pad'}
                    aria-describedby={explain ? id + key + 'hint' : undefined}
                    onClick={() => setOpen(expanded ? null : key)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span id={id + key}>{label}</span>
                    <b className="criterion-value">{value == null ? '–' : decimal(value)}</b>
                    <ChevronDown size={18} aria-hidden="true" />
                  </button>
                  {whole != null && whole < 10 && (
                    <button
                      type="button"
                      className="criterion-half"
                      aria-pressed={half}
                      aria-label={'Et halvt poeng til, ' + label}
                      onClick={() => set(key, half ? whole : whole + 0.5)}
                    >
                      +½
                    </button>
                  )}
                </div>
                {/* Shown for the open one only, to keep the sheet short, but read out for them all. */}
                {explain && (
                  <p className="criterion-hint" id={id + key + 'hint'} hidden={!expanded}>
                    {criterionHint(key, mine ? 'du' : person.name)}
                  </p>
                )}
                {expanded && (
                  <div
                    className="pad-numbers"
                    id={id + key + 'pad'}
                    role="radiogroup"
                    aria-labelledby={id + key}
                    aria-describedby={explain ? id + key + 'hint' : undefined}
                    // The pad opens under the finger that just tapped: a double tap must not score this one too.
                    onClickCapture={(event) => {
                      if (event.timeStamp - picked.current > 250) return
                      event.preventDefault()
                      event.stopPropagation()
                    }}
                  >
                    {Array.from({ length: 11 }, (_, n) => (
                      <label key={n}>
                        {/* Arrow keys arrive as change, and as clicks with no count (detail 0); only a tap moves on. */}
                        <input
                          type="radio"
                          name={id + key}
                          checked={whole === n}
                          onChange={() => asks(key, n, false) || set(key, n)}
                          onClick={(event) => {
                            if (!event.detail) return
                            picked.current = event.timeStamp
                            if (!asks(key, n, true)) pick(key, n)
                          }}
                        />
                        {n}
                      </label>
                    ))}
                  </div>
                )}
                {value === 10 &&
                  held(key).map(({ other, to }) => (
                    <div className="criterion-moved" key={other.id}>
                      <p>
                        {to === undefined
                          ? `${other.name} har alt tieren. Når du lagrer, velger du hva den får i stedet.`
                          : `${other.name} får ${decimal(to)} for ${label.toLowerCase()} når du lagrer.`}
                      </p>
                      {to !== undefined && (
                        <button type="button" className="link" onClick={() => setMoving({ key })}>
                          Endre
                          <span className="sr-only">
                            {' '}
                            hva {other.name} får for {label.toLowerCase()}
                          </span>
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )
          })}
          {moving && held(moving.key).length > 0 && (
            <MoveTen
              // Asked again from the start when the other sodas change meanwhile.
              key={moving.key + JSON.stringify(held(moving.key).map((row) => row.saved))}
              p={p}
              person={person}
              label={criteria.find(([key]) => key === moving.key)![1]}
              held={held(moving.key)}
              saves={!asksLast && !!moving.saving && unsettled().every((key) => key === moving.key)}
              onMove={(to) => {
                const { key, advance, saving } = moving
                const lower = held(key).map(({ other, saved }, i) => ({
                  entryId: other.id,
                  key,
                  to: to[i],
                  previous: saved,
                }))
                setMoving(null)
                if (advance) pick(key, 10, lower)
                else set(key, 10, lower)
                if (saving) save(saving.previous, [...state.lower.filter((item) => item.key !== key), ...lower])
              }}
              onClose={() => {
                // Asked on the way to saving: the number to change is ten itself.
                if (state.values[moving.key] === 10) setOpen(moving.key)
                setMoving(null)
              }}
            />
          )}
          <div className="sheet-notes">
            <Notes positive={state.positive.trim()} negative={state.negative.trim()} />
            <button type="button" className="sheet-note-button" onClick={() => setNoting(true)}>
              {state.positive.trim() || state.negative.trim() ? (
                <>
                  <Pencil size={16} aria-hidden="true" />
                  Endre notat
                </>
              ) : (
                <>
                  <Plus size={18} aria-hidden="true" />
                  Legg til notat
                </>
              )}
            </button>
          </div>
          {/* Typing goes straight into the draft, so closing the dialog in any way keeps the text. */}
          {noting && (
            <Dialog title="Notat" onClose={() => setNoting(false)}>
              <div className="stack">
                <NoteFields draft={state} onChange={change} />
                <Button type="button" onClick={() => setNoting(false)}>
                  Ferdig
                </Button>
              </div>
            </Dialog>
          )}
        </>
      )}
      <div className="sheet-actions">
        {/* Keyed: a button reused as the submit button in the middle of its own click would send the form. */}
        {conflict ? (
          <Fragment key="conflict">
            <ErrorNote>{conflict}</ErrorNote>
            {existing && (
              <p className="small">
                Lagret: {criteria.map(([key, label]) => `${label} ${existing[key] == null ? '–' : decimal(existing[key])}`).join(', ')}
              </p>
            )}
            <Button onClick={useSaved}>{existing ? 'Behold de lagrede' : 'Begynn på nytt'}</Button>
            {!locked && left === 0 && (
              <Button variant="secondary" onClick={() => save(existing ?? null)}>
                Lagre det jeg har ført
              </Button>
            )}
          </Fragment>
        ) : (
          <Fragment key="save">
            <ErrorNote>{(refused.text || error) && (refused.text || error) + ' Det du har ført, står her fortsatt.'}</ErrorNote>
            {!locked && (left > 0 || (!p.canManage && !done)) && (
              <p className="muted small" id={id + 'left'}>
                {left === criteria.length
                  ? 'Gi poeng på alle for å lagre.'
                  : left > 0
                    ? `Gi poeng på ${left === 1 ? 'én' : left} til for å lagre.`
                    : last
                      ? 'Du er sist, så poengene låses når du lagrer.'
                      : 'Du kan endre poengene til alle er ferdige.'}
              </p>
            )}
            <Button
              type="submit"
              busy={busy && 'Lagrer …'}
              disabled={!locked && left > 0}
              aria-describedby={locked ? undefined : id + 'left'}
            >
              Lagre
            </Button>
          </Fragment>
        )}
      </div>
      {onSkip && !conflict && (
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() => {
            if (existing || edited || stuck) setLeaving(true)
            else request(state.previous, () => onSkip(state.previous))
          }}
        >
          {mine ? 'Jeg smaker ikke denne' : `${person.name} står over denne brusen`}
        </Button>
      )}
      {closing && (
        <Dialog title="Lagre de siste poengene?" onClose={() => setClosing(null)}>
          <p>Alle er ferdige etterpå. Da vises poengene for alle, og bare testlederen kan endre dem.</p>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => setClosing(null)}>
              Avbryt
            </Button>
            <Button
              onClick={() => {
                setClosing(null)
                save(closing.previous, state.lower, true)
              }}
            >
              Lagre
            </Button>
          </div>
        </Dialog>
      )}
      {onSkip && leaving && (
        <Dialog
          title={
            existing
              ? `Slette poengene ${their}?`
              : stuck
                ? 'Stå over denne brusen?'
                : 'Forkaste det du har ført?'
          }
          onClose={() => setLeaving(false)}
        >
          <p>
            {stuck
              ? `Alle er ferdige etterpå, så du kan ikke angre selv. Bare testlederen ${leader ? leader + ' ' : ''}kan ta deg med igjen.${edited ? ' Det du har ført, blir forkastet.' : ''}`
              : `${mine ? 'Du' : person.name} står da over denne brusen.`}
          </p>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => setLeaving(false)}>
              Avbryt
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setLeaving(false)
                request(state.previous, () => onSkip(state.previous))
              }}
            >
              {existing ? 'Slett poengene' : stuck ? 'Stå over' : 'Forkast'}
            </Button>
          </div>
        </Dialog>
      )}
    </form>
  )
}

// Facts the soda is missing, such as a can's colour that shows only once it is open. Admins fill them in
// here before the table scores, and save them together. A soda with a product saves on the product, like
// its edit dialog: relinking the soda instead would leave an empty product behind that a later edit could
// merge into.
const factNames: Record<Fact, string> = { color: 'farge', sugar: 'sukker', container: 'emballasje' }

function QuickFacts({ p, entry }: { p: TestPageProps; entry: Entry }) {
  const { busy, error, run } = useRequest()
  const [picked, setPicked] = useState<Partial<Record<Fact, string>>>({})
  const missing = (Object.keys(factNames) as Fact[]).filter((fact) => !entry[fact])
  if (p.state.user?.role !== 'admin' || !missing.length) return null
  const chosen = missing.filter((fact) => picked[fact])
  const { id, date, bonus, color, sugar, container, brand, productName, name } = entry
  const product = p.state.products.find((x) => x.id === entry.productId)
  const save = () =>
    void run(async () => {
      let merged = ''
      if (product) {
        const { id: productId, ...values } = product
        const result: { merged: boolean; label: string } = await post(
          'admin/products/' + encodeURIComponent(productId),
          { ...values, ...picked },
        )
        if (result.merged) merged = result.label
      } else
        await post('tests/' + encodeURIComponent(p.test.id) + '/entries', {
          id,
          date,
          bonus,
          color,
          sugar,
          container,
          ...picked,
          ...(brand ? { brand, productName } : { name }),
        })
      await p.reload()
      setPicked({})
      const saved = listed.format(chosen.map((fact) => factNames[fact]))
      p.notify(
        saved[0].toUpperCase() +
          saved.slice(1) +
          (merged ? ` er lagret. Brusen er slått sammen med ${merged}, som fantes fra før.` : ' er lagret.'),
      )
    })
  return (
    <div className="quick-color">
      <p className="quick-color-title">
        Brusen mangler {listed.format(missing.map((fact) => factNames[fact]))}.
      </p>
      {missing.map((fact) => (
        <FactChoice
          key={fact}
          fact={fact}
          options={p.state.options}
          value={picked[fact] ?? ''}
          onChange={(value) => setPicked({ ...picked, [fact]: value })}
        />
      ))}
      <ErrorNote>{error}</ErrorNote>
      <div className="row">
        <Button compact disabled={!chosen.length} busy={busy && 'Lagrer …'} onClick={save}>
          Lagre
        </Button>
      </div>
    </div>
  )
}

// The page while a score sheet is open: the soda, the sheet, and for the leader everyone else's.
function Scoring({
  p,
  door,
  entry,
  person,
  draftOf,
  restored,
  onDraft,
  onShow,
  onClose,
  onDone,
}: {
  p: TestPageProps
  door: Door
  entry: Entry
  person: Participant
  draftOf: (personId: string) => Draft | undefined
  restored: boolean
  onDraft: (personId: string, draft: Draft | null) => void
  onShow: (person: Participant) => void
  onClose: () => void
  // Saved, or sitting out: back to the door. `changed` when it replaced something saved, which the row there
  // may not show.
  onDone: (message: string, changed: boolean) => void
}) {
  const { test, me } = p
  const criteria = criteriaOf(test)
  const table = mineFirst(test, entry.id, me?.id)
  const at = table.findIndex((row) => row.participant.id === person.id)
  const existing = table[at]?.score
  const mine = person.id === me?.id
  const waiting = missing(test, entry.id)
  const locked = !!existing && !p.canManage && !waiting.length
  const last = waiting.every((other) => other.id === person.id)
  // Others' points stay hidden until the whole table has scored.
  const value = (score?: Score) =>
    score && (shows(test, score, me?.id) ? points(scoreAverage(score)) : <Sealed />)
  // Someone else's sheet that was started and left unsaved.
  const drafted = (id: string) => id !== person.id && !!draftOf(id)
  return (
    <div className="scoring">
      <div className="scoring-top">
        <div className="scoring-head">
          <div className="photo-facts">
            <Bottle entry={entry} testId={test.id} zoom />
            <SodaMeta entry={entry} />
          </div>
          <div className="scoring-title">
            {p.canManage && <EditSoda p={p} entry={entry} testId={test.id} />}
            <h1>
              <SodaTitle soda={entry} stack />
            </h1>
            <p className="scoring-facts">
              <span>Luke {door.door}</span>
              {entry.date === p.today && <span>I dag</span>}
              {entry.bonus && <span>Bonusbrus</span>}
            </p>
          </div>
          <QuickFacts p={p} entry={entry} />
        </div>
        <Sheet
          key={person.id}
          p={p}
          entry={entry}
          person={person}
          existing={existing}
          locked={locked}
          done={!waiting.length}
          last={last}
          // Without points from someone else the soda stays open, so sitting out can be undone.
          final={
            waiting.length > 0 &&
            last &&
            test.scores.some((s) => s.entryId === entry.id && s.participantId !== person.id)
          }
          draft={draftOf(person.id)}
          restored={restored}
          onDraft={(draft) => onDraft(person.id, draft)}
          onClose={onClose}
          onSave={async (score) => {
            await p.saveScore({ ...score, entryId: entry.id, participantId: person.id })
            onDraft(person.id, null)
            // New points of the viewer's own show at the top of the door.
            const what = locked ? 'Notatet ditt' : `Poengene ${mine ? 'dine' : 'til ' + person.name}`
            // A number changed on another soda is not on this door, so it is always said.
            const moved = (score.lower ?? []).map(({ entryId, values }) => {
              const now = criteria.flatMap(([key, label]) =>
                values[key] === undefined ? [] : `${decimal(values[key])} for ${label.toLowerCase()}`,
              )
              return `${test.entries.find((e) => e.id === entryId)?.name} har nå ${listed.format(now)}.`
            })
            onDone(
              mine && !existing && !moved.length ? '' : [what + ' er lagret.', ...moved].join(' '),
              !!existing || moved.length > 0,
            )
          }}
          onSkip={
            table[at]?.skipped || locked
              ? undefined
              : async (previous) => {
                  await post('tests/' + encodeURIComponent(test.id) + '/scores', {
                    entryId: entry.id,
                    participantId: person.id,
                    skip: true,
                    previous,
                  })
                  await p.reload()
                  onDraft(person.id, null)
                  onDone(
                    mine && !existing ? '' : `${mine ? 'Du' : person.name} står over denne brusen.`,
                    !!existing,
                  )
                }
          }
        />
      </div>

      {p.canManage && table.length > 1 && (
      <section className="table-now" aria-labelledby="table-now">
        <h2 id="table-now">Rundt bordet</h2>
        <ul>
          {table.map(({ participant, score, skipped }) => {
            const line = (
              <>
                <Avatar name={participant.name} userId={participant.userId} />
                <span className="table-now-name">{participant.name}</span>
                <span className={score ? 'num' : 'muted'}>
                  {value(score) ??
                    (skipped ? 'står over' : drafted(participant.id) ? 'ikke lagret' : 'mangler')}
                </span>
              </>
            )
            const current = participant.id === person.id
            return (
              <li key={participant.id}>
                {!current ? (
                  <button type="button" onClick={() => onShow(participant)}>
                    {line}
                    <span className="sr-only">, gi poeng for {participant.name}</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <div aria-current="true">{line}</div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
      )}
    </div>
  )
}

function Soda({
  p,
  door,
  index,
  entry,
  first,
  standing,
  ranked,
  carrier,
  redNext,
  saved,
  unrevealed,
  opens,
  onShow,
}: {
  p: TestPageProps
  door: Door
  index: number
  entry: Entry
  // The first soda on the page carries the h1, the door and the date.
  first: boolean
  standing?: Standing & { shared: boolean; why?: string }
  // How many sodas have a place in the standings.
  ranked: number
  // The one soda on the page that shows the way on, and whether that button is the page's red one.
  carrier: boolean
  redNext: boolean
  // The viewer's own points were just saved from this page.
  saved: boolean
  // The sodas somebody was missing on when this page last showed them.
  unrevealed: Set<string>
  // The door was just opened by a peek.
  opens: boolean
  onShow: (person: Participant) => void
}) {
  const { test, me, today } = p
  const criteria = criteriaOf(test)
  const id = useId()
  const Name = first ? 'h1' : 'h2'
  const Sub = first ? 'h2' : 'h3'
  const future = entry.date > today
  const mayScore = !future || p.canManage
  const table = mineFirst(test, entry.id, me?.id)
  const waiting = missing(test, entry.id)
  const complete = table.length > 0 && !waiting.length
  // The last person at the table scored while this page was open: also when that was the viewer, on the sheet.
  const [startedComplete] = useState(complete && !unrevealed.has(entry.id))
  const turned = complete && !startedComplete
  useEffect(() => {
    if (complete) unrevealed.delete(entry.id)
  }, [complete, entry.id, unrevealed])
  const mineMissing = waiting.some((person) => person.id === me?.id)
  const left = unscored(test, today).length
  const next = carrier ? nextFor(p, entry) : undefined
  const allTasted =
    testStatus(test, today) === 'ended' ? 'Alle bruser er smakt' : 'Alle brusene så langt er smakt'
  const skipping = useRequest()
  // Sitting out is chosen on the score sheet; here it can be undone.
  const rejoin = (person: Participant) =>
    skipping.run(async () => {
      await post('tests/' + encodeURIComponent(test.id) + '/scores', {
        entryId: entry.id,
        participantId: person.id,
        skip: false,
      })
      await p.reload()
      p.notify(`${person.name} er tilbake ved bordet.`)
    })

  return (
    <section className={cls('soda', turned && 'reveal')} aria-labelledby={id}>
      <div className="soda-head">
        <span
          className={cls('cell soda-portrait', opens && 'opens')}
          data-door={door.door}
          data-pastel={pastel(index)}
        >
          <Bottle entry={entry} testId={test.id} size="l" zoom />
        </span>
        <div className="soda-title">
          <Name id={id}>
            <SodaTitle soda={entry} stack />
          </Name>
          {(first || entry.bonus) && (
            <p className="soda-when">
              {first && (
                <>
                  <DoorTab n={door.door} />
                  <span className="cap">{longDate(entry.date)}</span>
                  {entry.date === today && <span className="chip solid">I dag</span>}
                </>
              )}
              {entry.bonus && <span className="chip plain">Bonusbrus</span>}
            </p>
          )}
          <SodaMeta entry={entry} words />
          {p.canManage && <EditSoda p={p} entry={entry} testId={test.id} />}
        </div>
        {/* The way on: quiet while someone is missing, red on every phone once the table is done. */}
        {!mineMissing && (carrier || table.some((row) => row.score || row.skipped)) && (
          <div
            className={cls('soda-result', complete && 'complete', saved && !complete && 'settle')}
            id={'resultat-' + entry.id}
            tabIndex={-1}
          >
            <span className="sr-only">Snitt </span>
            <ScoreBadge value={standing?.average} color={entry.color} sealed={!complete} />
            <p>
              <b>
                {standing
                  ? `${standing.shared ? 'Delt ' : ''}${standing.rank}. plass av ${count(ranked, 'brus', 'bruser')}`
                  : complete
                    ? 'Alle står over'
                    : 'Venter på ' + names(waiting)}
              </b>
              <span className="soda-result-state">
                {!complete
                  ? carrier && me && !next
                    ? 'Du mangler ingen bruser'
                    : 'Poengene vises når alle er ferdige'
                  : // One line, so the button under it stays where it was when the points turn over.
                    [
                      standing?.why ?? (standing && (!carrier || left > 0) && 'Alle er ferdige'),
                      carrier && (!left ? allTasted : me && !next ? 'Du er ferdig' : left + ' igjen'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </span>
            </p>
            {next ? (
              <NextButton v={p} entry={next} from={entry} quiet={!complete} />
            ) : (
              carrier && (
                <a className={cls('button next-soda', left > 0 && 'secondary')} href={links.results(test.id)}>
                  Se stillingen
                </a>
              )
            )}
          </div>
        )}
        <p className="sr-only" role="status">
          {turned &&
            'Alle er ferdige.' + (standing ? ` Snittet er ${points(standing.average)}.` : '')}
        </p>
        <QuickFacts p={p} entry={entry} />
      </div>

      <div className="round">
        <Sub>Rundt bordet</Sub>
        {table.length ? (
          <div className="round-list" style={{ '--criteria': criteria.length } as CSSProperties}>
            <div className="round-cols" aria-hidden="true">
              <span>Deltaker</span>
              {criteria.map(([key, label]) => (
                <span key={key}>{label}</span>
              ))}
              <span>Poeng</span>
            </div>
            <ul>
              {table.map(({ participant, score, skipped }, i) => {
                const mine = participant.id === me?.id
                const may = mayScore && (p.canManage || mine)
                return (
                  <li
                    key={participant.id}
                    className={cls('who', !mine && 'turns')}
                    data-person={participant.id}
                    style={{ '--turn': i } as CSSProperties}
                  >
                    <div className="who-line">
                      <span className="who-id">
                        <Avatar name={participant.name} userId={participant.userId} />
                        <b>{participant.name}</b>
                        {mine && <span className="chip plain">deg</span>}
                      </span>
                      {score && !shows(test, score, me?.id) ? (
                        <span className="who-wait">
                          <Sealed />
                        </span>
                      ) : score ? (
                        <>
                          <span className="who-crits">
                            {criteria.map(([key, label]) => (
                              <span className="crit" key={key}>
                                <span className="crit-label">{label} </span>
                                <b>{score[key] == null ? '–' : decimal(score[key])}</b>
                              </span>
                            ))}
                          </span>
                          <span className="who-avg">
                            <span className="sr-only">Poeng </span>
                            <ScoreBadge value={scoreAverage(score)} color={entry.color} small />
                          </span>
                        </>
                      ) : skipped ? (
                        <span className="who-wait chip waiting">Står over</span>
                      ) : (
                        !may && <span className="who-wait">Mangler</span>
                      )}
                      {may && skipped && (p.canManage || !satOut(test, entry.id, participant.id)) && (
                        <Button
                          variant="secondary"
                          compact
                          className="who-act"
                          disabled={skipping.busy}
                          onClick={() => rejoin(participant)}
                        >
                          Angre
                          <span className="sr-only"> at {participant.name} står over</span>
                        </Button>
                      )}
                      {may && !skipped && (
                        <Button
                          variant={score || !mine || redNext ? 'secondary' : undefined}
                          compact
                          className="who-act"
                          onClick={() => onShow(participant)}
                        >
                          {!score ? 'Gi poeng' : p.canManage || !complete ? 'Endre poeng' : 'Endre notat'}
                          <span className="sr-only"> for {participant.name}</span>
                        </Button>
                      )}
                    </div>
                    {score && shows(test, score, me?.id) && (
                      <Notes positive={score.positive} negative={score.negative} />
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : (
          <p className="banner">
            <span>
              Ingen rundt bordet ennå.{' '}
              {p.canManage
                ? 'Legg til dem som skal smake, med konto eller bare navn, så kan dere gi poeng.'
                : 'Når testlederen har lagt til dem som skal smake, kan dere gi poeng her.'}
            </span>
            {p.canManage && (
              <a className="link" href={links.setup(test.id, 'deltakere')}>
                Legg til deltakere
              </a>
            )}
          </p>
        )}
        <ErrorNote>{skipping.error}</ErrorNote>
        {mayScore && !me && !p.canManage && table.length > 0 && (
          <p className="muted small">
            Du er ikke med i denne kalenderen. Be testlederen legge deg til.
          </p>
        )}
      </div>
    </section>
  )
}

export default function Day(p: TestPageProps) {
  const { test, today, me } = p
  const back = p.back ?? { href: links.test(test.id), label: 'Luker' }
  const date = p.route.date ?? ''
  const query = p.route.query
  const list = days(test)
  const index = list.findIndex((day) => day.date === date)
  const door = list[index] as Door | undefined
  const seen = (entry: Entry) => isVisible(test, entry, p.canManage, today)
  const visible = door ? door.entries.filter(seen) : []
  const closed = door ? door.entries.length - visible.length : 0
  const standings = ranking(test, p.canManage, today)
  // The sheet that was just saved, as "entry/participant": the page returns to the soda's result, not to the row.
  const [saved, setSaved] = useState<string | null>(null)
  // What was just done for someone, for screen readers only: their row shows it, and a toast would cover the next one.
  const [said, setSaid] = useState('')
  const page = useRef<HTMLDivElement>(null)
  const unrevealed = useRef(new Set<string>())
  useEffect(() => {
    for (const entry of visible) if (missing(test, entry.id).length) unrevealed.current.add(entry.id)
  })
  // What a peek just opened.
  const [opened, setOpened] = useState<Entry[]>([])
  function peek() {
    setOpened(door?.entries.filter((entry) => !seen(entry)) ?? [])
    door?.entries.forEach((entry) => p.peek(entry.id))
  }
  // Unsaved sheets, by "entry/participant". Kept per person while the page is open, so switching scorer and
  // coming back loses nothing.
  const drafts = useRef(new Map<string, Draft>())
  // Those left on this device earlier. They count as unsaved work here once their sheet is opened.
  const [kept] = useState(() => loadDrafts(p.state.user, p.tests, test.id))
  const stored = (key: string) => [p.state.user?.id, test.id, key].join('/')
  // Whose points would be lost, in words.
  const [unsaved, setUnsaved] = useState('')
  useUnsaved(unsaved, discard)
  function setDraft(key: string, draft: Draft | null) {
    if (draft) {
      drafts.current.set(key, draft)
      keepDraft(stored(key), draft)
    } else {
      drafts.current.delete(key)
      kept.delete(key)
      dropDraft(stored(key))
    }
    draftsChanged()
  }
  function discard() {
    for (const key of [...drafts.current.keys()]) setDraft(key, null)
  }
  function draftsChanged() {
    const people = new Set([...drafts.current.keys()].map((key) => key.split('/')[1]))
    const others = test.participants.filter((person) => people.has(person.id) && person.id !== me?.id)
    const whose = [me && people.has(me.id) && 'dine', others.length > 0 && 'til ' + names(others)]
    setUnsaved(people.size ? `Poengene ${whose.filter(Boolean).join(' og ')} er ikke lagret.` : '')
  }

  // The open score sheet lives in the query: ?poeng= is the viewer's own, ?poeng=<participant>&brus=<entry> a named one.
  let open: { entry: Entry; person: Participant } | undefined
  if ('poeng' in query) {
    const scorable = visible.filter((entry) => entry.date <= today || p.canManage)
    const who = (entry: Entry) =>
      query.poeng
        ? test.participants.find((person) => person.id === query.poeng)
        : (me ?? (p.canManage ? firstMissing(missing(test, entry.id)) : undefined))
    // A sheet that could not be saved stays closed, unless the table got done while it was being filled in.
    const barred = (entry: Entry, person: Participant) =>
      !p.canManage &&
      satOut(test, entry.id, person.id) &&
      !drafts.current.has(entry.id + '/' + person.id)
    const unscored = (entry: Entry) => {
      const person = who(entry)
      return (
        !!person &&
        !barred(entry, person) &&
        !test.scores.some((s) => s.entryId === entry.id && s.participantId === person.id)
      )
    }
    const entry =
      scorable.find((e) => e.id === query.brus) ?? scorable.find(unscored) ?? scorable[0]
    const person = entry && who(entry)
    if (entry && person && (p.canManage || person.id === me?.id) && !barred(entry, person))
      open = { entry, person }
  }
  const openKey = open ? open.entry.id + '/' + open.person.id : ''
  const lastKey = useRef('')
  useEffect(() => {
    const draft = kept.get(openKey)
    if (!draft || drafts.current.has(openKey)) return
    drafts.current.set(openKey, draft)
    draftsChanged()
  }, [openKey])

  useEffect(() => {
    const root = page.current
    if (openKey) {
      root?.querySelector<HTMLElement>('.sheet-title')?.focus({ preventScroll: true })
      const top = root?.querySelector('.scoring-top')
      top?.scrollIntoView({ block: 'nearest' })
      // No room for it all: the bar goes off screen whole, not cut in half.
      if (window.scrollY) top?.scrollIntoView({ block: 'start' })
    } else if (lastKey.current) {
      // The sheet closed: back to the row it was opened from.
      const [entryId, personId] = lastKey.current.split('/')
      const result = saved && document.getElementById('resultat-' + saved.split('/')[0])
      const row = root?.querySelector(`[data-entry="${entryId}"] [data-person="${personId}"]`)
      ;(result || row?.querySelector<HTMLElement>('.who-act'))?.focus({ preventScroll: true })
      ;(result || row)?.scrollIntoView({ block: 'center' })
    }
    lastKey.current = openKey
  }, [openKey, saved])

  function show(entry?: Entry, person?: Participant, savedKey: string | null = null, done = '') {
    setSaved(savedKey)
    setSaid(done)
    p.go(
      links.day(test.id, date, entry && person && { entryId: entry.id, participantId: person.id }),
      true,
    )
  }

  if (!door)
    return (
      <div className="day">
        <a className="back-link" href={back.href}>
          <ArrowLeft size={18} aria-hidden="true" />
          {back.label}
        </a>
        <div className="empty">
          <Bottle entry={{ color: '' }} size="l" />
          <h1>Fant ikke luken</h1>
          <p className="empty-text">
            Kalenderen har ingen luke på denne datoen.
          </p>
          <a className="button" href={links.test(test.id)}>
            Se lukene
          </a>
        </div>
      </div>
    )

  // First in both the sheet and the door page, so React keeps the element: a region that arrives with its text is
  // not read out.
  const status = (
    <p className="sr-only" role="status">
      {said}
    </p>
  )

  if (open) {
    const { entry, person } = open
    const prefix = entry.id + '/'
    return (
      <div ref={page}>
        {status}
        <Scoring
          p={p}
          door={door}
          entry={entry}
          person={person}
          draftOf={(personId) => drafts.current.get(prefix + personId) ?? kept.get(prefix + personId)}
          restored={kept.has(openKey)}
          onDraft={(personId, draft) => setDraft(prefix + personId, draft)}
          onShow={(to) => show(entry, to)}
          onClose={() =>
            confirmDiscard(unsaved, () => {
              discard()
              show()
            })
          }
          onDone={(message, changed) => {
            if (changed) p.notify(message)
            show(undefined, undefined, prefix + person.id, changed ? '' : message)
          }}
        />
      </div>
    )
  }

  const neighbour = (step: 1 | -1) => {
    for (let i = index + step; list[i]; i += step) if (list[i].entries.some(seen)) return list[i]
  }
  const previous = neighbour(-1)
  const following = neighbour(1)
  // One way on per page: at the last soda the viewer is through with. Red once that table is done.
  const carrier = visible.filter((entry) => through(p, entry)).at(-1)
  const redNext = !!carrier && !missing(test, carrier.id).length
  const peekable = test.reveal === 'peek' && door.entries.some((entry) => !entry.hidden && !seen(entry))

  return (
    <div className="day" ref={page}>
      {status}
      <a className="back-link" href={back.href}>
        <ArrowLeft size={18} aria-hidden="true" />
        {back.label}
      </a>

      {date > today && visible.length > 0 && (
        <p className="banner">
          <span>
            Luken åpner {longDate(date)}.{' '}
            {p.canManage && test.reveal === 'hidden'
              ? 'Deltakerne ser ikke hva som ligger bak den før da.'
              : 'Da kan dere gi poeng.'}
          </span>
        </p>
      )}

      {visible.map((entry, i) => {
        const row = standings.find((s) => s.entryId === entry.id)
        return (
          <div key={entry.id} data-entry={entry.id}>
            <Soda
              p={p}
              door={door}
              index={index}
              entry={entry}
              first={i === 0}
              standing={
                row && {
                  ...row,
                  shared: standings.filter((s) => s.rank === row.rank).length > 1,
                  why: aheadText(row, standings),
                }
              }
              ranked={standings.length}
              carrier={carrier === entry}
              redNext={redNext}
              saved={!!me && saved === entry.id + '/' + me.id}
              unrevealed={unrevealed.current}
              opens={opened.some((other) => other.id === entry.id)}
              onShow={(person) => show(entry, person)}
            />
          </div>
        )
      })}

      {!door.entries.length && (
        <div className="empty">
          <span className="closed-door blank">{door.door}</span>
          <h1>Ingen brus i luke {door.door}</h1>
          <p className="empty-text">
            <span className="cap">{longDate(date)}</span> står tom.{' '}
            {p.canManage
              ? 'Legg inn en brus, så dukker den opp her.'
              : 'Testlederen har ikke lagt inn noen brus denne dagen.'}
          </p>
          {p.canManage && (
            <a className="button" href={links.setup(test.id, 'bruser', date)}>
              <Plus size={18} aria-hidden="true" />
              Legg inn brus
            </a>
          )}
        </div>
      )}

      {closed > 0 &&
        (visible.length ? (
          <p className="banner">
            <span>
              {closed === 1 ? 'Én bonusbrus' : closed + ' bonusbruser'} i luken er fortsatt lukket.
            </span>
            {peekable && (
              <Button
                variant="secondary"
                compact
                onClick={peek}
              >
                Tjuvtitt
              </Button>
            )}
          </p>
        ) : (
          <div className="empty">
            <span className="closed-door">{door.door}</span>
            <h1>Luken åpner {longDate(date)}</h1>
            <p className="empty-text">
              {peekable
                ? 'Luken er lukket til dagen kommer, men du kan tjuvtitte hvis du ikke klarer å vente.'
                : 'Hva som ligger bak luke ' +
                  door.door +
                  ', er hemmelig til dagen kommer. Da kan dere smake og gi poeng.'}
            </p>
            {peekable && (
              <Button
                variant="secondary"
                onClick={peek}
              >
                <Eye size={18} aria-hidden="true" />
                Tjuvtitt på luken
              </Button>
            )}
          </div>
        ))}

      {(previous || following) && (
        <nav className="day-nav" aria-label="Andre luker">
          {previous && (
            <a href={links.day(test.id, previous.date)}>
              <ArrowLeft size={18} aria-hidden="true" />
              <span className="sr-only">Forrige luke: </span>
              <DoorTab n={previous.door} />
              <SodaTitle soda={previous.entries.find(seen)!} />
            </a>
          )}
          {following && (
            <a className="day-next" href={links.day(test.id, following.date)}>
              <span className="sr-only">Neste luke: </span>
              <DoorTab n={following.door} />
              <SodaTitle soda={following.entries.find(seen)!} />
              <ArrowRight size={18} aria-hidden="true" />
            </a>
          )}
        </nav>
      )}
    </div>
  )
}
