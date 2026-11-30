import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { CircleAlert, Database, Download, Trash2, Upload, Users } from 'lucide-react'
import './admin.css'

const clearPhrase = 'TØM DATABASE'
const maxFileSize = 32 * 1024 * 1024

type Operation = 'export' | 'import' | 'clear'

interface AdminProps {
  onUsers: () => void
  onRefresh: (message?: string) => Promise<void>
}

export function Admin({ onUsers, onRefresh }: AdminProps) {
  const [working, setWorking] = useState<Operation | null>(null)
  const locked = useRef(false)
  const [file, setFile] = useState<File | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const clearButton = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [active, setActive] = useState<Operation | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  async function check(response: Response) {
    if (response.ok) return
    if (response.status === 401 || response.status === 403) {
      await onRefresh(
        response.status === 401
          ? 'Økten har utløpt. Logg inn på nytt.'
          : 'Administratortilgang kreves.',
      )
    }
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || 'Handlingen kunne ikke fullføres. Prøv igjen.')
  }

  function closeConfirmation() {
    setConfirming(false)
    setConfirmation('')
    requestAnimationFrame(() => clearButton.current?.focus())
  }

  async function perform(action: Operation) {
    if (locked.current) return
    locked.current = true
    setWorking(action)
    setActive(action)
    setError('')
    setStatus('')
    try {
      if (action === 'export') {
        const response = await fetch('/api/admin/export', { cache: 'no-store' })
        await check(response)
        const url = URL.createObjectURL(await response.blob())
        const link = document.createElement('a')
        link.href = url
        link.download = 'brusklubben-' + new Date().toISOString().slice(0, 10) + '.json'
        document.body.appendChild(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
        setStatus('JSON-eksporten er klar for nedlasting.')
      } else if (action === 'import' && file) {
        if (file.size > maxFileSize) throw new Error('Velg en JSON-fil på maksimalt 32 MiB.')
        const response = await fetch('/api/admin/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: file,
        })
        await check(response)
        const result: { importedTests: number; skippedTests: number } = await response.json()
        setFile(null)
        if (picker.current) picker.current.value = ''
        await onRefresh()
        const imported =
          result.importedTests + (result.importedTests === 1 ? ' ny test' : ' nye tester')
        const skipped =
          result.skippedTests + (result.skippedTests === 1 ? ' uendret test.' : ' uendrede tester.')
        setStatus('Import fullført med ' + imported + ' og ' + skipped)
      } else if (action === 'clear' && confirmation === clearPhrase) {
        const response = await fetch('/api/admin/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmation }),
        })
        await check(response)
        const result: { setupRequired: boolean } = await response.json()
        closeConfirmation()
        setFile(null)
        if (picker.current) picker.current.value = ''
        if (result.setupRequired)
          await onRefresh('Databasen er tømt. Sett opp den første administratorkontoen på nytt.')
        else {
          await onRefresh()
          setStatus('Databasen er tømt.')
        }
      }
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? 'Fikk ikke kontakt med serveren. Sjekk tilkoblingen og prøv igjen.'
          : cause instanceof Error
            ? cause.message
            : 'Handlingen kunne ikke fullføres.',
      )
    } finally {
      locked.current = false
      setWorking(null)
    }
  }

  function clear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (confirmation === clearPhrase) void perform('clear')
  }

  function feedback(section: Operation) {
    return (
      <>
        <p role="status" aria-atomic="true" className="admin-feedback">
          {active === section && status}
        </p>
        {active === section && error && (
          <p role="alert" className="admin-alert">
            <CircleAlert size={18} />
            {error}
          </p>
        )}
      </>
    )
  }

  return (
    <div className="admin-page">
      <section className="panel settings">
        <div className="panel-head">
          <h2>
            <Users />
            Brukerkontoer
          </h2>
        </div>
        <div className="settings-row">
          <p>Opprett kontoer for deltakere og administratorer.</p>
          <button className="button secondary" disabled={!!working} onClick={onUsers}>
            Administrer brukere
          </button>
        </div>
      </section>
      <section className="panel settings">
        <div className="panel-head">
          <h2>
            <Database />
            Eksport og import
          </h2>
        </div>
        <div className="settings-row">
          <div>
            <strong>Eksporter smaksdata</strong>
            <small>
              Last ned tester med deltakere, kalender, poeng og logg. Filen inneholder brukernavn
              for å koble deltakere ved import. Passord og API-nøkler er utelatt.
            </small>
          </div>
          <button
            type="button"
            className="button secondary"
            disabled={!!working}
            onClick={() => void perform('export')}
          >
            <Download size={16} />
            {working === 'export' ? 'Eksporterer …' : 'Last ned JSON'}
          </button>
        </div>
        {feedback('export')}
        <div className="settings-row admin-import">
          <div>
            <label htmlFor="admin-backup">Importer JSON-fil</label>
            <small id="admin-file-hint">
              Velg en eksport fra Brusklubben på opptil 32 MiB. Deltakere kobles til kontoer med
              samme brukernavn. De øvrige blir gjester. Identiske tester hoppes over.
            </small>
            <input
              id="admin-backup"
              type="file"
              accept=".json,application/json"
              ref={picker}
              disabled={!!working}
              aria-describedby="admin-file-hint"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null)
                setStatus('')
                setError('')
              }}
            />
          </div>
          <button
            type="button"
            className="button secondary"
            disabled={!!working || !file}
            onClick={() => void perform('import')}
          >
            <Upload size={16} />
            {working === 'import' ? 'Importerer …' : 'Importer fil'}
          </button>
        </div>
        {feedback('import')}
      </section>
      <section className="panel settings admin-danger">
        <div className="panel-head">
          <h2>
            <CircleAlert />
            Tøm database
          </h2>
        </div>
        <div className="settings-row">
          <p>
            Alle tester, poeng, brukerkontoer, API-nøkler og innlogginger slettes permanent. Du blir
            logget ut. Bruk serverens oppsettsnøkkel for å opprette en ny administrator.
          </p>
          {!confirming && (
            <button
              type="button"
              className="button secondary"
              ref={clearButton}
              disabled={!!working}
              onClick={() => {
                setError('')
                setStatus('')
                setConfirming(true)
              }}
            >
              <Trash2 size={16} />
              Tøm database
            </button>
          )}
        </div>
        {confirming && (
          <form
            onSubmit={clear}
            className="admin-confirm"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !working) closeConfirmation()
            }}
          >
            <label htmlFor="admin-clear-phrase">
              Skriv <b>{clearPhrase}</b> for å bekrefte tømming
            </label>
            <input
              id="admin-clear-phrase"
              value={confirmation}
              disabled={!!working}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <div>
              <button
                type="button"
                autoFocus
                className="button secondary"
                disabled={!!working}
                onClick={closeConfirmation}
              >
                Avbryt
              </button>
              <button
                type="submit"
                className="button"
                disabled={!!working || confirmation !== clearPhrase}
              >
                {working === 'clear' ? 'Tømmer …' : 'Bekreft tømming'}
              </button>
            </div>
          </form>
        )}
        {feedback('clear')}
      </section>
    </div>
  )
}
