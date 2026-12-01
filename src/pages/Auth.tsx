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
      p.notify(setup ? 'Administratoren er opprettet. Du er logget inn.' : 'Du er logget inn.')
    })
  }

  return (
    <div className="narrow stack">
      <h1>{setup ? 'Sett opp appen' : 'Logg inn'}</h1>
      <p className="muted">
        {setup
          ? 'Appen har ingen kontoer ennå. Opprett den første administratoren.'
          : 'Logg inn for å gi poeng og se familiens kalendere.'}
      </p>
      <form className="card stack" onSubmit={submit}>
        {setup && (
          <div className="cols-2">
            <Field label="Fornavn">
              <input name="firstName" required autoComplete="given-name" maxLength={80} />
            </Field>
            <Field label="Etternavn">
              <input name="lastName" autoComplete="family-name" maxLength={80} />
            </Field>
          </div>
        )}
        <Field label="Brukernavn">
          <input
            name="username"
            required
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
            minLength={2}
            maxLength={64}
          />
        </Field>
        <Field label="Passord" hint={setup ? 'Bruk minst 10 tegn.' : undefined}>
          <input
            name="password"
            type="password"
            required
            minLength={setup ? 10 : undefined}
            maxLength={256}
            autoComplete={setup ? 'new-password' : 'current-password'}
          />
        </Field>
        {setup && (
          <Field
            label="Oppsettsnøkkel"
            hint="Nøkkelen står i serverens oppstartslogg eller i JULEBRUS_SETUP_KEY."
          >
            <input name="setupKey" type="password" required autoComplete="off" />
          </Field>
        )}
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" busy={busy && (setup ? 'Oppretter …' : 'Logger inn …')}>
          {setup ? 'Opprett administrator' : 'Logg inn'}
        </Button>
      </form>
      {!setup && <p className="muted small">Kontoer opprettes av en administrator.</p>}
      <p className="muted small">Versjon {appVersion}</p>
    </div>
  )
}
