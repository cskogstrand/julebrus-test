import { useState } from 'react'
import type { ComponentProps, FormEvent } from 'react'
import { post } from '../api'
import type { PageProps } from '../model'
import { Bottle, Button, DoorTab, ErrorNote, Field, useRequest } from '../ui'
import { useInvalidFocus } from './invalid-focus'
import { suggestUsername } from './setup-data'
import './auth.css'

// A corner of a calendar: three doors opened, the next still closed. Decoration only, with no soda named.
function Doors() {
  return (
    <div className="auth-doors" aria-hidden="true">
      <span className="cell" data-pastel="mint">
        <DoorTab n={1} />
        <Bottle entry={{ color: 'Rød', container: 'Glassflaske' }} />
      </span>
      <span className="cell" data-pastel="sky">
        <DoorTab n={2} />
        <Bottle entry={{ color: 'Brun', container: 'Aluboks' }} />
      </span>
      <span className="cell" data-pastel="butter">
        <DoorTab n={3} />
        <Bottle entry={{ color: 'Lilla', container: 'Plastflaske' }} />
      </span>
      <span className="cell closed">4</span>
    </div>
  )
}

// The test leader hands out generated passwords, and seeing one makes it easier to type on a phone.
function PasswordInput(props: ComponentProps<'input'>) {
  const [shown, setShown] = useState(false)
  return (
    <span className="auth-password">
      <input
        {...props}
        type={shown ? 'text' : 'password'}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <button type="button" onClick={() => setShown(!shown)}>
        {shown ? 'Skjul' : 'Vis'}
        <span className="sr-only"> passordet</span>
      </button>
    </span>
  )
}

// Login, or creating the first administrator while the app has no accounts.
export default function Auth(p: PageProps & { ended: boolean }) {
  const setup = p.state.setupRequired
  const { busy, error, run } = useRequest()
  const [firstName, setFirstName] = useState('')
  const [username, setUsername] = useState<string>()
  // A failed login does not say which field was wrong. The errors for a new account do.
  const on = (start: string) => (setup && error.startsWith(start) ? error : undefined)
  const keyError = on('Feil oppsettsnøkkel')
  const usernameError = on('Brukernavnet')
  const passwordError = on('Passordet')
  const fieldError = keyError || usernameError || passwordError
  const form = useInvalidFocus(fieldError)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void run(async () => {
      await post(setup ? 'setup' : 'login', data)
      // The shell leaves this page as soon as the state has a user.
      await p.reload()
      p.notify(setup ? 'Kontoen er klar. Nå lager du kalenderen.' : 'Du er logget inn.')
    })
  }

  return (
    <div className="auth">
      <div className="auth-intro">
        <Doors />
        <h1>{setup ? 'Velkommen til Brusklubben' : 'Logg inn i Brusklubben'}</h1>
        <p className="muted">
          {setup
            ? 'Hver dag åpner dere en luke, smaker en julebrus og gir poeng. Først trenger du en konto. Den styrer appen.'
            : 'Smak én julebrus om dagen, gi poeng og kår en vinner.'}
        </p>
      </div>
      <div className="stack">
        {p.ended && !setup && (
          <p className="banner" role="status">
            Du er logget ut. Logg inn, så fortsetter du der du var.
          </p>
        )}
        {/* Keyed: only the first account's username is controlled, so the browser fills in the login on its own. */}
        <form className="card stack" key={setup ? 'setup' : 'login'} ref={form} onSubmit={submit}>
          {setup && (
            <>
              <Field
                label="Oppsettsnøkkel"
                error={keyError}
                hint="Åpne Brusklubben i Home Assistant, velg fanen Logg og kopier nøkkelen etter «Oppsettsnøkkel for første administrator». Uten Home Assistant står den i terminalen, eller du har valgt den selv i JULEBRUS_SETUP_KEY."
              >
                {/* Plain text, so a password manager does not take the key for the password. */}
                <input
                  name="setupKey"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                />
              </Field>
              <div className="cols-2">
                <Field label="Fornavn">
                  <input
                    name="firstName"
                    required
                    autoComplete="given-name"
                    autoCapitalize="words"
                    maxLength={80}
                    value={firstName}
                    onChange={(event) => setFirstName(event.currentTarget.value)}
                  />
                </Field>
                <Field label="Etternavn">
                  <input name="lastName" autoComplete="family-name" autoCapitalize="words" maxLength={80} />
                </Field>
              </div>
            </>
          )}
          <Field label="Brukernavn" error={usernameError}>
            <input
              name="username"
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="username"
              enterKeyHint="next"
              minLength={2}
              maxLength={64}
              {...(setup && {
                value: username ?? suggestUsername(firstName, []),
                onChange: (event: FormEvent<HTMLInputElement>) => setUsername(event.currentTarget.value),
              })}
            />
          </Field>
          <Field label="Passord" hint={setup ? 'Minst 10 tegn.' : undefined} error={passwordError}>
            <PasswordInput
              name="password"
              required
              minLength={setup ? 10 : undefined}
              maxLength={256}
              autoComplete={setup ? 'new-password' : 'current-password'}
              enterKeyHint="go"
            />
          </Field>
          {!fieldError && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" busy={busy && (setup ? 'Lager kontoen …' : 'Logger inn …')}>
            {setup ? 'Lag kontoen' : 'Logg inn'}
          </Button>
        </form>
        {!setup && (
          <p className="muted">
            Mangler du konto, eller har du glemt passordet? Spør den som styrer appen hos dere.
          </p>
        )}
      </div>
    </div>
  )
}
