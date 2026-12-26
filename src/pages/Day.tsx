import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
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
import type { Entry, Participant, Score } from '../../shared/types'
import { ApiError, post } from '../api'
import { count, criteria, longDate, points } from '../format'
import type { Criterion } from '../format'
import {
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
import { firstMissing, listed, names, nextFor, through } from './left'
import { EditSoda, FactChoice } from './product-form'
import type { Fact } from './product-form'
import { confirmDiscard, useUnsaved } from '../unsaved'
import './day.css'

// What a person has entered on their sheet. Kept per person while the scoring view is open,
// so switching scorer and coming back loses nothing.
interface Draft {
  values: Record<Criterion, number | null>
  positive: string
  negative: string
  // The saved score this was written on top of, so the server can tell when it has changed since.
  previous: Score | null
}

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
})

const criterionIcons: Record<Criterion, LucideIcon> = {
  smell: Flower2,
  taste: Lollipop,
  texture: Droplets,
  christmas: TreePine,
}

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

function Sheet({
  p,
  person,
  existing,
  locked,
  done,
  last,
  final,
  next,
  notice,
  draft,
  onDraft,
  onClose,
  onSave,
  onSkip,
}: {
  p: TestPageProps
  person: Participant
  existing?: Score
  // The whole table is done, so a participant may only change the notes.
  locked: boolean
  // Nobody is missing on the soda.
  done: boolean
  // Everyone else is done: saving locks the points.
  last: boolean
  // Sitting out would finish the soda, and the viewer could not undo it themselves.
  final: boolean
  // The guest to pass the phone on to, when the viewer may score for them.
  next?: Participant
  // What was just done for the person before, when the phone was passed on.
  notice?: string
  draft?: Draft
  // Called with every change, and with null when the changes are dropped.
  onDraft: (draft: Draft | null) => void
  onClose: () => void
  onSave: (
    score: Omit<Score, 'entryId' | 'participantId'> & { previous: Score | null },
  ) => Promise<void>
  // Present while the person's points can change: they may sit the soda out, which clears saved points.
  onSkip?: (previous: Score | null) => Promise<void>
}) {
  // Until something is changed the sheet follows what is saved, also when that comes from another phone.
  const [edited, setEdited] = useState(draft)
  const state = edited ?? fromScore(existing)
  const [noting, setNoting] = useState(false)
  // Asking before sitting out throws away points or cannot be undone.
  const [leaving, setLeaving] = useState(false)
  // What the server said when someone else had saved this score in the meantime.
  const [conflict, setConflict] = useState('')
  const { busy, error, run } = useRequest()
  const [shownAt] = useState(() => performance.now())
  const id = useId()
  const mine = person.id === p.me?.id

  function change(patch: Partial<Draft>) {
    const draft = { ...state, ...patch }
    setEdited(draft)
    onDraft(draft)
  }
  const set = (key: Criterion, value: number) =>
    change({ values: { ...state.values, [key]: value } })
  // One pad open at a time: the first criterion still without a number, or none when all have one.
  const firstMissing = (values: Draft['values'], after = -1) =>
    criteria.find(([key], i) => i > after && values[key] == null)?.[0] ??
    criteria.find(([key]) => values[key] == null)?.[0] ??
    null
  const [open, setOpen] = useState<Criterion | null>(() => firstMissing(state.values))
  // A tapped number moves on to the next criterion still missing one; arrow keys stay put.
  const picked = useRef(-Infinity)
  function pick(key: Criterion, n: number) {
    const values = { ...state.values, [key]: n }
    change({ values })
    setOpen(firstMissing(values, criteria.findIndex(([k]) => k === key)))
  }
  // Saving waits for a number on every criterion.
  const left = criteria.filter(([key]) => state.values[key] == null).length

  const request = (work: () => Promise<void>) =>
    void run(async () => {
      setConflict('')
      try {
        await work()
      } catch (cause) {
        if (!(cause instanceof ApiError) || cause.status !== 409) throw cause
        // Fresh data shows what is saved, beside what was entered here.
        await p.reload()
        setConflict(cause.message)
      }
    })

  function save(previous = state.previous) {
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
        : smell == null || taste == null || texture == null || christmas == null
          ? null
          : { smell, taste, texture, christmas }
    if (!values) return
    request(() =>
      onSave({
        ...values,
        positive: state.positive.trim(),
        negative: state.negative.trim(),
        previous,
      }),
    )
  }

  function useSaved() {
    setConflict('')
    setEdited(undefined)
    onDraft(null)
    setOpen(firstMissing(fromScore(existing).values))
  }

  const their = mine ? 'dine' : 'til ' + person.name
  const leader = p.state.users.find((user) => user.id === p.test.ownerId)?.firstName
  return (
    <form
      className="card sheet"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!conflict) save()
      }}
    >
      <div className="sheet-head">
        <h2 className="sheet-title" tabIndex={-1} aria-describedby={notice ? id + 'notice' : undefined}>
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
      {notice && (
        <p className="sheet-notice" id={id + 'notice'}>
          <Check size={16} strokeWidth={3} aria-hidden="true" />
          {notice}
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
                {expanded && (
                  <div
                    className="pad-numbers"
                    id={id + key + 'pad'}
                    role="radiogroup"
                    aria-labelledby={id + key}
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
                          onChange={() => set(key, n)}
                          onClick={(event) => {
                            if (!event.detail) return
                            picked.current = event.timeStamp
                            pick(key, n)
                          }}
                        />
                        {n}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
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
            <ErrorNote>{error && error + ' Det du har ført, står her fortsatt.'}</ErrorNote>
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
              {next ? (
                <>
                  <Avatar name={next.name} userId={next.userId} />
                  <span>Lagre og neste: {next.name}</span>
                </>
              ) : (
                'Lagre'
              )}
            </Button>
          </Fragment>
        )}
      </div>
      {onSkip && !conflict && (
        <Button
          variant="quiet"
          disabled={busy}
          onClick={(event) => {
            // The next guest's sheet has this button in the same place: a double tap must not seat them out too.
            if (event.timeStamp - shownAt < 500) return
            if (existing || edited || final) setLeaving(true)
            else request(() => onSkip(state.previous))
          }}
        >
          {mine ? 'Jeg smaker ikke denne' : `${person.name} står over denne brusen`}
        </Button>
      )}
      {onSkip && leaving && (
        <Dialog
          title={
            existing
              ? `Slette poengene ${their}?`
              : final
                ? 'Stå over denne brusen?'
                : 'Forkaste det du har ført?'
          }
          onClose={() => setLeaving(false)}
        >
          <p>
            {final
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
                request(() => onSkip(state.previous))
              }}
            >
              {existing ? 'Slett poengene' : final ? 'Stå over' : 'Forkast'}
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
  notice,
  draftOf,
  onDraft,
  onShow,
  onClose,
  onDone,
}: {
  p: TestPageProps
  door: Door
  entry: Entry
  person: Participant
  notice: string
  draftOf: (personId: string) => Draft | undefined
  onDraft: (personId: string, draft: Draft | null) => void
  onShow: (person: Participant) => void
  onClose: () => void
  // Saved, or sitting out: on to the next guest, or back to the door.
  onDone: (message: string, next?: Participant) => void
}) {
  const { test, me } = p
  const table = mineFirst(test, entry.id, me?.id)
  const at = table.findIndex((row) => row.participant.id === person.id)
  // A score from before smell existed still needs Lukt, so the leader can add it table-wide.
  const done = (score?: Score) => score?.smell != null
  const existing = table[at]?.score
  const mine = person.id === me?.id
  // Pass the phone on to the next guest still waiting, wrapping round. People with an account have their own
  // phone. Someone who comes back to change a saved score is not on a round.
  const next =
    p.canManage && !done(existing)
      ? [...table.slice(at + 1), ...table.slice(0, at)].find(
          (row) => !row.participant.userId && !done(row.score) && !row.skipped,
        )?.participant
      : undefined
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
          person={person}
          existing={existing}
          locked={locked}
          done={!waiting.length}
          last={last}
          // Without points from someone else the soda stays open, so sitting out can be undone.
          final={
            !p.canManage &&
            last &&
            test.scores.some((s) => s.entryId === entry.id && s.participantId !== person.id)
          }
          next={next}
          notice={notice}
          draft={draftOf(person.id)}
          onDraft={(draft) => onDraft(person.id, draft)}
          onClose={onClose}
          onSave={async (score) => {
            await p.saveScore({ ...score, entryId: entry.id, participantId: person.id })
            onDraft(person.id, null)
            // New points of the viewer's own show at the top of the door.
            const what = locked ? 'Notatet ditt' : `Poengene ${mine ? 'dine' : 'til ' + person.name}`
            onDone(mine && !existing && !next ? '' : what + ' er lagret.', next)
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
                    mine && !existing && !next ? '' : `${mine ? 'Du' : person.name} står over denne brusen.`,
                    next,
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
  onShow,
}: {
  p: TestPageProps
  door: Door
  index: number
  entry: Entry
  // The first soda on the page carries the h1, the door and the date.
  first: boolean
  standing?: Standing & { shared: boolean }
  // How many sodas have a place in the standings.
  ranked: number
  // The one soda on the page that shows the way on, and whether that button is the page's red one.
  carrier: boolean
  redNext: boolean
  // Just saved from this page.
  saved: boolean
  onShow: (person: Participant) => void
}) {
  const { test, me, today } = p
  const id = useId()
  const Name = first ? 'h1' : 'h2'
  const Sub = first ? 'h2' : 'h3'
  const future = entry.date > today
  const mayScore = !future || p.canManage
  const table = mineFirst(test, entry.id, me?.id)
  const waiting = missing(test, entry.id)
  const complete = table.length > 0 && !waiting.length
  // The last person at the table scored while this was on screen.
  const [startedComplete] = useState(complete)
  const turned = complete && !startedComplete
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
    <section className="soda" aria-labelledby={id}>
      <div className="soda-head">
        <div className="photo-facts">
          <span className="cell soda-portrait" data-pastel={pastel(index)}>
            <Bottle entry={entry} testId={test.id} size="l" zoom />
          </span>
          <SodaMeta entry={entry} />
        </div>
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
          {p.canManage && <EditSoda p={p} entry={entry} testId={test.id} />}
        </div>
        {/* The way on: quiet while someone is missing, red on every phone once the table is done. */}
        {!mineMissing && (carrier || table.some((row) => row.score || row.skipped)) && (
          <div
            className={cls('soda-result', complete && 'complete', (turned || (saved && complete)) && 'settle')}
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
                  : carrier && !left
                    ? allTasted
                    : [standing && 'Alle har gitt poeng', carrier && (me && !next ? 'Du er ferdig' : left + ' igjen')]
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
            'Alle har gitt poeng.' + (standing ? ` Snittet er ${points(standing.average)}.` : '')}
        </p>
        <QuickFacts p={p} entry={entry} />
      </div>

      <div className="round">
        <Sub>Rundt bordet</Sub>
        {table.length ? (
          <div className="round-list">
            <div className="round-cols" aria-hidden="true">
              <span>Deltaker</span>
              {criteria.map(([key, label]) => (
                <span key={key}>{label}</span>
              ))}
              <span>Poeng</span>
            </div>
            <ul>
              {table.map(({ participant, score, skipped }) => {
                const mine = participant.id === me?.id
                const may = mayScore && (p.canManage || mine)
                return (
                  <li key={participant.id} className="who" data-person={participant.id}>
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
  // The soda whose sheet was just saved: the page returns to its result, not to the row.
  const [saved, setSaved] = useState<string | null>(null)
  // What was done on the sheet before this one, when the phone was passed on.
  const [notice, setNotice] = useState('')
  const page = useRef<HTMLDivElement>(null)
  // Unsaved sheets, by "entry/participant".
  const drafts = useRef(new Map<string, Draft>())
  // Whose points would be lost, in words.
  const [unsaved, setUnsaved] = useState('')
  useUnsaved(unsaved)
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
    const root = page.current
    if (openKey) {
      root?.querySelector<HTMLElement>('.sheet-title')?.focus({ preventScroll: true })
      root?.querySelector('.scoring-top')?.scrollIntoView({ block: 'nearest' })
    } else if (lastKey.current) {
      // The sheet closed: back to the row it was opened from.
      const [entryId, personId] = lastKey.current.split('/')
      const result = saved && document.getElementById('resultat-' + saved)
      const row = root?.querySelector(`[data-entry="${entryId}"] [data-person="${personId}"]`)
      ;(result || row?.querySelector<HTMLElement>('.who-act'))?.focus({ preventScroll: true })
      ;(result || row)?.scrollIntoView({ block: 'center' })
    }
    lastKey.current = openKey
  }, [openKey, saved])

  function show(entry?: Entry, person?: Participant, savedId: string | null = null, done = '') {
    setSaved(savedId)
    setNotice(done)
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

  if (open) {
    const { entry, person } = open
    const prefix = entry.id + '/'
    return (
      <div ref={page}>
        <Scoring
          p={p}
          door={door}
          entry={entry}
          person={person}
          notice={notice}
          draftOf={(personId) => drafts.current.get(prefix + personId)}
          onDraft={(personId, draft) => {
            if (draft) drafts.current.set(prefix + personId, draft)
            else drafts.current.delete(prefix + personId)
            draftsChanged()
          }}
          onShow={(to) => show(entry, to)}
          onClose={() =>
            confirmDiscard(unsaved, () => {
              drafts.current.clear()
              setUnsaved('')
              show()
            })
          }
          onDone={(message, next) => {
            // The next sheet says it at the top; a floating message would cover its buttons.
            if (message && !next) p.notify(message)
            show(entry, next, entry.id, next && message)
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
                row && { ...row, shared: standings.filter((s) => s.rank === row.rank).length > 1 }
              }
              ranked={standings.length}
              carrier={carrier === entry}
              redNext={redNext}
              saved={saved === entry.id}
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
                onClick={() => door.entries.forEach((entry) => p.peek(entry.id))}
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
                onClick={() => door.entries.forEach((entry) => p.peek(entry.id))}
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
