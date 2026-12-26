import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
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
import { post } from '../api'
import { count, criteria, longDate, points } from '../format'
import type { Criterion } from '../format'
import {
  days,
  isVisible,
  links,
  pastel,
  ranking,
  roundTable,
  scoreAverage,
  shows,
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
}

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

function Sheet({
  p,
  person,
  existing,
  locked,
  next,
  scorers,
  draft,
  onDraft,
  onClose,
  onSave,
  onSkip,
}: {
  p: TestPageProps
  person: Participant
  existing?: Score
  // Saved points a participant may no longer change; the notes stay editable.
  locked?: boolean
  // The next person still waiting, when the viewer may score for them.
  next?: Participant
  scorers?: ReactNode
  draft?: Draft
  // Called with every change, and with null once the sheet is saved.
  onDraft: (draft: Draft | null) => void
  onClose: () => void
  onSave: (score: Omit<Score, 'entryId' | 'participantId'>, next?: Participant) => Promise<void>
  // Present while the person can sit this soda out: before saving, or for the leader, who clears saved points.
  onSkip?: () => Promise<void>
}) {
  const [state, setState] = useState<Draft>(
    () =>
      draft ?? {
        values: {
          smell: existing?.smell ?? null,
          taste: existing?.taste ?? null,
          texture: existing?.texture ?? null,
          christmas: existing?.christmas ?? null,
        },
        positive: existing?.positive ?? '',
        negative: existing?.negative ?? '',
      },
  )
  const [noting, setNoting] = useState(false)
  const [plain, setPlain] = useState(false)
  const { busy, error, run } = useRequest()
  const id = useId()

  function change(patch: Partial<Draft>) {
    const draft = { ...state, ...patch }
    setState(draft)
    onDraft(draft)
  }
  const set = (key: Criterion, value: number) =>
    change({ values: { ...state.values, [key]: value } })
  // One pad open at a time: the first criterion still without a number, or none when all have one.
  const firstMissing = (values: Draft['values'], after = -1) =>
    criteria.find(([key], i) => i > after && values[key] == null)?.[0] ??
    criteria.find(([key]) => values[key] == null)?.[0] ??
    null
  const [open, setOpen] = useState<Criterion | null>(() => (locked ? null : firstMissing(state.values)))
  // ½ is a toggle on the pad: pressed before a number, that number lands on its half.
  const [armed, setArmed] = useState(false)
  function toggle(key: Criterion | null) {
    setArmed(false)
    setOpen(key)
  }
  // A tapped number moves on to the next criterion still missing one; arrow keys stay put.
  function pick(key: Criterion, n: number) {
    const values = { ...state.values, [key]: n }
    change({ values })
    toggle(firstMissing(values, criteria.findIndex(([k]) => k === key)))
  }
  // Saving waits for a number on every criterion.
  const left = criteria.filter(([key]) => state.values[key] == null).length
  // A participant who has started scoring is clearly at the table, so a stray tap cannot seat them out.
  const started =
    !p.canManage &&
    (left < criteria.length || !!state.positive.trim() || !!state.negative.trim())

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const stay = (event.nativeEvent as SubmitEvent).submitter?.dataset.stay === 'true'
    const { smell, taste, texture, christmas } = state.values
    if (smell == null || taste == null || texture == null || christmas == null) return
    setPlain(stay)
    void run(async () => {
      await onSave(
        {
          smell,
          taste,
          texture,
          christmas,
          positive: state.positive.trim(),
          negative: state.negative.trim(),
        },
        stay ? undefined : next,
      )
    })
  }

  return (
    <form className="card sheet" noValidate onSubmit={submit}>
      <div className="sheet-head">
        <h2 className="sheet-title" tabIndex={-1}>
          <Avatar name={person.name} userId={person.userId} />
          {person.name} {locked ? 'endrer notat' : 'gir poeng'}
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
      {scorers}
      {locked && <p className="muted small">Poengene er lagret og låst. Notatet kan du endre.</p>}
      {criteria.map(([key, label]) => {
        const value = state.values[key]
        const whole = value == null ? null : Math.floor(value)
        const half = value != null && value - Math.floor(value) === 0.5
        const expanded = open === key
        // With no number yet, ½ shows whether it is armed; after, whether the number is a half.
        const halfOn = value == null ? armed : half
        const at = (n: number) => (halfOn && n < 10 ? n + 0.5 : n)
        const Icon = criterionIcons[key]
        return (
          <div className={cls('criterion', expanded && 'open')} key={key}>
            <button
              type="button"
              className="criterion-toggle"
              aria-expanded={expanded}
              aria-controls={id + key + 'pad'}
              disabled={locked}
              onClick={() => toggle(expanded ? null : key)}
            >
              <Icon size={18} aria-hidden="true" />
              <span id={id + key}>{label}</span>
              <b className="criterion-value">{value == null ? '–' : decimal(value)}</b>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            {expanded && (
              <div className="pad" id={id + key + 'pad'}>
                <div className="pad-numbers" role="radiogroup" aria-labelledby={id + key}>
                  {Array.from({ length: 11 }, (_, n) => (
                    <label key={n}>
                      {/* Arrow keys arrive as change, and as clicks with no count (detail 0); only a tap moves on. */}
                      <input
                        type="radio"
                        name={id + key}
                        checked={whole === n}
                        onChange={() => set(key, at(n))}
                        onClick={(event) => event.detail > 0 && pick(key, at(n))}
                      />
                      {n}
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  className="pad-half"
                  aria-pressed={halfOn}
                  aria-label={'½ poeng, ' + label}
                  disabled={whole === 10}
                  onClick={() =>
                    whole == null ? setArmed(!armed) : set(key, half ? whole : whole + 0.5)
                  }
                >
                  ½
                </button>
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
            <Field label="Hva likte du?">
              <textarea
                rows={3}
                maxLength={1500}
                data-autofocus
                value={state.positive}
                onChange={(event) => change({ positive: event.currentTarget.value })}
              />
            </Field>
            <Field label="Hva trakk ned?">
              <textarea
                rows={3}
                maxLength={1500}
                value={state.negative}
                onChange={(event) => change({ negative: event.currentTarget.value })}
              />
            </Field>
            <Button type="button" onClick={() => setNoting(false)}>
              Ferdig
            </Button>
          </div>
        </Dialog>
      )}
      <div className="sheet-actions">
        <ErrorNote>{error && error + ' Poengene står her fortsatt.'}</ErrorNote>
        {left > 0 && (
          <p className="muted small" id={id + 'left'}>
            {left === criteria.length
              ? 'Gi poeng på alle for å lagre.'
              : `Mangler poeng på ${left === 1 ? 'én' : left}. Lagre blir tilgjengelig når alle har poeng.`}
          </p>
        )}
        {/* Passing the phone on is the leader's main move, so it leads; Enter submits the first button. */}
        <div className="sheet-buttons">
          {next && (
            <Button
              type="submit"
              busy={busy && !plain && 'Lagrer …'}
              disabled={busy || left > 0}
              aria-describedby={left ? id + 'left' : undefined}
            >
              <Avatar name={next.name} userId={next.userId} />
              <span>Lagre og neste: {next.name}</span>
            </Button>
          )}
          <Button
            type="submit"
            variant={next ? 'secondary' : undefined}
            data-stay="true"
            busy={busy && plain && 'Lagrer …'}
            disabled={busy || left > 0}
            aria-describedby={left ? id + 'left' : undefined}
          >
            Lagre
          </Button>
        </div>
      </div>
      {onSkip && (
        <Button
          variant="secondary"
          className="wide"
          disabled={busy || started}
          aria-describedby={started ? id + 'started' : undefined}
          onClick={() => {
            if (
              existing &&
              !confirm(`Nullstille poengene til ${person.name} og la ${person.name} stå over denne brusen?`)
            )
              return
            void run(onSkip)
          }}
        >
          <Avatar name={person.name} userId={person.userId} />
          <span>
            {existing ? 'Nullstill poengene: ' : ''}
            {person.name} står over denne brusen
          </span>
        </Button>
      )}
      {onSkip && started && (
        <p className="muted small" id={id + 'started'}>
          Du har begynt å gi poeng, så du kan ikke stå over. Testlederen kan nullstille og la deg stå
          over.
        </p>
      )}
    </form>
  )
}

// Facts the soda is missing, such as a can's colour that shows only once it is open. Admins fill them in
// here before the table scores, and save them together. A soda with a product saves on the product, like
// its edit dialog: relinking the soda instead would leave an empty product behind that a later edit could
// merge into.
const factNames: Record<Fact, string> = { color: 'farge', sugar: 'sukker', container: 'emballasje' }
const list = new Intl.ListFormat('nb', { type: 'conjunction' })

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
      const saved = list.format(chosen.map((fact) => factNames[fact]))
      p.notify(
        saved[0].toUpperCase() +
          saved.slice(1) +
          (merged ? ` er lagret. Brusen bruker nå ${merged}, som fantes fra før.` : ' er lagret.'),
      )
    })
  return (
    <div className="quick-color">
      <p className="quick-color-title">
        Brusen mangler {list.format(missing.map((fact) => factNames[fact]))}.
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

// The page while a score sheet is open: the soda, who is scoring, the three pads and the save button.
function Scoring({
  p,
  door,
  entry,
  person,
  draftOf,
  onDraft,
  onShow,
  onClose,
  onSaved,
}: {
  p: TestPageProps
  door: Door
  entry: Entry
  person: Participant
  draftOf: (personId: string) => Draft | undefined
  onDraft: (personId: string, draft: Draft | null) => void
  onShow: (person: Participant) => void
  onClose: () => void
  onSaved: (person: Participant, next?: Participant) => void
}) {
  const { test, me } = p
  const table = mineFirst(test, entry.id, me?.id)
  const at = table.findIndex((row) => row.participant.id === person.id)
  // A score from before smell existed still needs Lukt, so the leader can add it table-wide.
  const done = (score?: Score) => score?.smell != null
  // Pass the phone on: the next person down the list who is still waiting, wrapping round.
  const next = p.canManage
    ? [...table.slice(at + 1), ...table.slice(0, at)].find((row) => !done(row.score) && !row.skipped)
        ?.participant
    : undefined
  // Others' points stay hidden until the whole table has scored.
  const value = (score?: Score) =>
    score && (shows(test, score, me?.id) ? points(scoreAverage(score)) : <Sealed />)
  // Someone else's sheet that was started and left unsaved.
  const drafted = (id: string) => id !== person.id && !!draftOf(id)
  // Waiting first, then those done, then those sitting out.
  const order = (row: (typeof table)[number]) => (done(row.score) ? 1 : row.skipped ? 2 : 0)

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
          existing={table[at]?.score}
          locked={!!table[at]?.score && !p.canManage}
          next={next}
          draft={draftOf(person.id)}
          onDraft={(draft) => onDraft(person.id, draft)}
          onClose={onClose}
          onSave={async (score, to) => {
            await p.saveScore({ ...score, entryId: entry.id, participantId: person.id })
            onDraft(person.id, null)
            onSaved(person, to)
          }}
          onSkip={
            table[at]?.skipped || (table[at]?.score && !p.canManage)
              ? undefined
              : async () => {
                  await post('tests/' + encodeURIComponent(test.id) + '/scores', {
                    entryId: entry.id,
                    participantId: person.id,
                    skip: true,
                  })
                  await p.reload()
                  onDraft(person.id, null)
                  p.notify(`${person.name} står over denne brusen.`)
                  if (next) onShow(next)
                  else onClose()
                }
          }
          scorers={
            p.canManage &&
            table.length > 1 && (
              <div className="scorers" role="group" aria-label="Hvem gir poeng?">
                {[...table].sort((a, b) => order(a) - order(b)).map(
                  ({ participant, score, skipped }) => (
                    <button
                      key={participant.id}
                      type="button"
                      className={cls('scorer', done(score) && 'done')}
                      aria-pressed={participant.id === person.id}
                      onClick={() => onShow(participant)}
                    >
                      <Avatar name={participant.name} userId={participant.userId} />
                      {participant.name}
                      {score ? (
                        <>
                          {shows(test, score, me?.id) && <span className="num">{value(score)}</span>}
                          {done(score) ? (
                            <>
                              <Check size={14} strokeWidth={3} aria-hidden="true" />
                              <span className="sr-only">, avgitt</span>
                            </>
                          ) : (
                            <span className="muted">mangler lukt</span>
                          )}
                        </>
                      ) : skipped ? (
                        <span className="muted">står over</span>
                      ) : drafted(participant.id) ? (
                        <span className="muted">
                          <Pencil size={12} strokeWidth={3} aria-hidden="true" />
                          <span className="sr-only">, </span>ikke lagret
                        </span>
                      ) : (
                        <span className="sr-only">, venter</span>
                      )}
                    </button>
                  ),
                )}
              </div>
            )
          }
        />
      </div>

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
                    (skipped ? 'står over' : drafted(participant.id) ? 'ikke lagret' : 'venter')}
                </span>
              </>
            )
            const current = participant.id === person.id
            return (
              <li key={participant.id}>
                {p.canManage && !current ? (
                  <button type="button" onClick={() => onShow(participant)}>
                    {line}
                    <span className="sr-only">, gi poeng for {participant.name}</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <div aria-current={current || undefined}>{line}</div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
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
  finished,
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
  finished: boolean
  onShow: (person: Participant) => void
}) {
  const { test, me, today } = p
  const id = useId()
  const Name = first ? 'h1' : 'h2'
  const Sub = first ? 'h2' : 'h3'
  const future = entry.date > today
  const mayScore = !future || p.canManage
  const table = mineFirst(test, entry.id, me?.id)
  const seated = table.filter((row) => !row.skipped)
  const done = seated.filter((row) => row.score).length
  const complete = seated.length > 0 && done === seated.length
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
        {(standing || done > 0) && (
          <div
            className={cls('soda-result', complete && 'complete', finished && 'settle')}
            id={'resultat-' + entry.id}
            tabIndex={-1}
          >
            <span className="sr-only">Snitt </span>
            <ScoreBadge value={standing?.average} color={entry.color} sealed />
            <p>
              {standing ? (
                <>
                  <b>
                    {standing.shared && 'Delt '}
                    {standing.rank}. plass
                  </b>{' '}
                  av {count(ranked, 'brus', 'bruser')}
                </>
              ) : (
                <b>Snittet vises når alle har gitt poeng</b>
              )}
              <span className="soda-result-state">
                {complete ? (
                  <>
                    <Check size={16} strokeWidth={3} aria-hidden="true" />
                    Alle har gitt poeng
                  </>
                ) : (
                  `${done} av ${seated.length} har gitt poeng`
                )}
              </span>
            </p>
          </div>
        )}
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
                        !may && <span className="who-wait">Venter</span>
                      )}
                      {may && skipped && (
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
                          variant={score || !mine ? 'secondary' : undefined}
                          compact
                          className="who-act"
                          onClick={() => onShow(participant)}
                        >
                          {!score ? 'Gi poeng' : p.canManage ? 'Endre' : 'Endre notat'}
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
            Du er ikke deltaker i denne kalenderen. Be testlederen legge deg til, så kan du gi poeng.
          </p>
        )}
      </div>
    </section>
  )
}

const unsavedScore = 'Poengene er ikke lagret ennå.'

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
  const [finished, setFinished] = useState<string | null>(null)
  const page = useRef<HTMLDivElement>(null)
  // Unsaved sheets, by "entry/participant".
  const drafts = useRef(new Map<string, Draft>())
  const [unsaved, setUnsaved] = useState(false)
  useUnsaved(unsaved && unsavedScore)

  // The open score sheet lives in the query: ?poeng= is the viewer's own, ?poeng=<participant>&brus=<entry> a named one.
  let open: { entry: Entry; person: Participant } | undefined
  if ('poeng' in query) {
    const scorable = visible.filter((entry) => entry.date <= today || p.canManage)
    const who = (entry: Entry) =>
      query.poeng
        ? test.participants.find((person) => person.id === query.poeng)
        : (me ??
          (p.canManage ? roundTable(test, entry.id).find((row) => !row.score) : undefined)
            ?.participant)
    const unscored = (entry: Entry) => {
      const person = who(entry)
      return !!person && !test.scores.some((s) => s.entryId === entry.id && s.participantId === person.id)
    }
    const entry =
      scorable.find((e) => e.id === query.brus) ?? scorable.find(unscored) ?? scorable[0]
    const person = entry && who(entry)
    if (entry && person && (p.canManage || person.id === me?.id)) open = { entry, person }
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
      const row = root?.querySelector(`[data-entry="${entryId}"] [data-person="${personId}"]`)
      row?.querySelector<HTMLElement>('.who-act')?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'center' })
    }
    lastKey.current = openKey
  }, [openKey])

  useEffect(() => {
    if (!finished) return
    const result = document.getElementById('resultat-' + finished)
    result?.focus({ preventScroll: true })
    result?.scrollIntoView({ block: 'center' })
  }, [finished])

  function show(entry?: Entry, person?: Participant) {
    setFinished(null)
    p.go(
      links.day(test.id, date, entry && person && { entryId: entry.id, participantId: person.id }),
      true,
    )
  }
  function saved(entry: Entry, person: Participant, next?: Participant) {
    const others = roundTable(test, entry.id).filter((row) => row.participant.id !== person.id)
    const last = !next && others.every((row) => row.score)
    p.notify(`Poengene fra ${person.name} er lagret.` + (last ? ' Alle har gitt poeng.' : ''))
    show(entry, next)
    if (last) setFinished(entry.id)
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
            Datoen ligger utenfor kalenderen. Velg en luke fra kalenderen i stedet.
          </p>
          <a className="button" href={links.test(test.id)}>
            Til kalenderen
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
          draftOf={(personId) => drafts.current.get(prefix + personId)}
          onDraft={(personId, draft) => {
            if (draft) drafts.current.set(prefix + personId, draft)
            else drafts.current.delete(prefix + personId)
            setUnsaved(drafts.current.size > 0)
          }}
          onShow={(to) => show(entry, to)}
          onClose={() =>
            confirmDiscard(drafts.current.size > 0 && unsavedScore, () => {
              drafts.current.clear()
              setUnsaved(false)
              show()
            })
          }
          onSaved={(from, next) => saved(entry, from, next)}
        />
      </div>
    )
  }

  const neighbour = (step: 1 | -1) => {
    for (let i = index + step; list[i]; i += step) if (list[i].entries.some(seen)) return list[i]
  }
  const previous = neighbour(-1)
  const following = neighbour(1)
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
              : 'Da gir bordet poeng.'}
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
              finished={finished === entry.id}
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
                  ', er hemmelig til dagen kommer. Da kan bordet smake og gi poeng.'}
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
