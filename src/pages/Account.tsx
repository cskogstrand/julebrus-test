import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil } from 'lucide-react'
import type { User } from '../../shared/types'
import { post } from '../api'
import { InstallButton, ThemeSwitch, installed } from '../appearance'
import { links } from '../model'
import type { PageProps } from '../model'
import { Avatar, Button, ErrorNote, Field, Fold, useRequest } from '../ui'
import { confirmDiscard, useUnsaved } from '../unsaved'
import { PictureField } from './account-picture'
import { KeyList } from './home-assistant'
import { useInvalidFocus } from './invalid-focus'
import './account.css'

function ProfileForm({ p, user, onClose }: { p: PageProps; user: User; onClose: () => void }) {
  const [firstName, setFirstName] = useState(user.firstName)
  const [lastName, setLastName] = useState(user.lastName)
  const [username, setUsername] = useState(user.username)
  const [picture, setPicture] = useState<string | null>()
  const { busy, error, run } = useRequest()
  const usernameError = error.startsWith('Brukernavnet') ? error : undefined
  const form = useInvalidFocus(usernameError)
  const unsaved =
    (firstName !== user.firstName ||
      lastName !== user.lastName ||
      username !== user.username ||
      picture !== undefined) &&
    'Endringene i kontoen er ikke lagret.'
  useUnsaved(unsaved)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      await post('account', { firstName, lastName, username, ...(picture !== undefined && { avatar: picture }) })
      await p.reload()
      p.notify('Endringene er lagret.')
      onClose()
    })
  }

  return (
    <form className="stack" ref={form} onSubmit={save}>
      <h2 id="account-profile">Endre konto</h2>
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
            autoCapitalize="words"
            value={firstName}
            onChange={(event) => setFirstName(event.currentTarget.value)}
          />
        </Field>
        <Field label="Etternavn">
          <input
            maxLength={80}
            autoComplete="family-name"
            autoCapitalize="words"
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
            autoCorrect="off"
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
          Lagre
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => confirmDiscard(unsaved, onClose)}>
          Avbryt
        </Button>
      </div>
    </form>
  )
}

function Profile({ p, user }: { p: PageProps; user: User }) {
  const [editing, setEditing] = useState(false)
  // Focus comes back to "Endre" when the form closes.
  const edited = useRef(false)
  return (
    <section
      className="card stack"
      aria-label={editing ? undefined : 'Kontoen din'}
      aria-labelledby={editing ? 'account-profile' : undefined}
    >
      {editing ? (
        <ProfileForm p={p} user={user} onClose={() => setEditing(false)} />
      ) : (
        <div className="profile">
          <Avatar name={user.name} userId={user.id} />
          <div className="profile-name">
            <h2>{user.name}</h2>
            <p className="muted">
              @{user.username}
              {user.role === 'admin' && ' · Administrator'}
            </p>
          </div>
          <Button
            variant="secondary"
            autoFocus={edited.current}
            aria-label="Endre konto"
            onClick={() => {
              edited.current = true
              setEditing(true)
            }}
          >
            <Pencil size={18} aria-hidden="true" />
            Endre
          </Button>
        </div>
      )}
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
  useUnsaved(Object.values(draft).some(Boolean) && 'Passordet er ikke byttet.')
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
    <Fold title="Bytt passord">
      <p className="muted">
        Du blir logget ut på de andre enhetene dine.
        {p.state.tokens.length > 0 && ' API-nøklene virker som før.'}
      </p>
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
          <Field label="Nytt passord" hint="Minst 10 tegn." error={nextError}>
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
    </Fold>
  )
}

export default function Account(p: PageProps) {
  const user = p.state.user
  if (!user)
    return (
      <div className="narrow stack">
        <h1>Konto</h1>
        <p className="muted">Logg inn for å se kontoen din.</p>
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
      <section className="card stack" aria-labelledby="account-look">
        <h2 id="account-look">Utseende</h2>
        <ThemeSwitch />
      </section>
      {!installed && (
        <section className="card stack" aria-labelledby="account-phone">
          <div>
            <h2 id="account-phone">På mobilen</h2>
            <p className="muted">Med Brusklubben på hjemskjermen åpner du dagens luke med ett trykk.</p>
          </div>
          <div className="row">
            <InstallButton />
          </div>
        </section>
      )}
      <Password p={p} user={user} />
      {/* New keys are made under Admin; keys from before that can still be ended here. */}
      {user.role !== 'admin' && p.state.tokens.length > 0 && (
        <section className="card stack" aria-labelledby="account-keys">
          <h2 id="account-keys">API-nøkler</h2>
          <KeyList p={p} />
        </section>
      )}
    </div>
  )
}
