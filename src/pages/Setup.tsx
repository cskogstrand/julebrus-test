import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Copy, Eye, ImagePlus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { photoUrl } from '../../shared/photo'
import { sameText, tidy } from '../../shared/products'
import { criteriaOf, missing } from '../../shared/ranking'
import { readPhoto } from '../photo'
import type { Participant, Reveal, TasteTest } from '../../shared/types'
import { ApiError, post } from '../api'
import { count, dateLabel } from '../format'
import { doorCount, links, scoresFor } from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Button, Dialog, ErrorNote, Field, Fold, SubTabs, useRequest } from '../ui'
import { useUnsaved } from '../unsaved'
import { listed } from './left'
import { christmasHint, guestsNamed, nextStep, randomPassword, suggestUsername } from './setup-data'
import { Sodas } from './setup-sodas'
import './setup.css'
// The row with the red button, as under Admin.
import './account.css'

function People({ p }: { p: TestPageProps }) {
  const { test } = p
  const path = 'tests/' + encodeURIComponent(test.id) + '/participants'
  const [editing, setEditing] = useState<{ id: string; mode: 'name' | 'account' } | null>(null)
  const [removing, setRemoving] = useState<Participant | null>(null)
  const row = useRequest()

  const accounts = p.state.users
  const available = accounts.filter(
    (user) => !test.participants.some((person) => person.userId === user.id),
  )
  const given = (person: Participant) =>
    test.scores.filter((score) => score.participantId === person.id).length
  // Tells two with the same name apart.
  const about = (person: Participant, scores = given(person)) => {
    const username = accounts.find((user) => user.id === person.userId)?.username
    return [
      person.userId === test.ownerId && 'Testleder',
      person.userId ? 'Konto' + (username ? ' @' + username : '') : 'Gjest',
      scores ? 'Har gitt poeng til ' + count(scores, 'brus', 'bruser') : 'Ingen poeng ennå',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  function change(person: Participant, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? person.name).trim()
    const userId = data.get('userId')
    void row.run(async () => {
      await post(path, { id: person.id, name, userId: userId ? String(userId) : null })
      await p.reload()
      setEditing(null)
      p.notify(
        userId
          ? person.name + ' er koblet til kontoen. Poengene følger med.'
          : 'Navnet er endret til ' + name + '.',
      )
    })
  }

  function edit(next: typeof editing) {
    row.setError('')
    setEditing(next)
  }

  return (
    <section className="setup-panel" aria-labelledby="setup-people">
      <div>
        <h2 id="setup-people">Deltakere</h2>
        <p className="muted">
          {p.state.user?.role === 'admin'
            ? 'Lag konto til dem som vil gi poeng fra egen mobil. De andre blir gjester, og du gir poeng for dem.'
            : 'Med konto gir personen poeng fra egen mobil. En gjest har ingen konto, og du gir poeng for gjesten.'}
        </p>
      </div>
      <AddPerson p={p} path={path} available={available} about={about} />
      <ul className="card people-list">
        {test.participants.map((person) => {
          const mode = editing?.id === person.id ? editing.mode : null
          return (
            <li key={person.id}>
              <Avatar name={person.name} userId={person.userId} />
              <div className="people-who">
                <b>{person.name}</b>
                <span className="muted small">{about(person)}</span>
              </div>
              {!mode && (
                <div className="people-actions">
                  {!person.userId && (
                    <>
                      <Button
                        variant="quiet"
                        compact
                        aria-label={'Endre navn: ' + person.name}
                        onClick={() => edit({ id: person.id, mode: 'name' })}
                      >
                        Endre navn
                      </Button>
                      {available.length > 0 && (
                        <Button
                          variant="quiet"
                          compact
                          aria-label={'Koble til konto: ' + person.name}
                          onClick={() => edit({ id: person.id, mode: 'account' })}
                        >
                          Koble til konto
                        </Button>
                      )}
                    </>
                  )}
                  <Button
                    variant="quiet"
                    compact
                    aria-label={'Fjern: ' + person.name}
                    onClick={() => setRemoving(person)}
                  >
                    Fjern
                  </Button>
                </div>
              )}
              {mode && (
                <form className="people-edit" onSubmit={(event) => change(person, event)}>
                  {mode === 'name' ? (
                    <Field label={'Nytt navn på ' + person.name} error={row.error}>
                      <input
                        name="name"
                        required
                        maxLength={80}
                        autoComplete="off"
                        autoCapitalize="words"
                        enterKeyHint="done"
                        defaultValue={person.name}
                        autoFocus
                      />
                    </Field>
                  ) : (
                    <Field
                      label={'Konto for ' + person.name}
                      hint="Deltakeren får navnet fra kontoen og beholder poengene. Dette kan ikke angres."
                      error={row.error}
                    >
                      <select name="userId" required defaultValue="" autoFocus>
                        <option value="" disabled>
                          Velg konto
                        </option>
                        {available.map((other) => (
                          <option key={other.id} value={other.id}>
                            {other.name}
                            {other.username ? ` (@${other.username})` : ''}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <div className="row">
                    <Button type="submit" compact busy={row.busy && 'Lagrer …'}>
                      {mode === 'name' ? 'Lagre navnet' : 'Koble til kontoen'}
                    </Button>
                    <Button variant="quiet" compact onClick={() => edit(null)}>
                      Avbryt
                    </Button>
                  </div>
                </form>
              )}
            </li>
          )
        })}
      </ul>
      {removing && (
        <RemovePerson
          p={p}
          path={path}
          person={removing}
          scores={given(removing)}
          about={about}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  )
}

// Deletes something with points. The number warned about stands still while the dialog is open: if someone gives
// points in the meantime the server refuses, and the new number is shown before the next try.
function useRemoval(scores: number, reload: () => Promise<void>) {
  const latest = useRef(scores)
  latest.current = scores
  const [seen, setSeen] = useState(scores)
  const { busy, error, run } = useRequest()
  const remove = (path: string, body: object, done: () => Promise<void> | void) =>
    void run(async () => {
      try {
        await post(path, { ...body, remove: true, scores: seen })
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409) {
          await reload()
          setSeen(latest.current)
        }
        // Someone else has deleted it already, so there is nothing left to do.
        if (!(cause instanceof ApiError && cause.status === 404)) throw cause
      }
      await done()
    })
  return { busy, error, seen, remove }
}

function RemovePerson({
  p,
  path,
  person,
  scores,
  about,
  onClose,
}: {
  p: TestPageProps
  path: string
  person: Participant
  scores: number
  about: (person: Participant, scores: number) => string
  onClose: () => void
}) {
  const { test } = p
  const { busy, error, seen, remove } = useRemoval(scores, p.reload)
  // Sodas the others are done with: without this person their points are no longer hidden.
  const waiting = test.entries.filter((entry) => {
    const left = missing(test, entry.id)
    return left.length === 1 && left[0].id === person.id && scoresFor(test, entry.id).length > 0
  }).length
  return (
    <Dialog title={`Fjerne ${person.name}?`} onClose={() => !busy && onClose()}>
      <p>
        {person.name} tas ut av {test.name}
        {seen > 0 && `, og poengene og notatene for ${count(seen, 'brus', 'bruser')} slettes`}.
        {seen > 0 && ' Stillingen regnes ut på nytt. Det kan ikke angres.'}
      </p>
      {waiting > 0 && (
        <p>
          {count(waiting, 'brus', 'bruser')} venter bare på {person.name}. Poengene de andre har gitt, blir
          synlige for alle.
        </p>
      )}
      <p className="muted small">{about(person, seen)}</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="row end">
        <Button variant="secondary" data-autofocus disabled={busy} onClick={onClose}>
          Avbryt
        </Button>
        <Button
          variant="danger"
          busy={busy && 'Fjerner …'}
          onClick={() =>
            remove(path, { id: person.id }, async () => {
              await p.reload()
              onClose()
              p.notify(person.name + ' er fjernet.')
            })
          }
        >
          Fjern deltakeren
        </Button>
      </div>
    </Dialog>
  )
}

// One form for everyone: an account that exists is one tap, a new person gets a name and, from an
// administrator, a login to pass on.
function AddPerson({
  p,
  path,
  available,
  about,
}: {
  p: TestPageProps
  path: string
  available: TestPageProps['state']['users']
  about: (person: Participant) => string
}) {
  const admin = p.state.user?.role === 'admin'
  const [name, setName] = useState('')
  const [phone, setPhone] = useState(false)
  const [username, setUsername] = useState<string>()
  const [password, setPassword] = useState(randomPassword)
  const [login, setLogin] = useState<{ name: string; username: string; password: string }>()
  // An account with a guest's name waits for the answer: the same person, or two?
  const [twin, setTwin] = useState<{ name: string; guests: Participant[]; add: (guest?: Participant) => void }>()
  const input = useRef<HTMLInputElement>(null)
  const { busy, error, run } = useRequest()
  useUnsaved(!!name.trim() && 'Deltakeren er ikke lagt til.')
  const chosen = username ?? suggestUsername(name, p.state.users.map((user) => user.username))
  const same = available.find((user) => [user.name, user.firstName].some((own) => sameText(own, name)))
  const usernameError = error.startsWith('Brukernavnet') ? error : undefined
  const passwordError = error.startsWith('Passordet') ? error : undefined

  const clear = () => {
    setName('')
    setPhone(false)
    setUsername(undefined)
    setPassword(randomPassword())
  }
  // Puts an account in the calendar, in the guest's place when the two are the same person.
  const place = (userId: string, guest?: Participant) =>
    post(path, guest ? { id: guest.id, name: guest.name, userId } : { userId })
  function askFirst(user: { name: string; firstName?: string }, add: (guest?: Participant) => void) {
    const guests = guestsNamed(p.test.participants, user)
    if (guests.length) setTwin({ name: user.name, guests, add })
    else add()
  }
  const addAccount = (user: (typeof available)[number]) =>
    askFirst(user, (guest) => {
      setTwin(undefined)
      void run(async () => {
        await place(user.id, guest)
        await p.reload()
        if (user === same) clear()
        p.notify(
          guest ? guest.name + ' er koblet til kontoen. Poengene følger med.' : user.name + ' er lagt til.',
        )
      })
    })
  function submit() {
    const typed = tidy(name)
    if (!phone) return void create()
    askFirst({ name: typed, firstName: typed.split(' ')[0] }, (guest) => {
      setTwin(undefined)
      void create(guest)
    })
  }
  const create = (guest?: Participant) =>
    run(async () => {
      const typed = tidy(name)
      if (!phone) {
        await post(path, { name: typed })
        await p.reload()
        clear()
        p.notify(typed + ' er lagt til.')
        input.current?.focus()
        return
      }
      const [firstName, ...rest] = typed.split(' ')
      const { id } = await post<{ id: string }>('users', {
        firstName,
        lastName: rest.join(' '),
        username: chosen,
        password,
        role: 'user',
      })
      // From here the account exists, so its login is shown whatever happens next.
      setLogin({ name: typed, username: chosen, password })
      clear()
      try {
        await place(id, guest)
      } catch (cause) {
        throw new Error(
          `Kontoen er laget, men ${firstName} er ikke lagt til i kalenderen. Velg ${firstName} blant dem som har konto. ${cause instanceof Error ? cause.message : ''}`,
        )
      } finally {
        await p.reload()
      }
    })

  return (
    <form
      className="card people-add"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <h3>Legg til deltaker</h3>
      {available.length > 0 && (
        <div className="field">
          <span className="field-label">Har konto</span>
          <div className="row">
            {available.map((user) => (
              <Button
                key={user.id}
                variant="secondary"
                compact
                disabled={busy}
                aria-label={'Legg til ' + user.name}
                onClick={() => addAccount(user)}
              >
                <Plus size={16} aria-hidden="true" />
                {user.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Field
        label={available.length ? 'Ny person' : 'Navn'}
        hint={
          same ? (
            <>
              {same.name} har konto.{' '}
              <button type="button" className="link" onClick={() => addAccount(same)}>
                Legg til kontoen
              </button>
            </>
          ) : (
            !admin && 'Blir med som gjest. Skal personen ha konto, må en administrator lage den.'
          )
        }
      >
        <input
          ref={input}
          required
          maxLength={80}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          placeholder="Navn"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
      </Field>
      {admin && (
        <label className="check">
          <input
            type="checkbox"
            checked={phone}
            onChange={(event) => setPhone(event.currentTarget.checked)}
          />
          Lag konto, så personen kan gi poeng fra egen mobil
        </label>
      )}
      {phone && (
        <div className="cols-2">
          <Field label="Brukernavn" error={usernameError}>
            <input
              required
              maxLength={64}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={chosen}
              onChange={(event) => setUsername(event.currentTarget.value)}
            />
          </Field>
          <Field label="Passord" error={passwordError}>
            <input
              required
              minLength={10}
              maxLength={256}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />
          </Field>
        </div>
      )}
      {!usernameError && !passwordError && <ErrorNote>{error}</ErrorNote>}
      <div className="row">
        <Button type="submit" busy={busy && 'Legger til …'}>
          Legg til
        </Button>
      </div>
      {twin && (
        <Dialog title="Er det samme person?" onClose={() => setTwin(undefined)}>
          <p>
            {twin.guests[0].name} er allerede gjest i kalenderen. Er det samme person, kobler du gjesten til
            kontoen{twin.name !== twin.guests[0].name && ' til ' + twin.name}, og poengene følger med. Det kan
            ikke angres.
          </p>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => twin.add()}>
              Nei, legg til begge
            </Button>
            {twin.guests.map((guest) => (
              <Button key={guest.id} onClick={() => twin.add(guest)}>
                Ja, koble til kontoen
                {twin.guests.length > 1 && ` (${about(guest)})`}
              </Button>
            ))}
          </div>
        </Dialog>
      )}
      {login && <Login test={p.test} {...login} onClose={() => setLogin(undefined)} />}
    </form>
  )
}

// The new person's login, kept only here: the server stores the password scrambled, so it cannot be shown again.
function Login({
  test,
  name,
  username,
  password,
  onClose,
}: {
  test: TasteTest
  name: string
  username: string
  password: string
  onClose: () => void
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [state, setState] = useState<'' | 'copied' | 'manual'>('')
  const text = `Hei! Du er med på ${test.christmasScore === false ? 'brussmaking' : 'julebrussmaking'} i ${test.name}.\n\nAdresse: ${location.origin}${location.pathname}\nBrukernavn: ${username.toLocaleLowerCase('nb')}\nPassord: ${password}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      // Over plain HTTP there is no navigator.clipboard, only the deprecated execCommand.
      field.current?.select()
      setState(document.execCommand('copy') ? 'copied' : 'manual')
    }
  }
  return (
    <Dialog
      title={'Innloggingen til ' + name}
      unsaved={!state && 'Innloggingen er ikke kopiert, og passordet vises bare her.'}
      onClose={onClose}
    >
      <p>
        Send adressen, brukernavnet og passordet til {name}. Passordet vises bare nå.
      </p>
      {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && (
        <p className="banner warn">
          <span>
            Adressen virker bare på denne maskinen. Bytt den ut med adressen de andre skal bruke, for eksempel
            http://homeassistant.local:3000.
          </span>
        </p>
      )}
      <textarea
        ref={field}
        className="login-text"
        readOnly
        rows={7}
        aria-label={'Innloggingen til ' + name}
        value={text}
        onFocus={(event) => event.currentTarget.select()}
      />
      <p className={state === 'manual' ? 'field-hint' : 'sr-only'} role="status">
        {state === 'copied' && 'Kopiert til utklippstavlen.'}
        {state === 'manual' && 'Kunne ikke kopiere. Teksten er markert, så du kan kopiere den selv.'}
      </p>
      <div className="row end">
        {state && (
          <Button variant="secondary" onClick={onClose}>
            Lukk
          </Button>
        )}
        <Button data-autofocus onClick={() => void copy()}>
          {state === 'copied' ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          {state === 'copied' ? 'Kopiert' : 'Kopier innloggingen'}
        </Button>
      </div>
    </Dialog>
  )
}

interface Settings {
  name: string
  startDate: string
  endDate: string
  // A new JPEG, or null to remove the picture. Absent keeps it.
  photo?: string | null
}

function TestSettings({ p }: { p: TestPageProps }) {
  const { test } = p
  // Only the fields the leader has touched, so the rest keeps following the saved test.
  const [draft, setDraft] = useState<Partial<Settings>>({})
  const now: Settings = {
    name: test.name,
    startDate: test.startDate,
    endDate: test.endDate,
    photo: test.photoId ? undefined : null,
  }
  const changed = (Object.keys(draft) as (keyof Settings)[]).some((key) => draft[key] !== now[key])
  useUnsaved(changed && 'Innstillingene er ikke lagret.')
  const { busy, error, run } = useRequest()
  // The switches save at once, like the picks under Bruser, and leave what is typed above alone.
  const toggling = useRequest()
  const [deleting, setDeleting] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const values: Settings = { ...now, photo: undefined, ...draft }
  const set = (patch: Partial<Settings>) => setDraft({ ...draft, ...patch })
  const picture =
    values.photo === undefined ? test.photoId && photoUrl(test.id, test.photoId) : values.photo

  async function pick(input: HTMLInputElement) {
    const chosen = input.files?.[0]
    input.value = ''
    if (!chosen) return
    setPhotoError('')
    try {
      set({ photo: await readPhoto(chosen) })
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : 'Kunne ikke lese bildet. Prøv igjen.')
    }
  }
  const dates = test.entries.map((entry) => entry.date).sort()
  const day = (date: string) => dateLabel(date, { day: 'numeric', month: 'long' })
  const doors =
    values.startDate && values.endDate && values.startDate <= values.endDate ? doorCount(values) : 0

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      await post('tests/' + encodeURIComponent(test.id), { ...values, name: values.name.trim(), reveal: test.reveal })
      await p.reload()
      setDraft({})
      p.notify('Innstillingene er lagret.')
    })
  }

  function toggle(setting: { reveal: Reveal } | { singleTen: boolean } | { christmasScore: boolean }, message: string) {
    const { name, startDate, endDate } = test
    void toggling.run(async () => {
      await post('tests/' + encodeURIComponent(test.id), { name, startDate, endDate, ...setting })
      await p.reload()
      p.notify(message)
    })
  }

  return (
    <section className="setup-panel" aria-labelledby="setup-test">
      <h2 id="setup-test">Innstillinger</h2>
      <form className="card stack" onSubmit={submit}>
        <Field label="Navn">
          <input
            required
            maxLength={160}
            autoComplete="off"
            enterKeyHint="done"
            value={values.name}
            onChange={(event) => set({ name: event.currentTarget.value })}
          />
        </Field>
        <div className="cols-2">
          <Field label="Første dag">
            <input
              type="date"
              required
              value={values.startDate}
              onChange={(event) => {
                const startDate = event.currentTarget.value
                set(startDate > values.endDate ? { startDate, endDate: startDate } : { startDate })
              }}
            />
          </Field>
          <Field label="Siste dag">
            <input
              type="date"
              required
              min={values.startDate}
              value={values.endDate}
              onChange={(event) => set({ endDate: event.currentTarget.value })}
            />
          </Field>
        </div>
        <p className="field-hint">
          {(doors ? count(doors, 'luke', 'luker') + ', én per dag. ' : '') +
            (dates.length
              ? `Alle brusene må få plass. De ligger fra ${day(dates[0])} til ${day(dates[dates.length - 1])}.`
              : '')}
        </p>
        <div className="field">
          <span className="field-label">Bilde av kalenderen</span>
          <p className="field-hint">Vises i listen over kalendere.</p>
          <div className="row">
            {picture && <img className="setup-photo" src={picture} alt="" />}
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => void pick(event.currentTarget)}
            />
            <Button variant="secondary" onClick={() => file.current?.click()}>
              <ImagePlus size={18} aria-hidden="true" />
              {picture ? 'Bytt bilde' : 'Velg bilde'}
            </Button>
            {picture && (
              <Button variant="quiet" onClick={() => set({ photo: null })}>
                Fjern bildet
              </Button>
            )}
          </div>
          <ErrorNote>{photoError}</ErrorNote>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <div className="row">
          <Button type="submit" disabled={!changed} busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
          {changed && (
            <Button variant="quiet" disabled={busy} onClick={() => setDraft({})}>
              Forkast endringene
            </Button>
          )}
        </div>
      </form>
      <div className="card stack">
        <p className="field-hint">Disse valgene lagres med en gang.</p>
        <label className="choice">
          <input
            type="checkbox"
            checked={test.reveal !== 'hidden'}
            disabled={toggling.busy}
            onChange={(event) =>
              event.currentTarget.checked
                ? toggle({ reveal: 'peek' }, 'Deltakerne kan tjuvtitte.')
                : toggle({ reveal: 'hidden' }, 'Deltakerne kan ikke tjuvtitte.')
            }
          />
          <span>
            <b>La deltakerne tjuvtitte</b>
            <small>
              {test.reveal === 'open'
                ? 'Denne kalenderen er helt åpen. Deltakerne ser alle brusene uten å åpne lukene.'
                : 'De kan åpne en luke før dagen kommer. Ellers er brusen hemmelig til da.'}
            </small>
          </span>
        </label>
        <label className="choice">
          <input
            type="checkbox"
            checked={test.christmasScore !== false}
            disabled={toggling.busy || test.scores.length > 0}
            onChange={(event) =>
              event.currentTarget.checked
                ? toggle({ christmasScore: true }, 'Brusene får julescore.')
                : toggle({ christmasScore: false }, 'Brusene får ikke julescore.')
            }
          />
          <span>
            <b>Gi julescore</b>
            <small>
              {test.scores.length ? 'Kan ikke endres etter at noen har gitt poeng.' : christmasHint}
            </small>
          </span>
        </label>
        <label className="choice">
          <input
            type="checkbox"
            checked={!!test.singleTen}
            disabled={toggling.busy}
            onChange={(event) =>
              event.currentTarget.checked
                ? toggle({ singleTen: true }, 'Hver deltaker kan gi én tier per kategori.')
                : toggle({ singleTen: false }, 'Deltakerne kan gi så mange tiere de vil.')
            }
          />
          <span>
            <b>Bare én tier per kategori</b>
            <small>
              Hver deltaker kan gi{' '}
              {listed.format(
                criteriaOf(test).map(([, label], i) => (i ? 'én for ' : 'én tier for ') + label.toLowerCase()),
              )}
              . Tiere som alt er gitt, blir stående.
            </small>
          </span>
        </label>
        <ErrorNote>{toggling.error}</ErrorNote>
        <div className="row">
          <a className="button secondary" href={links.preview(test.id)}>
            <Eye size={18} aria-hidden="true" />
            Vis som deltaker
          </a>
        </div>
      </div>
      <Log p={p} />
      <div className="card danger-zone">
        <div className="setting-row">
          <div className="stack tight">
            <h3>
              <TriangleAlert size={20} aria-hidden="true" />
              Slett kalenderen
            </h3>
            <p className="muted">
              Sletter lukene, deltakerne og poengene for godt. Brusene og kontoene blir igjen.
            </p>
          </div>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            <Trash2 size={18} aria-hidden="true" />
            Slett kalenderen
          </Button>
        </div>
      </div>
      {deleting && <DeleteCalendar p={p} onClose={() => setDeleting(false)} />}
    </section>
  )
}

function DeleteCalendar({ p, onClose }: { p: TestPageProps; onClose: () => void }) {
  const { test } = p
  const { busy, error, seen, remove } = useRemoval(test.scores.length, p.reload)
  const [typed, setTyped] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const lost = [
    test.entries.length > 0 && 'lukene med ' + count(test.entries.length, 'brus', 'bruser'),
    test.participants.length > 0 && count(test.participants.length, 'deltaker', 'deltakere'),
    !!test.photoId && 'bildet av kalenderen',
    'aktiviteten',
    seen > 0 && 'notatene',
    seen > 0 && 'poengene fra ' + count(seen, 'smaking', 'smakinger'),
  ].filter((part) => part !== false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (seen && !sameText(typed, test.name)) {
      setMismatch(true)
      event.currentTarget.querySelector('input')?.focus()
      return
    }
    remove('tests/' + encodeURIComponent(test.id), {}, () => {
      // Away before the calendar is gone from the list, or the app would say that it cannot find it.
      p.go(links.home, true)
      p.notify(test.name + ' er slettet.')
      return p.reload()
    })
  }

  return (
    <Dialog title={`Slette ${test.name}?`} onClose={() => !busy && onClose()}>
      <p>
        Dette slettes for godt: {listed.format(lost)}. Det kan ikke angres.
      </p>
      <p>
        Brusene og bildene av dem kan brukes i andre kalendere, og kontoene blir igjen. Home Assistant får
        ikke lenger noe fra denne kalenderen.
      </p>
      {p.state.user?.role === 'admin' && (
        <p>
          Vil du ta vare på den?{' '}
          <a className="link" href={links.admin('database')}>
            Last ned kalenderne først
          </a>
        </p>
      )}
      <form className="stack" onSubmit={submit}>
        {seen > 0 && (
          <Field
            label={`Skriv ${test.name} for å bekrefte`}
            error={mismatch ? `Navnet stemmer ikke. Skriv ${test.name}.` : undefined}
          >
            <input
              data-autofocus
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="done"
              spellCheck={false}
              value={typed}
              onChange={(event) => {
                setTyped(event.currentTarget.value)
                setMismatch(false)
              }}
            />
          </Field>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="row end">
          <Button variant="secondary" data-autofocus={!seen || undefined} disabled={busy} onClick={onClose}>
            Avbryt
          </Button>
          <Button type="submit" variant="danger" busy={busy && 'Sletter …'}>
            Slett kalenderen
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function Log({ p }: { p: TestPageProps }) {
  const { test } = p
  const [all, setAll] = useState(false)
  const lines = [...test.activity].sort((a, b) => b.at.localeCompare(a.at))
  // ponytail: a line has only text, so its author is the participant or account whose name starts it,
  // longest name first. Store the author's id on Activity if names ever start lines by coincidence.
  const people = [
    ...test.participants.map((person) => ({ name: person.name, userId: person.userId })),
    ...p.state.users.map((user) => ({ name: user.name, userId: user.id })),
  ].sort((a, b) => b.name.length - a.name.length)
  const author = (text: string) => people.find((who) => text.startsWith(who.name + ' '))
  return (
    <Fold title="Aktivitet" className="setup-log">
      {lines.length ? (
        <ol>
          {(all ? lines : lines.slice(0, 10)).map((line) => {
            const who = author(line.text)
            return (
              <li key={line.id}>
                {who && <Avatar name={who.name} userId={who.userId} />}
                <time dateTime={line.at}>
                  {dateLabel(line.at, { dateStyle: 'medium', timeStyle: 'short' })}
                </time>
                <span>{line.text}</span>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="muted">Her kommer poeng, nye bruser og endringer i kalenderen.</p>
      )}
      {lines.length > 10 && (
        <Button variant="secondary" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Vis de 10 siste' : `Vis alle ${lines.length}`}
        </Button>
      )}
    </Fold>
  )
}

const nextSteps = {
  bruser: { text: 'Nå mangler bare brusene.', label: 'Legg inn brus', href: (id: string) => links.setup(id) },
  deltakere: {
    text: 'Hvem skal være med og smake?',
    label: 'Legg til deltakere',
    href: (id: string) => links.setup(id, 'deltakere'),
  },
  luker: { text: 'Bruser og deltakere er lagt inn.', label: 'Se lukene', href: links.test },
}

export default function Setup(p: TestPageProps) {
  const { test } = p
  const tab = p.route.tab ?? 'bruser'
  const step = nextStep(test, tab)
  const next = step && nextSteps[step]
  return (
    <div className="medium stack">
      <SubTabs
        label="Oppsett"
        current={tab}
        items={[
          { key: 'bruser', label: 'Bruser', href: links.setup(test.id) },
          { key: 'deltakere', label: 'Deltakere', href: links.setup(test.id, 'deltakere') },
          { key: 'test', label: 'Innstillinger', href: links.setup(test.id, 'test') },
        ]}
      />
      {next && (
        <p className="banner">
          <span>{next.text}</span>
          <a className="link" href={next.href(test.id)}>
            {next.label}
          </a>
        </p>
      )}
      {tab === 'bruser' ? (
        <Sodas p={p} />
      ) : tab === 'deltakere' ? (
        <People p={p} />
      ) : (
        <TestSettings p={p} />
      )}
    </div>
  )
}
