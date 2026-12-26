import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Copy, KeyRound, TriangleAlert } from 'lucide-react'
import type { TokenAccess } from '../../shared/types'
import { post } from '../api'
import { dateLabel } from '../format'
import { testStatus } from '../model'
import type { PageProps } from '../model'
import { Button, ErrorNote, Field, Fold, useRequest } from '../ui'
import './account.css'

const guide = 'https://github.com/cskogstrand/julebrus-test/blob/main/docs/home-assistant.md'

// The same example as in docs/home-assistant.md. Address and key stay in the user's secrets.yaml.
const configuration = `rest:
  - resource: !secret julebrus_test_url
    headers:
      Authorization: !secret julebrus_authorization
    scan_interval: 60
    sensor:
      - name: "Julebrus foreløpig vinner"
        unique_id: julebrus_test_vinner
        value_template: >-
          {% set ledere = value_json.winners %}
          {% if ledere | length == 0 %}Ingen vurderinger
          {% elif ledere | length == 1 %}{{ ledere[0].name }}
          {% else %}Delt førsteplass ({{ ledere | length }}){% endif %}
        json_attributes: [winners]
      - name: "Julebrus i dag"
        unique_id: julebrus_test_i_dag
        value_template: >-
          {{ value_json.calendar | selectattr('date', 'eq', now().date().isoformat()) | list | length }}
        json_attributes: [calendar]
`

// A read-only value with a copy button. Without clipboard access the text is selected for manual copying.
function CopyField({
  label,
  value,
  hint,
  autoFocus,
  lines,
}: {
  label: ReactNode
  value: string
  hint?: ReactNode
  autoFocus?: boolean
  // Text over several lines, shown at this height.
  lines?: number
}) {
  const id = useId()
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const Control = lines ? 'textarea' : 'input'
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
        <Control
          ref={input}
          id={id}
          className={lines ? 'code' : undefined}
          rows={lines}
          wrap={lines ? 'off' : undefined}
          readOnly
          value={value}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={hint ? id + '-hint' : undefined}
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
      {hint && (
        <p className="field-hint" id={id + '-hint'}>
          {hint}
        </p>
      )}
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

interface NewKey {
  id: string
  name: string
  token: string
}

export function HomeAssistant({ p }: { p: PageProps }) {
  const [chosen, setChosen] = useState('')
  const [name, setName] = useState('')
  // The new key lives only here: it cannot be fetched again once this page is left.
  const [created, setCreated] = useState<NewKey | null>(null)
  const creating = useRequest()
  const test =
    p.tests.find((t) => t.id === chosen) ??
    p.tests.find((t) => testStatus(t, p.today) === 'running') ??
    p.tests[0]

  const create = (label: string, level: TokenAccess) =>
    creating.run(async () => {
      const result = await post<{ id: string; token?: string }>('tokens', {
        name: label,
        access: level,
      })
      if (!result.token) throw new Error('Serveren returnerte ingen API-nøkkel. Prøv igjen.')
      setCreated({ id: result.id, name: label, token: result.token })
      setName('')
      await p.reload()
      p.notify('API-nøkkelen «' + label + '» er opprettet.')
    })

  if (!test)
    return <p className="card">Lag en kalender først. Så kan du vise den i Home Assistant.</p>

  const address = location.origin + '/api/v1/tests/' + test.id
  return (
    <section className="stack" aria-labelledby="admin-ha">
      <h2 id="admin-ha" className="sr-only">
        Home Assistant
      </h2>
      <div className="card stack">
        <div className="stack tight">
          <h3>Vis kalenderen i Home Assistant</h3>
          <p className="muted">
            Legg til integrasjonen Remote Calendar i Home Assistant, og lim inn adressen. Brukernavnet
            er <b>ha</b>, og passordet er en API-nøkkel.
          </p>
        </div>
        {p.tests.length > 1 && (
          <Field label="Kalender">
            <select value={test.id} onChange={(event) => setChosen(event.currentTarget.value)}>
              {p.tests.map((t) => (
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
          value={address + '/calendar.ics'}
          hint="Når Home Assistant appen på en annen adresse, bytter du ut den første delen."
        />
        {created ? (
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
              hint="Nøkkelen vises bare denne ene gangen."
            />
          </div>
        ) : (
          <div className="row">
            <Button
              busy={creating.busy && 'Lager nøkkel …'}
              onClick={() => void create('Home Assistant', 'participant')}
            >
              <KeyRound size={18} aria-hidden="true" />
              Lag nøkkel
            </Button>
          </div>
        )}
        <ErrorNote>{creating.error}</ErrorNote>
      </div>

      {p.state.tokens.length > 0 && (
        <div className="card stack">
          <h3>Nøklene dine</h3>
          <KeyList p={p} onRevoked={(id) => created?.id === id && setCreated(null)} />
        </div>
      )}

      <Fold title="Sensorer">
        <p className="muted">
          Viser stillingen og dagens brus. Lim inn i de to filene, og start Home Assistant på nytt. Flere sensorer og bilder står i{' '}
          <a className="link" href={guide} target="_blank" rel="noreferrer">
            veiledningen
          </a>
          .
        </p>
        <CopyField
          key={address + created?.id}
          label="secrets.yaml"
          lines={2}
          value={`julebrus_test_url: "${address}"\njulebrus_authorization: "Bearer ${created?.token ?? 'SETT_INN_NØKKEL'}"\n`}
          hint={created ? undefined : 'Bytt ut SETT_INN_NØKKEL med API-nøkkelen.'}
        />
        <CopyField label="configuration.yaml" lines={8} value={configuration} />
      </Fold>

      <Fold title="Nøkkel med full tilgang">
        <p className="muted">
          En vanlig nøkkel ser bare det deltakerne ser. Med full tilgang ser den også bruser i lukkede
          luker.
        </p>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault()
            void create(name.trim(), 'full')
          }}
        >
          <Field label="Navn på nøkkelen">
            <input
              required
              maxLength={80}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <Button type="submit" variant="secondary" busy={creating.busy && 'Lager nøkkel …'}>
            Lag nøkkel
          </Button>
        </form>
      </Fold>
    </section>
  )
}
