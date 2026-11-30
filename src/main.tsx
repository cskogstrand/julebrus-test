import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  FlaskConical,
  FolderClosed,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react'
import type { AppState, Entry, Score, TasteTest } from '../shared/types'
import { Forms, type FormAction } from './Forms'
import { Dashboard, EntryDetails, ProfileChart, ResultTable } from './Dashboard'
import { Explore } from './Explore'
import { Admin } from './Admin'
import { exampleTest } from './example'
import { dateLabel, osloToday } from './format'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import './style.css'

const pages = {
  Oversikt: { icon: LayoutDashboard, slug: 'oversikt', title: 'Testoversikt' },
  Kalender: { icon: CalendarDays, slug: 'kalender', title: 'Smakskalender' },
  Resultater: { icon: ListOrdered, slug: 'resultater', title: 'Resultater' },
  Deltakere: { icon: Users, slug: 'deltakere', title: 'Deltakere' },
  Aktivitetslogg: { icon: Activity, slug: 'logg', title: 'Aktivitetslogg' },
  Tester: { icon: FolderClosed, slug: 'tester', title: 'Alle tester' },
  Innstillinger: { icon: Settings, slug: 'innstillinger', title: 'Innstillinger' },
  Administrasjon: { icon: Shield, slug: 'administrasjon', title: 'Administrasjon' },
} as const
type Page = keyof typeof pages
const allPages = Object.keys(pages) as Page[]
const initialState: AppState = {
  user: null,
  tests: [],
  users: [],
  tokens: [],
  setupRequired: false,
}

function readRoute() {
  const [, slug, id] = location.hash.slice(1).split('/')
  return { page: allPages.find((p) => pages[p].slug === slug) ?? ('Oversikt' as Page), id }
}
function nav(page: Page, id?: string) {
  location.hash = '/' + pages[page].slug + (id ? '/' + encodeURIComponent(id) : '')
}
function Dialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className={'dialog ' + (wide ? 'wide' : '')}
      ref={ref}
      aria-label={title}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="dialog-inside">
        <div className="dialog-heading">
          <strong>{title}</strong>
          <button className="icon-button" aria-label="Lukk" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function SearchBox({
  tests,
  onOpen,
  onTest,
  onPeople,
  onClose,
}: {
  tests: TasteTest[]
  onOpen: (testId: string, e: Entry) => void
  onTest: (id: string) => void
  onPeople: (id: string, personId: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const normalize = (s: string) => s.toLocaleLowerCase('nb').trim()
  const needle = normalize(query)
  const items = tests
    .flatMap((t) => [
      { key: 't' + t.id, name: t.name, sub: 'Test', icon: FolderClosed, go: () => onTest(t.id) },
      ...t.entries.map((e) => ({
        key: t.id + e.id,
        name: e.name,
        sub: t.name + ' · ' + dateLabel(e.date),
        icon: FlaskConical,
        go: () => onOpen(t.id, e),
      })),
      ...t.participants.map((p) => ({
        key: t.id + p.id,
        name: p.name,
        sub: 'Deltaker · ' + t.name,
        icon: Users,
        go: () => onPeople(t.id, p.id),
      })),
    ])
    .filter((item) => normalize(item.name).includes(needle))
  return (
    <Dialog title="Søk" onClose={onClose}>
      <label className="search-control">
        <Search />
        <input
          aria-label="Søk på tvers av tester"
          placeholder="Søk etter brus, tester og deltakere"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </label>
      <div className="search-results">
        {items.map((i) => (
          <button key={i.key} onClick={i.go}>
            <i.icon size={18} />
            <span>
              <strong>{i.name}</strong>
              <small>{i.sub}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
        {!items.length && <p className="empty">Ingen treff. Prøv et annet navn.</p>}
      </div>
    </Dialog>
  )
}

const demoStorageKey = 'brusklubben.demo.' + osloToday()
function readDemo(): Score[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(demoStorageKey) ?? '[]')
    return Array.isArray(saved)
      ? saved.filter(
          (s) =>
            s &&
            exampleTest.entries.some((e) => e.id === s.entryId) &&
            exampleTest.participants.some((p) => p.id === s.participantId) &&
            [s.taste, s.texture, s.christmas].every(
              (n) => Number.isFinite(n) && n >= 0 && n <= 10,
            ) &&
            typeof s.positive === 'string' &&
            typeof s.negative === 'string',
        )
      : []
  } catch {
    return []
  }
}
function mergeScores(base: Score[], extra: Score[]) {
  return [
    ...base.filter(
      (b) => !extra.some((s) => s.entryId === b.entryId && s.participantId === b.participantId),
    ),
    ...extra,
  ]
}
function App() {
  const [state, setState] = useState<AppState>(initialState)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [route, setRoute] = useState(readRoute)
  const [action, setAction] = useState<FormAction | null>(null)
  const [detail, setDetail] = useState<{ testId: string; entryId: string } | null>(null)
  const [formEntry, setFormEntry] = useState<Entry>()
  const [search, setSearch] = useState(false)
  const [selectedPersonId, setSelectedPersonId] = useState<string>()
  const [drawer, setDrawer] = useState(false)
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)
  const [localScores, setLocalScores] = useState<Score[]>(readDemo)
  const [exampleActivity, setExampleActivity] = useState<TasteTest['activity']>([])
  const generation = useRef(0)
  const identity = useRef<string | null>(null)
  const reload = useCallback(async () => {
    const v = ++generation.current
    try {
      const res = await fetch('/api/state', { cache: 'no-store' })
      if (!res.ok) throw new Error('state')
      const json: AppState = await res.json()
      if (v === generation.current) {
        const userId = json.user?.id ?? null
        if (identity.current !== userId) {
          setAction(null)
          setDetail(null)
          setSearch(false)
          setFormEntry(undefined)
        }
        identity.current = userId
        setState(json)
        setReady(true)
        setError('')
      }
    } catch {
      if (v === generation.current)
        setError('Fikk ikke kontakt med serveren. Sjekk tilkoblingen og prøv igjen.')
    }
  }, [])
  useEffect(() => {
    void reload()
    const focus = () => {
      if (!document.hidden) void reload()
    }
    document.addEventListener('visibilitychange', focus)
    const timer = window.setInterval(focus, 60000)
    return () => {
      document.removeEventListener('visibilitychange', focus)
      clearInterval(timer)
    }
  }, [reload])
  useEffect(() => {
    const change = () => {
      setRoute(readRoute())
      setDrawer(false)
      setAction(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4500)
    return () => clearTimeout(timer)
  }, [notice])
  const demo: TasteTest = {
    ...exampleTest,
    scores: mergeScores(exampleTest.scores, localScores),
    activity: [...exampleActivity, ...exampleTest.activity],
  }
  const tests = state.user ? state.tests : [demo]
  const today = osloToday()
  const test =
    tests.find((t) => t.id === route.id) ??
    tests.find((t) => t.startDate <= today && t.endDate >= today) ??
    tests[0]
  const isAdmin = state.user?.role === 'admin'
  const page = route.page === 'Administrasjon' && !isAdmin ? 'Innstillinger' : route.page
  const canEdit =
    !!state.user && !!test && (test.ownerId === state.user.id || state.user.role === 'admin')
  const demoUser = {
    id: exampleTest.ownerId,
    name: exampleTest.participants[0].name,
    username: 'demo',
    role: 'user' as const,
  }
  const activeDetailTest = tests.find((t) => t.id === detail?.testId)
  const activeEntry = activeDetailTest?.entries.find((e) => e.id === detail?.entryId)
  function go(p: Page, id = test?.id) {
    nav(p, id)
    setDrawer(false)
    setSearch(false)
    setDetail(null)
    setSelectedPersonId(undefined)
  }
  function openForm(a: FormAction, entry?: Entry) {
    setDrawer(false)
    setDetail(null)
    setSearch(false)
    setFormEntry(entry)
    if (!state.user && a !== 'score' && a !== 'login' && a !== 'setup')
      setAction(state.setupRequired ? 'setup' : 'login')
    else setAction(a)
  }
  function openEntry(e: Entry, id = test?.id) {
    if (id) {
      setSearch(false)
      setDetail({ testId: id, entryId: e.id })
    }
  }
  async function saved(message: string, id?: string) {
    if (state.user || action !== 'score') await reload()
    if (id) go('Oversikt', id)
    setNotice(message)
  }
  async function mutate(path: string, done: (data: { id?: string }) => void) {
    if (pending) return
    setPending(true)
    try {
      const r = await fetch('/api/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Handlingen mislyktes.')
      await reload()
      done(data)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Handlingen mislyktes.')
    } finally {
      setPending(false)
    }
  }
  function importArchive() {
    void mutate('tests/import-2025', (r) => {
      go('Oversikt', r.id)
      setNotice('2025-arkivet er importert.')
    })
  }
  function saveDemo(score: Score) {
    const merged = mergeScores(localScores, [score])
    setLocalScores(merged)
    try {
      localStorage.setItem(demoStorageKey, JSON.stringify(merged))
    } catch {
      /* Private browsing can disable local storage. */
    }
    const person = exampleTest.participants.find((p) => p.id === score.participantId)?.name
    const soda = exampleTest.entries.find((e) => e.id === score.entryId)?.name
    setExampleActivity((prev) => [
      {
        id: String(Date.now()),
        at: new Date().toISOString(),
        text: person + ' ga poeng til ' + soda + '.',
      },
      ...prev,
    ])
  }
  const pageLink = (p: Page) => {
    const Icon = pages[p].icon
    return (
      <a
        key={p}
        href={'#/' + pages[p].slug + (test ? '/' + test.id : '')}
        className={'nav-link ' + (p === page ? 'active' : '')}
        aria-current={p === page ? 'page' : undefined}
        onClick={() => setDrawer(false)}
      >
        <Icon />
        {p === 'Kalender' ? 'Smakskalender' : p === 'Tester' ? 'Alle tester' : p}
      </a>
    )
  }
  function sidebar() {
    return (
      <>
        <a className="brand" href="#/oversikt" onClick={() => setDrawer(false)}>
          <img src="/kork.svg" alt="" width="38" height="38" />
          Brusklubben
        </a>
        <nav aria-label="Hovedmeny">
          <div className="nav-group">{allPages.slice(0, 5).map(pageLink)}</div>
          <div className="nav-group secondary-nav">
            {allPages
              .slice(5)
              .filter((item) => item !== 'Administrasjon' || isAdmin)
              .map(pageLink)}
          </div>
        </nav>
        <div className="side-bottom">
          {state.user ? (
            <>
              <span className="avatar">{state.user.name.slice(0, 1).toUpperCase()}</span>
              <div>
                <strong>{state.user.name}</strong>
                <small>{state.user.role === 'admin' ? 'Administrator' : 'Bruker'}</small>
              </div>
              <button
                className="icon-button"
                aria-label="Logg ut"
                onClick={() =>
                  void mutate('logout', () => {
                    go('Oversikt')
                    setNotice('Du er logget ut.')
                  })
                }
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <>
              <span className="avatar">
                <FlaskConical size={18} />
              </span>
              <div>
                <strong>Eksempelvisning</strong>
                <small>Lokale prøvepoeng</small>
              </div>
            </>
          )}
        </div>
      </>
    )
  }
  return (
    <div className="shell">
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Hopp til innhold
      </a>
      <aside className="sidebar">{sidebar()}</aside>
      <div className="body">
        <header className="topbar">
          <a className="mobile-brand" href="#/oversikt">
            <img src="/kork.svg" width="29" height="29" alt="" />
            Brusklubben
          </a>
          <div className="test-picker">
            {test ? (
              <>
                <FolderClosed size={16} />
                <select
                  aria-label="Velg aktiv test"
                  value={test.id}
                  onChange={(e) => go(page, e.target.value)}
                >
                  {tests.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="picker-chevron" size={14} />
                {ready && !state.user && <span className="sample-label">Eksempeltest</span>}
              </>
            ) : (
              <span>Smakerommet</span>
            )}
          </div>
          <div className="bar-actions">
            <button
              className="global-search"
              onClick={() => setSearch(true)}
              aria-label="Søk i appen"
            >
              <Search size={16} />
              <span>Søk</span>
              <kbd>⌘ K</kbd>
            </button>
            {ready && !state.user && (
              <button
                className="signin"
                onClick={() => openForm(state.setupRequired ? 'setup' : 'login')}
              >
                <LogIn size={15} />
                {state.setupRequired ? 'Sett opp appen' : 'Logg inn'}
              </button>
            )}
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {error && (
            <div className="error-banner" role="alert">
              <CircleAlert size={17} />
              {error}
              <button onClick={() => void reload()}>Prøv igjen</button>
            </div>
          )}
          {!ready ? (
            <p className="empty" role="status">
              {error ? 'Venter på kontakt med serveren.' : 'Henter smakingene …'}
            </p>
          ) : (
            <>
              <div className="page-head">
                <div>
                  <h1>{pages[page].title}</h1>
                  <p>
                    {page === 'Oversikt'
                      ? dateLabel(today, {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })
                      : page === 'Tester'
                        ? 'Testene du har tilgang til'
                        : page === 'Innstillinger'
                          ? 'Konto og integrasjoner'
                          : page === 'Administrasjon'
                            ? 'Brukere og database'
                            : test?.name}
                  </p>
                </div>
                {(canEdit || !state.user) && page === 'Oversikt' && (
                  <button className="button secondary" onClick={() => openForm('entry')}>
                    <Plus size={17} />
                    Legg til brus
                  </button>
                )}
              </div>
              {page === 'Administrasjon' && isAdmin ? (
                <Admin
                  onUsers={() => openForm('users')}
                  onRefresh={async (message) => {
                    await reload()
                    if (message) setNotice(message)
                  }}
                />
              ) : page === 'Innstillinger' ? (
                <div className="panel settings">
                  <div className="panel-head">
                    <h2>
                      <Settings />
                      Konto og tilgang
                    </h2>
                  </div>
                  {!state.user ? (
                    <>
                      <p>Logg inn for å administrere egne tester og API-nøkler.</p>
                      <button
                        className="button"
                        onClick={() => openForm(state.setupRequired ? 'setup' : 'login')}
                      >
                        {state.setupRequired ? 'Opprett administrator' : 'Logg inn'}
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="settings-row">
                        <div>
                          <strong>{state.user.name}</strong>
                          <small>
                            @{state.user.username} ·{' '}
                            {state.user.role === 'admin' ? 'Administrator' : 'Bruker'}
                          </small>
                        </div>
                        <button
                          className="button secondary"
                          onClick={() => void mutate('logout', () => go('Oversikt'))}
                        >
                          Logg ut
                        </button>
                      </div>
                      <div className="settings-row">
                        <div>
                          <strong>Home Assistant og API</strong>
                          <small>Lesenøkler til tester, kalender og resultatliste.</small>
                        </div>
                        <button className="button secondary" onClick={() => openForm('tokens')}>
                          <KeyRound size={16} />
                          API-nøkler
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : page === 'Tester' ||
                (test && ['Kalender', 'Deltakere', 'Aktivitetslogg'].includes(page)) ? (
                <Explore
                  page={page as 'Tester' | 'Kalender' | 'Deltakere' | 'Aktivitetslogg'}
                  state={state}
                  tests={tests}
                  test={test}
                  onAction={openForm}
                  onTest={(id) => go('Oversikt', id)}
                  onEntry={openEntry}
                  onImport={importArchive}
                  selectedPersonId={selectedPersonId}
                />
              ) : !test ? (
                <section className="panel empty-welcome">
                  <img src="/kork.svg" width="50" height="50" alt="" />
                  <h2>Klar for første smaking?</h2>
                  <p>Opprett en test, velg datoene og legg til første brus.</p>
                  <button className="button" onClick={() => openForm('test')}>
                    <Plus size={16} />
                    Opprett test
                  </button>
                  {state.user?.role === 'admin' && (
                    <button className="text-action" disabled={pending} onClick={importArchive}>
                      Importer testen fra 2025
                    </button>
                  )}
                </section>
              ) : page === 'Resultater' ? (
                <div className="result-view">
                  <ResultTable full test={test} onEntry={openEntry} />
                  <ProfileChart test={test} />
                </div>
              ) : (
                <Dashboard
                  test={test}
                  canEdit={canEdit}
                  onEntry={openEntry}
                  onScore={(e) => openForm('score', e)}
                  onNav={go}
                  onAdd={() => openForm('entry')}
                />
              )}
            </>
          )}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Mobilmeny">
        {(['Oversikt', 'Kalender', 'Resultater'] as const).map((p) => {
          const Icon = pages[p].icon
          return (
            <button key={p} className={page === p ? 'selected' : ''} onClick={() => go(p)}>
              <Icon />
              {p}
            </button>
          )
        })}
        <button
          aria-expanded={drawer}
          className={!['Oversikt', 'Kalender', 'Resultater'].includes(page) ? 'selected' : ''}
          onClick={() => setDrawer(true)}
        >
          <Menu />
          Mer
        </button>
      </nav>
      {drawer && (
        <Dialog title="Meny" onClose={() => setDrawer(false)}>
          <div className="drawer">{sidebar()}</div>
        </Dialog>
      )}
      {search && (
        <SearchBox
          tests={tests}
          onOpen={(id, e) => {
            go('Kalender', id)
            openEntry(e, id)
          }}
          onTest={(id) => go('Oversikt', id)}
          onPeople={(id, personId) => {
            go('Deltakere', id)
            setSelectedPersonId(personId)
          }}
          onClose={() => setSearch(false)}
        />
      )}
      {activeEntry && activeDetailTest && (
        <Dialog title="Smaking" onClose={() => setDetail(null)} wide>
          <EntryDetails
            entry={activeEntry}
            test={activeDetailTest}
            state={state}
            onScore={() => openForm('score', activeEntry)}
            onEdit={() => openForm('edit-entry', activeEntry)}
          />
        </Dialog>
      )}
      {action && (
        <Forms
          action={action}
          state={!state.user && action === 'score' ? { ...state, user: demoUser } : state}
          test={test}
          entry={formEntry}
          onClose={() => setAction(null)}
          onSaved={saved}
          onDemoScore={!state.user && action === 'score' ? saveDemo : undefined}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
          <button aria-label="Lukk melding" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
