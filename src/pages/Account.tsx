import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Check, Copy, KeyRound, LogOut, Pencil, TriangleAlert } from 'lucide-react'
import type { TokenAccess, User } from '../../shared/types'
import { post } from '../api'
import { count, dateLabel, periodLabel, points } from '../format'
import {
  average,
  canManage,
  links,
  statusLabel,
  testStatus,
  viewerParticipant,
  visibleEntries,
} from '../model'
import type { PageProps } from '../model'
import { Avatar, Button, ErrorNote, Field, useRequest } from '../ui'
import { PictureField } from './account-picture'
import './account.css'

const roleLabel = { admin: 'Administrator', user: 'Bruker' }

// A read-only value with a copy button. Without clipboard access the text is selected for manual copying.
function CopyField({
  label,
  value,
  hint,
  autoFocus,
}: {
  label: ReactNode
  value: string
  hint: ReactNode
  autoFocus?: boolean
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<'' | 'copied' | 'manual'>('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
    } catch {
      // navigator.clipboard only exists in secure contexts, not on http://<home-assistant>:3000.
      // ponytail: execCommand is deprecated, but it is the only copy that works over plain HTTP.
      input.current?.select()
      setState(document.execCommand('copy') ? 'copied' : 'manual')
    }
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="copy-row">
        <input
          ref={input}
          id={id}
          readOnly
          value={value}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={id + '-hint'}
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button variant="secondary" onClick={() => void copy()}>
          {state === 'copied' ? (
            <Check size={18} aria-hidden="true" />
          ) : (
            <Copy size={18} aria-hidden="true" />
          )}
          {state === 'copied' ? 'Kopiert' : 'Kopier'}
        </Button>
      </div>
      <p className="field-hint" id={id + '-hint'}>
        {hint}
      </p>
      <p className={state === 'manual' ? 'field-hint' : 'sr-only'} role="status">
        {state === 'copied' && 'Kopiert til utklippstavlen.'}
        {state === 'manual' &&
          'Kunne ikke kopiere automatisk. Teksten er markert: kopier den fra menyen på enheten.'}
      </p>
    </div>
  )
}

// Moves focus to the field an error is shown on.
function useInvalidFocus(error: unknown) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [error])
  return form
}

function ProfileForm({ p, user, onClose }: { p: PageProps; user: User; onClose: () => void }) {
  const [firstName, setFirstName] = useState(user.firstName)
  const [lastName, setLastName] = useState(user.lastName)
  const [username, setUsername] = useState(user.username)
  const [picture, setPicture] = useState<string | null>()
  const { busy, error, run } = useRequest()
  const usernameError = error.startsWith('Brukernavnet') ? error : undefined
  const form = useInvalidFocus(usernameError)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      await post('account', { firstName, lastName, username, ...(picture !== undefined && { avatar: picture }) })
      await p.reload()
      p.notify('Profilen er lagret.')
      onClose()
    })
  }

  return (
    <form className="stack" ref={form} onSubmit={save}>
      <h2 id="account-profile">Rediger profil</h2>
      <PictureField
        name={firstName.trim() || user.name}
        userId={user.id}
        picture={picture}
        onPicture={setPicture}
      />
      <div className="user-form">
        <Field label="Fornavn">
          <input
            required
            autoFocus
            maxLength={80}
            autoComplete="given-name"
            value={firstName}
            onChange={(event) => setFirstName(event.currentTarget.value)}
          />
        </Field>
        <Field label="Etternavn">
          <input
            maxLength={80}
            autoComplete="family-name"
            value={lastName}
            onChange={(event) => setLastName(event.currentTarget.value)}
          />
        </Field>
        <Field
          label="Brukernavn"
          hint="2–64 tegn: bokstaver, tall og tegnene . @ _ -"
          error={usernameError}
        >
          <input
            required
            minLength={2}
            maxLength={64}
            autoCapitalize="none"
            autoComplete="username"
            spellCheck={false}
            value={username}
            onChange={(event) => setUsername(event.currentTarget.value)}
          />
        </Field>
      </div>
      {!usernameError && <ErrorNote>{error}</ErrorNote>}
      <div className="row">
        <Button type="submit" busy={busy && 'Lagrer …'}>
          Lagre profil
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Avbryt
        </Button>
      </div>
    </form>
  )
}

function Profile({ p, user }: { p: PageProps; user: User }) {
  const [editing, setEditing] = useState(false)
  // Focus comes back to "Rediger profil" when the form closes.
  const edited = useRef(false)
  const { busy, error, run } = useRequest()
  const logOut = () =>
    run(async () => {
      await post('logout')
      p.go(links.home)
      await p.reload()
      p.notify('Du er logget ut.')
    })
  return (
    <section
      className="card stack"
      aria-label={editing ? undefined : 'Profil'}
      aria-labelledby={editing ? 'account-profile' : undefined}
    >
      {editing ? (
        <ProfileForm p={p} user={user} onClose={() => setEditing(false)} />
      ) : (
        <div className="profile">
          <Avatar name={user.name} userId={user.id} />
          <div className="profile-name">
            <div className="row">
              <h2>{user.name}</h2>
              <span className="chip">{roleLabel[user.role]}</span>
            </div>
            <p className="muted">@{user.username}</p>
          </div>
          <div className="row">
            <Button
              variant="secondary"
              autoFocus={edited.current}
              onClick={() => {
                edited.current = true
                setEditing(true)
              }}
            >
              <Pencil size={18} aria-hidden="true" />
              Rediger profil
            </Button>
            <Button variant="secondary" busy={busy && 'Logger ut …'} onClick={() => void logOut()}>
              <LogOut size={18} aria-hidden="true" />
              Logg ut
            </Button>
          </div>
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </section>
  )
}

const blankPassword = { current: '', next: '', repeat: '' }

function Password({ p, user }: { p: PageProps; user: User }) {
  const [draft, setDraft] = useState(blankPassword)
  const [mismatch, setMismatch] = useState(false)
  const { busy, error, run } = useRequest()
  const currentError = error.startsWith('Feil nåværende') ? error : undefined
  const nextError = error.startsWith('Passordet') ? error : undefined
  const form = useInvalidFocus(currentError || nextError || mismatch)
  const edit = (key: keyof typeof blankPassword) => (event: FormEvent<HTMLInputElement>) => {
    setDraft({ ...draft, [key]: event.currentTarget.value })
    setMismatch(false)
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.next !== draft.repeat) {
      setMismatch(true)
      return
    }
    void run(async () => {
      await post('account', { password: draft.next, currentPassword: draft.current })
      setDraft(blankPassword)
      await p.reload()
      p.notify('Passordet er byttet.')
    })
  }

  return (
    <section className="card stack" aria-labelledby="account-password">
      <div className="stack tight">
        <h2 id="account-password">Bytt passord</h2>
        <p className="muted">
          Med nytt passord blir du logget ut på de andre enhetene dine. API-nøklene virker som før.
        </p>
      </div>
      <form className="stack" ref={form} onSubmit={save}>
        {/* Tells password managers which login the new password belongs to. */}
        <input hidden readOnly autoComplete="username" value={user.username} />
        <div className="user-form password-form">
          <Field label="Nåværende passord" error={currentError}>
            <input
              type="password"
              required
              maxLength={256}
              autoComplete="current-password"
              value={draft.current}
              onChange={edit('current')}
            />
          </Field>
          <Field label="Nytt passord" hint="10–256 tegn." error={nextError}>
            <input
              type="password"
              required
              minLength={10}
              maxLength={256}
              autoComplete="new-password"
              value={draft.next}
              onChange={edit('next')}
            />
          </Field>
          <Field
            label="Gjenta nytt passord"
            error={mismatch ? 'Passordene er ikke like. Skriv det nye passordet en gang til.' : undefined}
          >
            <input
              type="password"
              required
              maxLength={256}
              autoComplete="new-password"
              value={draft.repeat}
              onChange={edit('repeat')}
            />
          </Field>
        </div>
        {!currentError && !nextError && <ErrorNote>{error}</ErrorNote>}
        <div className="row">
          <Button type="submit" busy={busy && 'Bytter …'}>
            Bytt passord
          </Button>
        </div>
      </form>
    </section>
  )
}

// Scores the viewer has given, per calendar. Sodas the viewer may not see yet are left out.
function Statistics({ p, user }: { p: PageProps; user: User }) {
  const rows = p.tests.flatMap((test) => {
    const me = viewerParticipant(test, user)
    if (!me) return []
    const visible = new Set(
      visibleEntries(test, canManage(test, user), p.today).map((entry) => entry.id),
    )
    const scores = test.scores.filter(
      (score) => score.participantId === me.id && visible.has(score.entryId),
    )
    return [{ test, me, scores }]
  })
  const all = rows.flatMap((row) => row.scores)
  const mine = average(all)
  const scored = rows.filter((row) => row.scores.length).length
  const summary = !rows.length
    ? 'Du er ikke deltaker i noen kalender ennå. Be testlederen legge deg til under Oppsett.'
    : mine == null
      ? 'Du har ikke gitt poeng ennå. Åpne dagens luke i en kalender for å begynne.'
      : `Du har gitt ${count(all.length, 'vurdering', 'vurderinger')} i ${count(scored, 'kalender', 'kalendere')}. Snittet ditt er ${points(mine)} poeng.`
  return (
    <section className="card stack" aria-labelledby="account-scores">
      <div className="stack tight">
        <h2 id="account-scores">Dine poeng</h2>
        <p className="muted">{summary}</p>
      </div>
      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="stat-table">
            <thead>
              <tr>
                <th scope="col">Kalender</th>
                <th scope="col" className="num">
                  Vurderinger
                </th>
                <th scope="col" className="num">
                  Snitt gitt
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ test, me, scores }) => {
                const given = average(scores)
                return (
                  <tr key={test.id}>
                    <td>
                      <a className="link" href={links.people(test.id, me.id)}>
                        {test.name}
                      </a>
                      <small>
                        {periodLabel(test, true)} · {statusLabel[testStatus(test, p.today)]}
                      </small>
                    </td>
                    <td className="num">{scores.length}</td>
                    <td className="num">{given == null ? '–' : points(given)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const accessLabels: Record<TokenAccess, string> = {
  participant: 'Deltakervisning',
  full: 'Full tilgang',
}

function ApiKeys({ p }: { p: PageProps }) {
  const [name, setName] = useState('')
  const [access, setAccess] = useState<TokenAccess>('participant')
  // The new key lives only here: it cannot be fetched again once this page is left.
  const [created, setCreated] = useState<{ id: string; name: string; token: string } | null>(null)
  const [confirmId, setConfirmId] = useState('')
  const asked = useRef('')
  const creating = useRequest()
  const revoking = useRequest()

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void creating.run(async () => {
      const label = name.trim()
      const result = await post<{ id: string; token?: string }>('tokens', { name: label, access })
      if (!result.token) throw new Error('Serveren returnerte ingen API-nøkkel. Prøv igjen.')
      setCreated({ id: result.id, name: label, token: result.token })
      setName('')
      await p.reload()
      p.notify('API-nøkkelen «' + label + '» er opprettet.')
    })
  }

  const revoke = (item: { id: string; name: string }) =>
    revoking.run(async () => {
      await post('tokens/' + encodeURIComponent(item.id) + '/revoke')
      if (created?.id === item.id) setCreated(null)
      setConfirmId('')
      await p.reload()
      p.notify('API-nøkkelen «' + item.name + '» er tilbakekalt.')
    })

  return (
    <section className="card stack" aria-labelledby="account-keys">
      <div className="stack tight">
        <h2 id="account-keys">API-nøkler</h2>
        <p className="muted">
          En nøkkel gir lesetilgang til kalenderne du kan se. Bruk den i Home Assistant eller
          familiedashboardet. Med deltakervisning ser nøkkelen bare det deltakerne ser, selv om du
          er testleder eller administrator.
        </p>
      </div>
      <form className="inline-form" onSubmit={create}>
        <Field label="Navn på ny nøkkel">
          <input
            required
            maxLength={80}
            autoComplete="off"
            placeholder="Home Assistant"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </Field>
        <Field label="Tilgang">
          <select
            value={access}
            onChange={(event) => setAccess(event.currentTarget.value as TokenAccess)}
          >
            <option value="participant">{accessLabels.participant}</option>
            <option value="full">{accessLabels.full}</option>
          </select>
        </Field>
        <Button type="submit" busy={creating.busy && 'Oppretter …'}>
          <KeyRound size={18} aria-hidden="true" />
          Opprett API-nøkkel
        </Button>
      </form>
      <ErrorNote>{creating.error}</ErrorNote>
      {created && (
        <div className="new-key">
          <CopyField
            key={created.id}
            autoFocus
            label={
              <>
                <TriangleAlert size={16} aria-hidden="true" />
                Kopier nøkkelen «{created.name}» nå
              </>
            }
            value={created.token}
            hint="Nøkkelen vises bare denne ene gangen. Du får ikke se den igjen når du forlater siden."
          />
        </div>
      )}
      {p.state.tokens.length > 0 ? (
        <div className="stack tight">
          <h3>Aktive nøkler</h3>
          <ul className="row-list key-list">
            {p.state.tokens.map((item) => (
              <li key={item.id}>
                <div>
                  <b>{item.name}</b>
                  <small>
                    {accessLabels[item.access]} · Opprettet{' '}
                    {dateLabel(item.createdAt, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </small>
                </div>
                {confirmId === item.id ? (
                  <div
                    className="row"
                    role="group"
                    aria-label={'Tilbakekalle «' + item.name + '»?'}
                  >
                    <span className="small">Nøkkelen slutter å virke med en gang.</span>
                    <Button variant="secondary" autoFocus onClick={() => setConfirmId('')}>
                      Avbryt
                    </Button>
                    <Button
                      variant="danger"
                      busy={revoking.busy && 'Tilbakekaller …'}
                      onClick={() => void revoke(item)}
                    >
                      Tilbakekall nøkkelen
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    // Focus comes back here when the confirmation is called off.
                    autoFocus={asked.current === item.id}
                    aria-label={'Tilbakekall «' + item.name + '»'}
                    onClick={() => {
                      asked.current = item.id
                      revoking.setError('')
                      setConfirmId(item.id)
                    }}
                  >
                    Tilbakekall
                  </Button>
                )}
                {confirmId === item.id && <ErrorNote>{revoking.error}</ErrorNote>}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="muted small">Du har ingen aktive nøkler.</p>
      )}
    </section>
  )
}

function HomeAssistant({ tests, today }: Pick<PageProps, 'tests' | 'today'>) {
  const [chosen, setChosen] = useState('')
  const test =
    tests.find((t) => t.id === chosen) ??
    tests.find((t) => testStatus(t, today) === 'running') ??
    tests[0]
  const address = location.origin + '/api/v1/tests/' + (test ? test.id : '<id>')
  return (
    <section className="card stack" aria-labelledby="account-ha">
      <div className="stack tight">
        <h2 id="account-ha">Home Assistant</h2>
        <p className="muted">
          Hent kalenderen, stillingen og vinnerne med{' '}
          <a
            className="link"
            href="https://www.home-assistant.io/integrations/rest/"
            target="_blank"
            rel="noreferrer"
          >
            REST-integrasjonen
          </a>
          . Send en API-nøkkel i headeren ved hvert kall.
        </p>
      </div>
      {tests.length > 1 && (
        <Field label="Kalender">
          <select value={test.id} onChange={(event) => setChosen(event.currentTarget.value)}>
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <CopyField
        key={address}
        label="Adresse"
        value={address}
        hint={
          test
            ? 'Bytt ut vertsnavnet hvis Home Assistant når appen på en annen adresse.'
            : 'Bytt ut <id> med ID-en til en kalender du er med i.'
        }
      />
      <CopyField
        label="Header"
        value="Authorization: Bearer <nøkkel>"
        hint="Bytt ut <nøkkel> med API-nøkkelen din."
      />
      <CopyField
        key={address + '.ics'}
        label="Kalenderfeed"
        value={address + '/calendar.ics'}
        hint="Legg den til med Remote Calendar. Skriv et vilkårlig brukernavn og API-nøkkelen som passord."
      />
    </section>
  )
}

export default function Account(p: PageProps) {
  const user = p.state.user
  if (!user)
    return (
      <div className="narrow stack">
        <h1>Konto</h1>
        <p className="muted">
          Logg inn for å se profilen din, poengene du har gitt og API-nøklene dine.
        </p>
        <div className="row">
          <a className="button" href={links.login}>
            {p.state.setupRequired ? 'Sett opp appen' : 'Logg inn'}
          </a>
        </div>
      </div>
    )
  return (
    <div className="medium stack loose settings">
      <h1>Konto</h1>
      <Profile p={p} user={user} />
      <Statistics p={p} user={user} />
      <Password p={p} user={user} />
      <ApiKeys p={p} />
      <HomeAssistant tests={p.tests} today={p.today} />
    </div>
  )
}
