import type { FormEvent } from 'react'
import { post } from '../api'
import { appVersion } from '../version'
import type { PageProps } from '../model'
import { Button, ErrorNote, Field, useRequest } from '../ui'

// Login, or creating the first administrator while the app has no accounts.
export default function Auth(p: PageProps) {
  const setup = p.state.setupRequired
  const { busy, error, run } = useRequest()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void run(async () => {
      await post(setup ? 'setup' : 'login', data)
      // The shell leaves this page as soon as the state has a user.
      await p.reload()
      p.notify(setup ? 'Kontoen er klar. Du er logget inn.' : 'Du er logget inn.')
    })
  }

  return (
    <div className="narrow stack">
      <h1>{setup ? 'Sett opp appen' : 'Logg inn'}</h1>
      {setup && (
        <p className="muted">Lag den første kontoen. Den kan styre alt i appen.</p>
      )}
      <form className="card stack" onSubmit={submit}>
        {setup && (
          <div className="cols-2">
            <Field label="Fornavn">
              <input name="firstName" required autoComplete="given-name" autoCapitalize="words" maxLength={80} />
            </Field>
            <Field label="Etternavn">
              <input name="lastName" autoComplete="family-name" autoCapitalize="words" maxLength={80} />
            </Field>
          </div>
        )}
        <Field label="Brukernavn">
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
          />
        </Field>
        <Field label="Passord" hint={setup ? 'Minst 10 tegn.' : undefined}>
          <input
            name="password"
            type="password"
            required
            minLength={setup ? 10 : undefined}
            maxLength={256}
            autoComplete={setup ? 'new-password' : 'current-password'}
            enterKeyHint={setup ? 'next' : 'go'}
          />
        </Field>
        {setup && (
          <Field
            label="Oppsettsnøkkel"
            hint="Du finner nøkkelen i loggen til appen, eller i JULEBRUS_SETUP_KEY hvis du har satt den selv."
          >
            <input name="setupKey" type="password" required autoComplete="off" enterKeyHint="go" />
          </Field>
        )}
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" busy={busy && (setup ? 'Lager kontoen …' : 'Logger inn …')}>
          {setup ? 'Lag kontoen' : 'Logg inn'}
        </Button>
      </form>
      {!setup && (
        <p className="muted">
          Glemt passordet, eller mangler du konto? Spør den som styrer appen.
        </p>
      )}
      <p className="muted small">Versjon {appVersion}</p>
    </div>
  )
}
