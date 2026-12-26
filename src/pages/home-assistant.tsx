import { useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Check, Copy, KeyRound, TriangleAlert } from 'lucide-react'
import type { TokenAccess } from '../../shared/types'
import { post } from '../api'
import { dateLabel } from '../format'
import { testStatus } from '../model'
import type { PageProps } from '../model'
import { Button, ErrorNote, Field, useRequest } from '../ui'
import './account.css'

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

const accessLabels: Record<TokenAccess, string> = {
  participant: 'Deltakervisning',
  full: 'Full tilgang',
}

// The viewer's own active keys, each with a way to end it.
export function KeyList({ p, onRevoked }: { p: PageProps; onRevoked?: (id: string) => void }) {
  const [confirmId, setConfirmId] = useState('')
  const asked = useRef('')
  const revoking = useRequest()

  const revoke = (item: { id: string; name: string }) =>
    revoking.run(async () => {
      await post('tokens/' + encodeURIComponent(item.id) + '/revoke')
      onRevoked?.(item.id)
      setConfirmId('')
      await p.reload()
      p.notify('API-nøkkelen «' + item.name + '» er slettet.')
    })

  return (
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
              aria-label={'Slette «' + item.name + '»?'}
            >
              <span className="small">Nøkkelen slutter å virke med en gang.</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirmId('')}>
                Avbryt
              </Button>
              <Button
                variant="danger"
                busy={revoking.busy && 'Sletter …'}
                onClick={() => void revoke(item)}
              >
                Slett nøkkelen
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              // Focus comes back here when the confirmation is called off.
              autoFocus={asked.current === item.id}
              aria-label={'Slett «' + item.name + '»'}
              onClick={() => {
                asked.current = item.id
                revoking.setError('')
                setConfirmId(item.id)
              }}
            >
              Slett
            </Button>
          )}
          {confirmId === item.id && <ErrorNote>{revoking.error}</ErrorNote>}
        </li>
      ))}
    </ul>
  )
}

export function ApiKeys({ p }: { p: PageProps }) {
  const [name, setName] = useState('')
  const [access, setAccess] = useState<TokenAccess>('participant')
  // The new key lives only here: it cannot be fetched again once this page is left.
  const [created, setCreated] = useState<{ id: string; name: string; token: string } | null>(null)
  const creating = useRequest()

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
          <KeyList p={p} onRevoked={(id) => created?.id === id && setCreated(null)} />
        </div>
      ) : (
        <p className="muted small">Du har ingen aktive nøkler.</p>
      )}
    </section>
  )
}

export function HomeAssistant({ tests, today }: Pick<PageProps, 'tests' | 'today'>) {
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
