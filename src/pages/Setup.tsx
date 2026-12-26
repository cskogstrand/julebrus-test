import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, ImagePlus } from 'lucide-react'
import { photoUrl } from '../../shared/photo'
import { readPhoto } from '../photo'
import type { Participant, Reveal } from '../../shared/types'
import { post } from '../api'
import { count, dateLabel } from '../format'
import { doorCount, links } from '../model'
import type { TestPageProps } from '../model'
import { Avatar, Button, Dialog, ErrorNote, Field, Fold, RevealField, SubTabs, useRequest } from '../ui'
import { useUnsaved } from '../unsaved'
import { Sodas } from './setup-sodas'
import './setup.css'

function People({ p }: { p: TestPageProps }) {
  const { test } = p
  const path = 'tests/' + encodeURIComponent(test.id) + '/participants'
  const [editing, setEditing] = useState<{ id: string; mode: 'name' | 'account' } | null>(null)
  const [removing, setRemoving] = useState<Participant | null>(null)
  const guestInput = useRef<HTMLInputElement>(null)
  // One request state per place an error can show: the two add forms, a row, the remove dialog.
  const guest = useRequest()
  const account = useRequest()
  const row = useRequest()
  const removal = useRequest()

  const accounts = p.state.users
  const available = accounts.filter(
    (user) => !test.participants.some((person) => person.userId === user.id),
  )
  const given = (person: Participant) =>
    test.scores.filter((score) => score.participantId === person.id).length

  function addGuest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('name')).trim()
    if (!name) return
    void guest.run(async () => {
      await post(path, { name })
      await p.reload()
      form.reset()
      p.notify(name + ' er lagt til.')
      guestInput.current?.focus()
    })
  }

  function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const userId = String(new FormData(form).get('userId'))
    if (!userId) return
    void account.run(async () => {
      await post(path, { userId })
      await p.reload()
      form.reset()
      p.notify(accounts.find((user) => user.id === userId)?.name + ' er lagt til.')
    })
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
    <section className="setup-panel setup-people" aria-labelledby="setup-people">
      <div>
        <h2 id="setup-people">Deltakere</h2>
        <p className="muted">
          Alle som skal gi poeng. En gjest deltar med bare navn. En konto lar personen gi poeng fra
          sin egen mobil.
        </p>
      </div>
      <ul className="card people-list">
        {test.participants.map((person) => {
          const user = accounts.find((other) => other.id === person.userId)
          const mode = editing?.id === person.id ? editing.mode : null
          const scores = given(person)
          return (
            <li key={person.id}>
              <Avatar name={person.name} userId={person.userId} />
              <div className="people-who">
                <b>{person.name}</b>
                <span className="muted small">
                  {person.userId === test.ownerId && 'Testleder · '}
                  {person.userId ? 'Konto' + (user?.username ? ' @' + user.username : '') : 'Gjest'}
                  {' · '}
                  {scores ? count(scores, 'vurdering', 'vurderinger') : 'Ingen vurderinger'}
                </span>
              </div>
              {!mode && (
                <div className="people-actions">
                  {!person.userId && (
                    <>
                      <Button
                        variant="quiet"
                        compact
                        aria-label={'Gi nytt navn: ' + person.name}
                        onClick={() => edit({ id: person.id, mode: 'name' })}
                      >
                        Gi nytt navn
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
                    onClick={() => {
                      removal.setError('')
                      setRemoving(person)
                    }}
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
                        defaultValue={person.name}
                        autoFocus
                      />
                    </Field>
                  ) : (
                    <Field
                      label={'Konto for ' + person.name}
                      hint="Deltakeren får kontoens navn, og poengene følger med. Koblingen kan ikke angres."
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
      <div className="card people-add">
        <h3>Legg til deltaker</h3>
        <form onSubmit={addGuest}>
          <Field label="Gjest (bare navn)" error={guest.error}>
            <input
              ref={guestInput}
              name="name"
              required
              maxLength={80}
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Navn"
            />
          </Field>
          <Button type="submit" variant="secondary" busy={guest.busy && 'Legger til …'}>
            Legg til gjest
          </Button>
        </form>
        <form onSubmit={addAccount}>
          <Field
            label="Person med konto"
            hint={
              available.length
                ? undefined
                : 'Alle kontoene er allerede med. En administrator kan opprette flere.'
            }
            error={account.error}
          >
            <select name="userId" required defaultValue="" disabled={!available.length}>
              <option value="" disabled>
                {available.length ? 'Velg konto' : 'Ingen ledige kontoer'}
              </option>
              {available.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {user.username ? ` (@${user.username})` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Button
            type="submit"
            variant="secondary"
            disabled={!available.length}
            busy={account.busy && 'Legger til …'}
          >
            Legg til konto
          </Button>
        </form>
      </div>
      {removing && (
        <Dialog title={`Fjerne ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p>
            {removing.name} tas ut av {test.name}. Deltakere som har gitt poeng, kan ikke fjernes.
          </p>
          <ErrorNote>{removal.error}</ErrorNote>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => setRemoving(null)}>
              Avbryt
            </Button>
            <Button
              variant="danger"
              busy={removal.busy && 'Fjerner …'}
              onClick={() =>
                void removal.run(async () => {
                  await post(path, { id: removing.id, remove: true })
                  await p.reload()
                  setRemoving(null)
                  p.notify(removing.name + ' er fjernet.')
                })
              }
            >
              Fjern deltakeren
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

interface Settings {
  name: string
  startDate: string
  endDate: string
  reveal: Reveal
  // A new JPEG, or null to remove the picture. Absent keeps it.
  photo?: string | null
}

function TestSettings({ p }: { p: TestPageProps }) {
  const { test } = p
  // Only the fields the leader has touched, so the rest keeps following the saved test.
  const [draft, setDraft] = useState<Partial<Settings>>({})
  const changed = Object.keys(draft).length > 0
  useUnsaved(changed && 'Innstillingene er ikke lagret.')
  const { busy, error, run } = useRequest()
  const [photoError, setPhotoError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const values: Settings = {
    name: test.name,
    startDate: test.startDate,
    endDate: test.endDate,
    reveal: test.reveal,
    ...draft,
  }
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
      await post('tests/' + encodeURIComponent(test.id), { ...values, name: values.name.trim() })
      await p.reload()
      setDraft({})
      p.notify('Kalenderen er oppdatert.')
    })
  }

  return (
    <section className="setup-panel setup-test" aria-labelledby="setup-test">
      <h2 id="setup-test">Innstillinger</h2>
      <form className="card stack" onSubmit={submit}>
        <Field label="Navn">
          <input
            required
            maxLength={160}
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
              ? `Perioden må dekke alle brusene: de ligger fra ${day(dates[0])} til ${day(dates[dates.length - 1])}.`
              : '')}
        </p>
        <RevealField value={values.reveal} onChange={(reveal) => set({ reveal })} />
        <div className="row">
          <a className="button secondary" href={links.preview(test.id)}>
            <Eye size={18} aria-hidden="true" />
            Vis som deltaker
          </a>
        </div>
        <div className="field">
          <span className="field-label">Bilde i toppen</span>
          <p className="field-hint">Vises til høyre i toppen av kalenderen og glir over i fargen.</p>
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
          <Button type="submit" busy={busy && 'Lagrer …'}>
            Lagre
          </Button>
          {changed && (
            <Button variant="quiet" disabled={busy} onClick={() => setDraft({})}>
              Angre
            </Button>
          )}
        </div>
      </form>
      <Log p={p} />
    </section>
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

export default function Setup(p: TestPageProps) {
  const { test } = p
  const tab = p.route.tab ?? 'bruser'
  return (
    <div className="stack">
      <SubTabs
        label="Oppsett"
        current={tab}
        items={[
          { key: 'bruser', label: 'Bruser', href: links.setup(test.id) },
          { key: 'deltakere', label: 'Deltakere', href: links.setup(test.id, 'deltakere') },
          { key: 'test', label: 'Innstillinger', href: links.setup(test.id, 'test') },
        ]}
      />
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
