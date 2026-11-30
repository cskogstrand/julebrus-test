import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactElement } from 'react'
import { ArrowRight, Check, Copy, KeyRound, X } from 'lucide-react'
import type { AppState, Entry, Score, TasteTest } from '../shared/types'
import { photoUrl } from '../shared/photo'
import { EntryPhoto } from './EntryPhoto'
import { EntrySelect } from './EntrySelect'
import './forms.css'

export type FormAction =
  | 'score'
  | 'test'
  | 'edit-test'
  | 'entry'
  | 'edit-entry'
  | 'participant'
  | 'login'
  | 'setup'
  | 'users'
  | 'tokens'

interface Props {
  action: FormAction
  state: AppState
  test?: TasteTest
  entry?: Entry
  onClose: () => void
  onSaved: (message: string, selectedTestId?: string) => Promise<void> | void
  onDemoScore?: (score: Score) => void
}

const titles: Record<FormAction, string> = {
  score: 'Gi poeng',
  test: 'Opprett test',
  'edit-test': 'Rediger test',
  entry: 'Legg til brus',
  'edit-entry': 'Rediger brus',
  participant: 'Administrer deltakere',
  login: 'Logg inn',
  setup: 'Opprett administrator',
  users: 'Administrer brukere',
  tokens: 'API-nøkler',
}

async function post(path: string, payload: object) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error || 'Kunne ikke lagre. Prøv igjen.')
  }
  return response.json() as Promise<{ id?: string; token?: string }>
}

function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>
}

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId()
  return (
    <div className="jf-field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  )
}

const criteria = [
  ['taste', 'Smak'],
  ['texture', 'Konsistens'],
  ['christmas', 'Julescore'],
] as const

type Criterion = (typeof criteria)[number][0]
type ScoresInput = Record<Criterion, string>
type NextPerson = { name: string; select: () => void }

function storedValues(score?: Score): ScoresInput {
  return {
    taste: score ? String(score.taste) : '',
    texture: score ? String(score.texture) : '',
    christmas: score ? String(score.christmas) : '',
  }
}

function ScoreCard({
  existing,
  disabled,
  hasNext,
  save,
}: {
  existing?: Score
  disabled: boolean
  hasNext: boolean
  save: (values: Omit<Score, 'entryId' | 'participantId'>, next: boolean) => void
}) {
  const [values, setValues] = useState(() => storedValues(existing))
  function update(key: Criterion, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = fields(event.currentTarget)
    const next = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'next'
    save(
      {
        taste: Number(values.taste),
        texture: Number(values.texture),
        christmas: Number(values.christmas),
        positive: data.positive?.trim() || '',
        negative: data.negative?.trim() || '',
      },
      next,
    )
  }

  return (
    <form onSubmit={submit} className="jf-flow">
      <fieldset disabled={disabled} className="jf-flow">
        <p className="jf-hint">Gi 0–10 poeng. Trykk på skalaen eller skriv inn et tall.</p>
        <div className="jf-criteria">
          {criteria.map(([key, title]) => (
            <div className="jf-criterion" key={key}>
              <div className="jf-criterion-head">
                <label htmlFor={'score-' + key}>{title}</label>
                <input
                  id={'score-' + key}
                  name={key}
                  type="number"
                  required
                  min="0"
                  max="10"
                  step="any"
                  inputMode="decimal"
                  placeholder="–"
                  value={values[key]}
                  onChange={(event) => update(key, event.currentTarget.value)}
                />
              </div>
              <input
                aria-label={title + ', poengskala'}
                className="jf-scale"
                data-empty={values[key] === ''}
                aria-valuetext={values[key] || 'Ikke vurdert'}
                type="range"
                min="0"
                max="10"
                step="1"
                value={values[key] === '' ? 5 : Math.round(Number(values[key]))}
                onChange={(event) => update(key, event.currentTarget.value)}
                onPointerUp={(event) => {
                  if (values[key] === '') update(key, event.currentTarget.value)
                }}
                style={
                  {
                    '--filled': values[key] ? Math.round(Number(values[key])) * 10 + '%' : '0%',
                  } as CSSProperties
                }
              />
              <div className="jf-scale-labels" aria-hidden="true">
                <span>0</span>
                <span>5</span>
                <span>10</span>
              </div>
            </div>
          ))}
        </div>
        <details
          className="jf-details"
          open={existing?.positive || existing?.negative ? true : undefined}
        >
          <summary>
            Smaksnotater <small>(valgfritt)</small>
          </summary>
          <div className="jf-flow jf-detail-body">
            <Field label="Hva likte du?">
              <textarea
                name="positive"
                defaultValue={existing?.positive}
                maxLength={1500}
                rows={2}
              />
            </Field>
            <Field label="Hva trakk ned?">
              <textarea
                name="negative"
                defaultValue={existing?.negative}
                maxLength={1500}
                rows={2}
              />
            </Field>
          </div>
        </details>
        <div className="jf-actions">
          <button type="submit" value="close" className="jf-button jf-primary">
            <Check size={17} /> Lagre poeng
          </button>
          {hasNext && (
            <button type="submit" value="next" className="jf-button">
              Lagre og ta neste <ArrowRight size={16} />
            </button>
          )}
        </div>
      </fieldset>
    </form>
  )
}

function Scoring({
  state,
  test,
  entry,
  busy,
  onScore,
}: {
  state: AppState
  test: TasteTest
  entry: Entry
  busy: boolean
  onScore: (score: Score, next?: NextPerson) => void
}) {
  const host = state.user && (state.user.id === test.ownerId || state.user.role === 'admin')
  const people = test.participants.filter((person) => host || person.userId === state.user?.id)
  const own = people.find((person) => person.userId === state.user?.id)
  const [personId, setPersonId] = useState(own?.id || people[0]?.id || '')
  const personInput = useRef<HTMLSelectElement>(null)
  const current = test.scores.find(
    (score) => score.participantId === personId && score.entryId === entry.id,
  )
  const following = people.filter(
    (person) =>
      person.id !== personId &&
      !test.scores.some((score) => score.participantId === person.id && score.entryId === entry.id),
  )
  if (!people.length)
    return <p className="jf-hint">Du trenger en deltaker i denne testen for å gi poeng.</p>
  return (
    <div className="jf-flow">
      <div className="jf-target">
        <strong>{entry.name}</strong>
        <span>
          {new Intl.DateTimeFormat('nb-NO', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }).format(new Date(entry.date + 'T12:00:00'))}
          {entry.bonus ? ' · Bonusbrus' : ''}
        </span>
      </div>
      {people.length > 1 ? (
        <Field label="Hvem gir poeng?">
          <select
            ref={personInput}
            value={personId}
            disabled={busy}
            onChange={(event) => setPersonId(event.currentTarget.value)}
          >
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
                {person.id === own?.id ? ' (deg)' : ''}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <p className="jf-hint">
          Poeng fra <strong>{people[0].name}</strong>
        </p>
      )}
      {current && (
        <p className="jf-saved">
          <Check size={15} /> Tidligere vurdering er hentet. Du kan endre poengene.
        </p>
      )}
      <ScoreCard
        key={personId}
        existing={current}
        disabled={busy}
        hasNext={following.length > 0}
        save={(values, next) =>
          onScore(
            { ...values, participantId: personId, entryId: entry.id },
            next && following[0]
              ? {
                  name: following[0].name,
                  select: () => {
                    setPersonId(following[0].id)
                    requestAnimationFrame(() => personInput.current?.focus({ preventScroll: true }))
                  },
                }
              : undefined,
          )
        }
      />
    </div>
  )
}

function TestFields({ test }: { test?: TasteTest }) {
  const now = new Date()
  const year = now.getFullYear()
  const [start, setStart] = useState(test?.startDate || year + '-12-01')
  const [end, setEnd] = useState(test?.endDate || year + '-12-24')
  return (
    <>
      <Field label="Navn på testen">
        <input
          name="name"
          required
          maxLength={160}
          defaultValue={test?.name}
          placeholder="Familiens julebrustest"
        />
      </Field>
      <div className="jf-cols">
        <Field label="Første dag">
          <input
            type="date"
            required
            name="startDate"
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
            name="endDate"
            min={start}
            value={end}
            onChange={(event) => setEnd(event.currentTarget.value)}
          />
        </Field>
      </div>
      {!test && (
        <p className="jf-hint">
          Du blir første deltaker. Legg til brus og resten av deltakerne når testen er opprettet.
        </p>
      )}
    </>
  )
}

function nextAvailableDate(test: TasteTest) {
  const booked = new Set(test.entries.filter((entry) => !entry.bonus).map((entry) => entry.date))
  let date = test.startDate
  while (booked.has(date)) {
    const next = new Date(date + 'T12:00:00Z')
    next.setUTCDate(next.getUTCDate() + 1)
    date = next.toISOString().slice(0, 10)
  }
  return date <= test.endDate ? date : test.startDate
}

type EntryDetail = 'color' | 'sugar' | 'container'

function EntryFields({
  test,
  entry,
  tests,
  children,
}: {
  test: TasteTest
  entry?: Entry
  tests: TasteTest[]
  children: ReactElement
}) {
  const [name, setName] = useState(entry?.name ?? '')
  const [edited, setEdited] = useState<Partial<Record<EntryDetail, string>>>({})
  const known = entry ? [] : tests.flatMap((item) => item.entries)
  const names = [...new Set(known.map((item) => item.name))].sort((a, b) =>
    a.localeCompare(b, 'nb'),
  )
  const normalized = name.trim().toLocaleLowerCase('nb')
  const matches = known.filter((item) => item.name.toLocaleLowerCase('nb') === normalized)
  function detail(key: EntryDetail) {
    if (edited[key] !== undefined) return edited[key]
    if (entry) return entry[key]
    const values = new Set(matches.map((item) => item[key]).filter(Boolean))
    return values.size === 1 ? [...values][0] : ''
  }
  function setDetail(key: EntryDetail, value: string) {
    setEdited((current) => ({ ...current, [key]: value }))
  }
  const [date, setDate] = useState(entry?.date || nextAvailableDate(test))
  const hasMain = (day: string) =>
    test.entries.some((other) => other.id !== entry?.id && !other.bonus && other.date === day)
  const [bonus, setBonus] = useState(entry?.bonus ?? hasMain(date))
  return (
    <>
      <Field label="Navn på brus">
        <input
          name="name"
          required
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          list={names.length ? 'jf-known-drinks' : undefined}
          aria-describedby={names.length ? 'jf-reuse-hint' : undefined}
          maxLength={160}
          placeholder="Hamar og Lillehammer julebrus"
        />
      </Field>
      {names.length > 0 && (
        <>
          <datalist id="jf-known-drinks">
            {names.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <p className="jf-hint jf-tight" id="jf-reuse-hint">
            Skriv et nytt navn eller velg en tidligere brus for å hente brusdetaljene.
          </p>
        </>
      )}
      <Field label="Smaksdato">
        <input
          name="date"
          value={date}
          type="date"
          min={test.startDate}
          max={test.endDate}
          required
          onChange={(event) => {
            const value = event.currentTarget.value
            setDate(value)
            setBonus(!!entry?.bonus || hasMain(value))
          }}
        />
      </Field>
      <label className="jf-check">
        <input
          type="checkbox"
          name="bonus"
          checked={bonus}
          onChange={(event) => setBonus(event.currentTarget.checked)}
        />
        <span>
          <strong>Bonusbrus</strong>
          <small>En ekstra brus på samme dag, med egne poeng.</small>
        </span>
      </label>
      {children}
      <details
        className="jf-details"
        open={entry?.color || entry?.sugar || entry?.container ? true : undefined}
      >
        <summary>
          Brusdetaljer <small>(valgfritt)</small>
        </summary>
        <div className="jf-flow jf-detail-body">
          <EntrySelect
            name="color"
            label="Farge"
            choices={['Rød', 'Brun', 'Oransje', 'Lilla']}
            value={detail('color')}
            onChange={(value) => setDetail('color', value)}
            customLabel="Annen farge"
          />
          <EntrySelect
            name="sugar"
            label="Inneholder sukker"
            choices={['Ja', 'Nei']}
            value={detail('sugar')}
            onChange={(value) => setDetail('sugar', value)}
          />
          <EntrySelect
            name="container"
            label="Emballasje"
            choices={['Glassflaske', 'Plastflaske', 'Aluboks']}
            value={detail('container')}
            onChange={(value) => setDetail('container', value)}
            customLabel="Annen emballasje"
          />
        </div>
      </details>
    </>
  )
}

function ParticipantFields({ state, test }: { state: AppState; test: TasteTest }) {
  const [kind, setKind] = useState<'guest' | 'account'>('guest')
  const guests = test.participants.filter((person) => !person.userId)
  const available = state.users.filter(
    (user) => !test.participants.some((person) => person.userId === user.id),
  )
  return (
    <>
      <fieldset className="jf-kind">
        <legend>Legg til deltaker</legend>
        <label>
          <input
            type="radio"
            name="kind"
            value="guest"
            checked={kind === 'guest'}
            onChange={() => setKind('guest')}
          />{' '}
          Bare navn
        </label>
        <label>
          <input
            type="radio"
            name="kind"
            value="account"
            checked={kind === 'account'}
            onChange={() => setKind('account')}
          />{' '}
          Brukerkonto
        </label>
      </fieldset>
      {kind === 'guest' ? (
        <Field label="Deltakerens navn">
          <input name="name" required maxLength={80} placeholder="Navn" />
        </Field>
      ) : (
        <>
          <Field label="Velg bruker">
            <select name="userId" required defaultValue="">
              <option value="" disabled>
                {available.length ? 'Velg fra listen' : 'Ingen tilgjengelige brukere'}
              </option>
              {available.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {user.username ? ` (@${user.username})` : ''}
                </option>
              ))}
            </select>
          </Field>
          {available.length > 0 && guests.length > 0 && (
            <Field label="Deltaker i testen">
              <select name="guestId" defaultValue="">
                <option value="">Legg til som ny deltaker</option>
                {guests.map((guest) => (
                  <option key={guest.id} value={guest.id}>
                    Koble til {guest.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <p className="jf-hint">
            {available.length
              ? 'Ved kobling til en eksisterende deltaker følger poengene med brukerkontoen.'
              : 'Alle tilgjengelige brukere er allerede med. En administrator kan opprette flere kontoer.'}
          </p>
        </>
      )}
    </>
  )
}

function AccountFields({ action }: { action: 'login' | 'setup' | 'users' }) {
  const create = action !== 'login'
  return (
    <>
      {create && (
        <Field label="Navn">
          <input
            name="name"
            required
            autoComplete={action === 'setup' ? 'name' : 'off'}
            maxLength={80}
          />
        </Field>
      )}
      <Field label="Brukernavn">
        <input
          name="username"
          required
          autoCapitalize="none"
          spellCheck={false}
          autoComplete={create ? 'off' : 'username'}
          minLength={2}
          maxLength={64}
        />
      </Field>
      <Field label="Passord">
        <input
          name="password"
          type="password"
          required
          minLength={create ? 10 : undefined}
          maxLength={256}
          autoComplete={create ? 'new-password' : 'current-password'}
          aria-describedby={create ? 'jf-password-hint' : undefined}
        />
      </Field>
      {create && (
        <p id="jf-password-hint" className="jf-hint jf-tight">
          Bruk minst 10 tegn.
        </p>
      )}
      {action === 'setup' && (
        <Field label="Oppstartsnøkkel">
          <input
            name="setupKey"
            type="password"
            required
            autoComplete="off"
            aria-describedby="jf-setup-hint"
          />
        </Field>
      )}
      {action === 'setup' && (
        <p id="jf-setup-hint" className="jf-hint jf-tight">
          Nøkkelen står i serverens oppstartslogg eller i JULEBRUS_SETUP_KEY.
        </p>
      )}
      {action === 'users' && (
        <Field label="Rolle">
          <select name="role" defaultValue="user">
            <option value="user">Bruker</option>
            <option value="admin">Administrator</option>
          </select>
        </Field>
      )}
    </>
  )
}

export function Forms({ action, state, test, entry, onClose, onSaved, onDemoScore }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [photo, setPhoto] = useState<string | null>()
  const [cameraOpen, setCameraOpen] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [token, setToken] = useState('')
  const [copied, setCopied] = useState(false)
  const [revokeId, setRevokeId] = useState('')
  const tokenInput = useRef<HTMLInputElement>(null)
  const errorMessage = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (error) errorMessage.current?.focus()
  }, [error])
  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    if (!element) return
    element.showModal()
    return () => {
      element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [])

  async function run(work: () => Promise<void>) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await work()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kunne ikke fullføre. Prøv igjen.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function confirmInDialog(message: string) {
    await onSaved(message)
    setFeedback(message)
    dialog.current?.scrollTo({ top: 0 })
  }

  const testPath = 'tests/' + encodeURIComponent(test?.id || '')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = fields(form)
    await run(async () => {
      switch (action) {
        case 'login':
        case 'setup':
          await post(action, data)
          await onSaved(action === 'login' ? 'Du er logget inn.' : 'Administratoren er opprettet.')
          break
        case 'users':
          await post('users', data)
          form.reset()
          await confirmInDialog('Brukerkontoen til ' + data.name + ' er opprettet.')
          return
        case 'test':
        case 'edit-test': {
          const result = await post(action === 'test' ? 'tests' : testPath, data)
          await onSaved(
            action === 'test' ? 'Testen er opprettet.' : 'Testen er oppdatert.',
            result.id || test?.id,
          )
          break
        }
        case 'entry':
        case 'edit-entry':
          await post(testPath + '/entries', {
            ...data,
            id: action === 'edit-entry' ? entry?.id : undefined,
            bonus: data.bonus === 'on',
            photo,
          })
          await onSaved(action === 'entry' ? 'Brusen er lagt til.' : 'Brusen er oppdatert.')
          break
        case 'participant':
          await post(
            testPath + '/participants',
            data.kind === 'guest'
              ? { name: data.name }
              : { userId: data.userId, id: data.guestId || undefined },
          )
          await onSaved(
            data.guestId ? 'Deltakeren er koblet til brukerkontoen.' : 'Deltakeren er lagt til.',
          )
          break
        case 'tokens': {
          const result = await post('tokens', { name: data.name })
          if (!result.token) throw new Error('Serveren returnerte ingen API-nøkkel.')
          setToken(result.token)
          setCopied(false)
          form.reset()
          await confirmInDialog('API-nøkkelen «' + data.name + '» er opprettet.')
          return
        }
      }
      onClose()
    })
  }

  function score(score: Score, next?: NextPerson) {
    void run(async () => {
      if (onDemoScore) onDemoScore(score)
      else await post(testPath + '/scores', score)
      const person = test?.participants.find((member) => member.id === score.participantId)
      const owner = person ? ' fra ' + person.name : ''
      const message = onDemoScore
        ? 'Prøvepoengene' + owner + ' er lagret i denne nettleseren.'
        : 'Poengene' + owner + ' er lagret.'
      if (next) {
        await confirmInDialog(message + ' Neste deltaker er ' + next.name + '.')
        next.select()
      } else {
        await onSaved(message)
        onClose()
      }
    })
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token)
      setCopied(true)
    } catch {
      tokenInput.current?.focus()
      tokenInput.current?.select()
      setError('Nøkkelen er markert. Bruk kopierfunksjonen på enheten din.')
    }
  }

  const submitLabel = {
    score: '',
    test: 'Opprett test',
    'edit-test': 'Lagre endringer',
    entry: 'Legg til brus',
    'edit-entry': 'Lagre endringer',
    participant: 'Lagre deltaker',
    login: 'Logg inn',
    setup: 'Opprett administrator',
    users: 'Opprett bruker',
    tokens: 'Opprett API-nøkkel',
  }[action]

  return (
    <dialog
      ref={dialog}
      className="jf-dialog"
      aria-labelledby="jf-title"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="jf-header">
        <h2 id="jf-title">{titles[action]}</h2>
        <button
          type="button"
          className="jf-close"
          aria-label="Lukk"
          disabled={busy}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>
      <div className="jf-body">
        <p className="jf-feedback" role="status" aria-atomic="true">
          {feedback && (
            <>
              <Check size={17} aria-hidden="true" />
              {feedback}
            </>
          )}
        </p>
        {action === 'score' && onDemoScore && (
          <p className="jf-demo">
            Du prøver eksempeltesten. Poengene lagres bare i denne nettleseren.
          </p>
        )}
        {action === 'score' && test && entry && (
          <Scoring state={state} test={test} entry={entry} busy={busy} onScore={score} />
        )}
        {action === 'score' && (!test || !entry) && (
          <p className="jf-hint">Velg først en brus fra kalenderen.</p>
        )}
        {action === 'users' && (
          <section className="jf-roster">
            <h3>Brukere</h3>
            <ul>
              {state.users.map((user) => (
                <li key={user.id}>
                  <span>
                    {user.name} <small>@{user.username}</small>
                  </span>
                  <small>{user.role === 'admin' ? 'Administrator' : 'Bruker'}</small>
                </li>
              ))}
            </ul>
            <h3>Ny bruker</h3>
          </section>
        )}
        {action === 'tokens' && (
          <section className="jf-flow">
            <p className="jf-hint">
              En nøkkel gir lesetilgang til testene du kan se. Bruk den i Home Assistant eller
              familiedashboardet.
            </p>
            {token && (
              <div className="jf-new-token jf-flow">
                <Field label="Kopier nøkkelen nå">
                  <input
                    readOnly
                    ref={tokenInput}
                    value={token}
                    onFocus={(event) => event.currentTarget.select()}
                    spellCheck={false}
                  />
                </Field>
                <div className="jf-token-copy">
                  <small>Hele nøkkelen vises kun én gang.</small>
                  <button type="button" className="jf-button" onClick={copyToken}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? 'Kopiert' : 'Kopier'}
                  </button>
                </div>
              </div>
            )}
            {state.tokens.length > 0 && (
              <div className="jf-roster">
                <h3>Aktive nøkler</h3>
                <ul>
                  {state.tokens.map((item) => (
                    <li key={item.id}>
                      <span>{item.name}</span>
                      {revokeId === item.id ? (
                        <div className="jf-inline">
                          <button
                            type="button"
                            className="jf-link"
                            disabled={busy}
                            onClick={() => setRevokeId('')}
                          >
                            Avbryt
                          </button>
                          <button
                            type="button"
                            className="jf-link jf-danger"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await post('tokens/' + encodeURIComponent(item.id) + '/revoke', {})
                                setRevokeId('')
                                setToken('')
                                await confirmInDialog(
                                  'API-nøkkelen «' + item.name + '» er tilbakekalt.',
                                )
                              })
                            }
                          >
                            Bekreft tilbakekalling
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="jf-link"
                          disabled={busy}
                          onClick={() => setRevokeId(item.id)}
                        >
                          Tilbakekall
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
        {action !== 'score' && (
          <form onSubmit={submit} className="jf-flow">
            <fieldset className="jf-flow" disabled={busy}>
              {(action === 'test' || action === 'edit-test') && (
                <TestFields test={action === 'edit-test' ? test : undefined} />
              )}
              {(action === 'entry' || action === 'edit-entry') && test && (
                <EntryFields
                  test={test}
                  tests={state.tests}
                  entry={action === 'edit-entry' ? entry : undefined}
                >
                  <EntryPhoto
                    preview={
                      photo === undefined && entry?.photoId
                        ? photoUrl(test.id, entry.photoId)
                        : photo
                    }
                    cameraOpen={cameraOpen}
                    setCameraOpen={setCameraOpen}
                    onPhoto={setPhoto}
                    run={run}
                  />
                </EntryFields>
              )}
              {action === 'participant' && test && <ParticipantFields state={state} test={test} />}
              {(action === 'login' || action === 'setup' || action === 'users') && (
                <AccountFields action={action} />
              )}
              {action === 'tokens' && (
                <Field label="Navn på ny nøkkel">
                  <input name="name" required maxLength={80} placeholder="Home Assistant" />
                </Field>
              )}
              <div className="jf-actions">
                <button type="button" className="jf-button" onClick={onClose}>
                  {action === 'tokens' || action === 'users' ? 'Ferdig' : 'Avbryt'}
                </button>
                <button type="submit" className="jf-button jf-primary" disabled={cameraOpen}>
                  {action === 'tokens' && <KeyRound size={16} />}
                  {busy ? 'Venter …' : submitLabel}
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {error && (
          <p className="jf-error" role="alert" ref={errorMessage} tabIndex={-1}>
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}
