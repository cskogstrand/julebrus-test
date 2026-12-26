import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  EllipsisVertical,
  RefreshCw,
  Search as SearchIcon,
  Settings2,
  Share,
  SunMoon,
  Trophy,
  Users,
  X,
} from 'lucide-react'
import type { AppState, Score, SodaOptions, TasteTest, User } from '../shared/types'
import { newestOnly, post } from './api'
import { appVersion } from './version'
import { dateLabel, osloToday, periodLabel } from './format'
import {
  canManage,
  defaultSodaOptions,
  doorNumber,
  isVisible,
  legacyHash,
  links,
  parseRoute,
  peek,
  ribbonCss,
  setAvatars,
  setPhotoState,
  setSodaOptions,
  testStatus,
  viewerParticipant,
  withFirstNames,
} from './model'
import type { PageProps, Route } from './model'
import { Avatar, Bottle, Button, Dialog } from './ui'
import Auth from './pages/Auth'
import Home from './pages/Home'
import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-700.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import './style.css'

// Loaded on demand, so a page that fails to load never takes the rest of the app with it.
const Calendar = lazy(() => import('./pages/Calendar'))
const Day = lazy(() => import('./pages/Day'))
const Results = lazy(() => import('./pages/Results'))
const People = lazy(() => import('./pages/People'))
const Setup = lazy(() => import('./pages/Setup'))
const Account = lazy(() => import('./pages/Account'))
const Admin = lazy(() => import('./pages/Admin'))
const Sodas = lazy(() => import('./pages/Sodas'))
const Overview = lazy(() => import('./pages/Overview'))

const initialState: AppState = {
  user: null,
  tests: [],
  users: [],
  tokens: [],
  setupRequired: false,
  options: defaultSodaOptions,
  products: [],
}

// Makes the lists current for every lookup in model.ts and writes one ribbon rule per listed colour.
function applySodaOptions(options: SodaOptions) {
  setSodaOptions(options)
  let style = document.getElementById('soda-ribbons')
  if (!style) {
    style = document.createElement('style')
    style.id = 'soda-ribbons'
    document.head.append(style)
  }
  const css = ribbonCss(options)
  if (style.textContent !== css) style.textContent = css
}

const titles: Record<Route['page'], string> = {
  entry: '',
  home: 'Kalendere',
  new: 'Ny kalender',
  login: 'Logg inn',
  account: 'Konto',
  admin: 'Admin',
  sodas: 'Bruser',
  calendar: 'Kalender',
  overview: 'Forside',
  day: 'Luke',
  results: 'Resultater',
  people: 'Deltakere',
  setup: 'Oppsett',
}

function backTo(from: Route | null) {
  if (!from || from.page === 'entry' || from.page === 'login' || from.page === 'day') return undefined
  const query = new URLSearchParams(from.query).toString()
  return { href: from.path + (query ? '?' + query : ''), label: titles[from.page] }
}

function readRoute() {
  const current = legacyHash(location.hash)
  if (current) history.replaceState(history.state, '', current)
  return parseRoute(location.hash)
}

// Safari 27 reloads the whole page on every hash navigation when the page comes over plain HTTP from the
// local network, which is how the Home Assistant app is reached. pushState is no navigation, so routes
// change with it and announce themselves with the hashchange the app already listens for.
function pushHash(hash: string) {
  if (hash === location.hash) return
  history.pushState(null, '', hash)
  dispatchEvent(new HashChangeEvent('hashchange'))
}
// Route links stay plain <a href="#/…"> for middle-click, copy and screen readers; a plain click goes
// through pushHash. Runs after React's handlers, so one that prevents the default still wins.
document.addEventListener('click', (event) => {
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#/"]')
  if (!link || link.target || event.defaultPrevented || event.button) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  pushHash(link.getAttribute('href')!)
})

// ---- Theme ----

type Theme = 'auto' | 'light' | 'dark'
const themeLabels: Record<Theme, string> = { auto: 'Auto', light: 'Lys', dark: 'Mørk' }

function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme
  return theme === 'light' || theme === 'dark' ? theme : 'auto'
}

// Also points the homescreen icon at the matching variant. Phones copy the icon when it is
// added, so it follows the theme at that moment and does not change afterwards.
function syncThemeColor() {
  const style = getComputedStyle(document.documentElement)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', style.getPropertyValue('--surface').trim())
  const dark = style.colorScheme === 'dark' ? '-dark' : ''
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', `/manifest${dark}.webmanifest`)
  document
    .querySelector('link[rel="apple-touch-icon"]')
    ?.setAttribute('href', `/apple-touch-icon${dark}.png`)
}

function applyTheme(theme: Theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  try {
    if (theme === 'auto') localStorage.removeItem('brusklubben.theme')
    else localStorage.setItem('brusklubben.theme', theme)
  } catch {
    /* Without storage the choice lasts until the page is closed. */
  }
  syncThemeColor()
}

function ThemeSwitch() {
  const [theme, setTheme] = useState(currentTheme)
  return (
    <fieldset className="menu-group">
      <legend>Utseende</legend>
      <div className="segmented">
        {(Object.keys(themeLabels) as Theme[]).map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="theme"
              checked={theme === value}
              onChange={() => {
                applyTheme(value)
                setTheme(value)
              }}
            />
            {themeLabels[value]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

// Chrome offers its own install prompt only on https or localhost. Elsewhere the menu item shows the manual steps.
let installPrompt: (Event & { prompt(): Promise<unknown> }) | null = null
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  installPrompt = event as typeof installPrompt
})
const installed =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

function InstallItem({ onManual }: { onManual: () => void }) {
  if (installed) return null
  return (
    <button
      type="button"
      className="menu-item"
      onClick={() => {
        if (!installPrompt) return onManual()
        void installPrompt.prompt()
        installPrompt = null
      }}
    >
      Legg til på hjemskjerm
    </button>
  )
}

function InstallDialog({ onClose }: { onClose: () => void }) {
  // iPadOS reports itself as a Mac; touch support tells them apart.
  const ios =
    /iPhone|iPad/.test(navigator.userAgent) ||
    (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  const android = /Android/.test(navigator.userAgent)
  return (
    <Dialog title="Legg til på hjemskjerm" onClose={onClose}>
      {!android && (
        <p>
          <strong>iPhone og iPad:</strong> Åpne siden i Safari, trykk på Del-knappen{' '}
          <Share size={16} aria-label="Del" /> og velg «Legg til på Hjem-skjerm».
        </p>
      )}
      {!ios && (
        <p>
          <strong>Android:</strong> Åpne siden i Chrome, trykk på menyen{' '}
          <EllipsisVertical size={16} aria-label="Meny" /> og velg «Legg til på startskjermen».
        </p>
      )}
      <div className="row end">
        <Button data-autofocus onClick={onClose}>
          Ok
        </Button>
      </div>
    </Dialog>
  )
}

// ---- Shell parts ----

function Menu({
  label,
  trigger,
  children,
}: {
  label: string
  trigger: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const close = () => setOpen(false)
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('hashchange', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('hashchange', close)
    }
  }, [open])
  return (
    <div
      className="menu"
      ref={root}
      // Close when keyboard focus leaves the menu; a null target (Safari clicks) is handled by pointerdown.
      onBlur={(event) => {
        const to = event.relatedTarget as Node | null
        if (to && !root.current?.contains(to)) setOpen(false)
      }}
    >
      <button
        type="button"
        className="menu-trigger"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && <div className="menu-panel">{children}</div>}
    </div>
  )
}

// The test's tabs: a strip under the bar from tablet width, the bottom bar on a phone. The test's name sits
// in the bar and leads to its front page.
function TestHeader({ test, route, manage }: { test: TasteTest; route: Route; manage: boolean }) {
  const tabs = [
    { page: 'calendar', href: links.test(test.id), label: 'Kalender', icon: CalendarDays },
    { page: 'results', href: links.results(test.id), label: 'Resultater', icon: Trophy },
    { page: 'people', href: links.people(test.id), label: 'Deltakere', icon: Users },
    ...(manage
      ? [{ page: 'setup', href: links.setup(test.id), label: 'Oppsett', icon: Settings2 }]
      : []),
  ]
  // The day page belongs to the calendar tab.
  const onDay = route.page === 'day'
  const current = tabs.find((tab) => tab.page === route.page)
  return (
    <div className="band">
      <div className="container">
        {/* The day and front pages have their own h1. */}
        {current && (
          <h1 className="sr-only">
            {current.label} · {test.name}
          </h1>
        )}
        <nav className="tabs" aria-label="Sider i kalenderen">
          {tabs.map((tab) => (
            <a
              key={tab.page}
              href={tab.href}
              aria-current={
                tab.page === route.page ? 'page' : onDay && tab.page === 'calendar' ? 'true' : undefined
              }
            >
              <tab.icon aria-hidden="true" />
              {tab.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  )
}

const fold = (text: string) => text.toLocaleLowerCase('nb').trim()

function Search({
  tests,
  user,
  today,
  onClose,
}: {
  tests: TasteTest[]
  user: User | null
  today: string
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const needle = fold(query)
  const hits = tests
    .flatMap((test) => {
      const manage = canManage(test, user)
      return [
        {
          key: test.id,
          calendar: true,
          name: test.name,
          sub: 'Kalender · ' + periodLabel(test, true),
          href: links.test(test.id),
          icon: <CalendarDays size={20} aria-hidden="true" />,
        },
        ...test.entries
          .filter((entry) => isVisible(test, entry, manage, today))
          .map((entry) => ({
            key: test.id + entry.id,
            calendar: false,
            name: entry.name,
            sub: `Luke ${doorNumber(test, entry.date)} · ${dateLabel(entry.date)} · ${test.name}`,
            href: links.day(test.id, entry.date),
            // The soda's own figure tells same-named sodas apart by colour and packaging.
            icon: <Bottle entry={entry} testId={test.id} size="s" />,
          })),
        ...test.participants.map((person) => ({
          key: test.id + person.id,
          calendar: false,
          name: person.name,
          sub: 'Deltaker · ' + test.name,
          href: links.people(test.id, person.id),
          icon: <Avatar name={person.name} userId={person.userId} />,
        })),
      ]
    })
    .filter((hit) => (needle ? fold(hit.name).includes(needle) : hit.calendar))
    .slice(0, 40)

  function arrows(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('input, a')]
    const next =
      stops[stops.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1)]
    if (!next) return
    event.preventDefault()
    next.focus()
  }

  return (
    <Dialog title="Søk" onClose={onClose} className="search">
      <div className="stack tight" onKeyDown={arrows}>
        <form
          className="search-field"
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            if (!hits[0]) return
            onClose()
            pushHash(hits[0].href)
          }}
        >
          <SearchIcon size={18} aria-hidden="true" />
          <input
            data-autofocus
            type="search"
            aria-label="Søk etter brus, kalendere og deltakere"
            placeholder="Søk etter brus, kalendere og deltakere"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // A search field eats the first Escape to clear itself; here one Escape closes.
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              onClose()
            }}
          />
        </form>
        <ul className="search-results">
          {hits.map((hit) => (
            <li key={hit.key}>
              <a href={hit.href} onClick={onClose}>
                {hit.icon}
                <span>
                  <b>{hit.name}</b>
                  <small>{hit.sub}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <p className="muted small" role="status">
          {needle && !hits.length && `Ingen treff på «${query.trim()}». Prøv et annet navn.`}
        </p>
      </div>
    </Dialog>
  )
}

function Loading() {
  return (
    <div className="stack" role="status">
      <span className="sr-only">Henter kalenderen …</span>
      <div className="skeleton title" />
      <div className="skeleton block" />
    </div>
  )
}

class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="banner error" role="alert">
        <CircleAlert size={18} aria-hidden="true" />
        <span>Siden kunne ikke vises. Last den inn på nytt.</span>
        <Button variant="secondary" compact onClick={() => location.reload()}>
          Last inn på nytt
        </Button>
      </div>
    )
  }
}

// The version the server now serves, or null when it can't be read.
async function servedVersion() {
  try {
    const response = await fetch('/version.json', { cache: 'no-store' })
    const json: { version?: unknown } = await response.json()
    return typeof json.version === 'string' ? json.version : null
  } catch {
    return null
  }
}

// ---- App ----

function App() {
  const [state, setState] = useState<AppState>(initialState)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [route, setRoute] = useState(readRoute)
  const [toast, setToast] = useState<{ id: number; text: string; error: boolean } | null>(null)
  const [search, setSearch] = useState(false)
  const [leave, setLeave] = useState<{ to: string; message: string } | null>(null)
  const [install, setInstall] = useState(false)
  const [update, setUpdate] = useState('')
  const [, setPeeks] = useState(0)

  const identity = useRef<string | null>(null)
  // What the stable callbacks below need from the latest render.
  const live = useRef({ route })
  live.current = { route }
  const guard = useRef<string | null>(null)
  // The page a door was opened from. Stepping between doors keeps it.
  const origin = useRef<Route | null>(null)
  // Our own numbering of history entries, to tell back from forward when a navigation is called off.
  const position = useRef(0)
  const reverting = useRef(false)

  const reload = useMemo(() => newestOnly(async (isNewest) => {
    try {
      const response = await fetch('/api/state', { cache: 'no-store' })
      if (!response.ok) throw new Error('state')
      const json: AppState = await response.json()
      if (!isNewest()) return
      const userId = json.user?.id ?? null
      if (identity.current !== userId) setSearch(false)
      identity.current = userId
      applySodaOptions(json.options)
      setAvatars(json.users)
      setPhotoState(json)
      // On screen before the caller goes on: a route change right after would otherwise render first,
      // without the calendar it leads to.
      flushSync(() => {
        setState(json)
        setReady(true)
        setError('')
      })
    } catch {
      if (isNewest())
        setError('Fikk ikke kontakt med serveren. Sjekk tilkoblingen og prøv igjen.')
    }
  }), [])

  const notify = useCallback((text: string, error = false) => {
    setToast({ id: Date.now(), text, error })
  }, [])

  const show = useCallback((next: Route) => {
    const from = live.current.route
    live.current.route = next
    if (next.page === 'day' && from.page !== 'day') origin.current = from
    setRoute(next)
    setSearch(false)
    setLeave(null)
    if (next.page !== from.page || next.testId !== from.testId) guard.current = null
    if (next.path !== from.path) {
      window.scrollTo(0, 0)
      document.getElementById('main')?.focus({ preventScroll: true })
    }
  }, [])

  const go = useCallback(
    (hash: string, replace = false) => {
      if (!replace) return pushHash(hash)
      history.replaceState(history.state, '', hash)
      show(readRoute())
    },
    [show],
  )

  const guardLeave = useCallback((message: string | null) => {
    guard.current = message
  }, [])

  const peekAt = useCallback((entryId: string) => {
    const { testId } = live.current.route
    if (!testId) return
    peek(testId, entryId)
    setPeeks((n) => n + 1)
  }, [])

  const saveScore = useCallback(
    async (score: Score & { previous?: Score | null }) => {
      const { route } = live.current
      if (!route.testId) throw new Error('Åpne en kalender for å gi poeng.')
      await post('tests/' + encodeURIComponent(route.testId) + '/scores', score)
      await reload()
    },
    [reload],
  )

  useEffect(() => {
    void reload()
    // Development has Vite's live updates instead. A failed check keeps a known update.
    const check = () => {
      if (import.meta.env.PROD)
        void servedVersion().then((v) => v && setUpdate(v === appVersion ? '' : v))
    }
    check()
    const refresh = () => {
      if (document.hidden) return
      void reload()
      check()
    }
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 60000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      clearInterval(timer)
    }
  }, [reload])

  // The server says when anyone saves, so every screen at the table updates at once.
  const userId = state.user?.id
  useEffect(() => {
    if (!userId) return
    const events = new EventSource('/api/events')
    events.onmessage = () => void reload()
    // Changes made while the stream was down (a phone asleep) arrive on reconnect.
    events.onopen = () => void reload()
    return () => events.close()
  }, [userId, reload])

  useEffect(() => {
    if (typeof history.state?.i !== 'number') history.replaceState({ i: 0 }, '')
    position.current = history.state.i
    const change = () => {
      const next = readRoute()
      const stored: unknown = history.state?.i
      const i = typeof stored === 'number' ? stored : position.current + 1
      if (stored !== i) history.replaceState({ i }, '')
      const steps = position.current - i
      if (reverting.current) {
        reverting.current = false
        return
      }
      const from = live.current.route
      if (guard.current && steps && (next.page !== from.page || next.testId !== from.testId)) {
        // Step back to the page with unsaved work and ask before leaving it.
        reverting.current = true
        setLeave({ to: location.hash, message: guard.current })
        history.go(steps)
        return
      }
      position.current = i
      show(next)
    }
    const unload = (event: BeforeUnloadEvent) => {
      if (guard.current) event.preventDefault()
    }
    // Development reloads the page after each code change. Asking first stalls the tab behind the browser's
    // dialog, one reload per change, so the reload goes ahead and unsaved work is lost.
    const devReload = () => {
      guard.current = null
    }
    import.meta.hot?.on('vite:beforeFullReload', devReload)
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault()
        setSearch(true)
      }
    }
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    syncThemeColor()
    window.addEventListener('hashchange', change)
    window.addEventListener('beforeunload', unload)
    window.addEventListener('keydown', shortcut)
    scheme.addEventListener('change', syncThemeColor)
    return () => {
      window.removeEventListener('hashchange', change)
      window.removeEventListener('beforeunload', unload)
      import.meta.hot?.off('vite:beforeFullReload', devReload)
      window.removeEventListener('keydown', shortcut)
      scheme.removeEventListener('change', syncThemeColor)
    }
  }, [show])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.error ? 8000 : 4500)
    return () => clearTimeout(timer)
  }, [toast])

  const today = osloToday()
  const user = state.user
  const named = useMemo(() => {
    const firstNames = new Map(state.users.map((u) => [u.id, u.firstName]))
    return state.tests.map((t) => withFirstNames(t, firstNames))
  }, [state.tests, state.users])
  const tests = user ? named : []
  const test = tests.find((t) => t.id === route.testId)
  const manage = !!test && canManage(test, user)
  const isAdmin = user?.role === 'admin'

  // Where this route may not stay: the entry rule, unknown calendars and pages the viewer has no access to.
  let redirect: string | null = null
  if (ready) {
    if (!user && route.page !== 'login') redirect = links.login
    else if (route.page === 'entry') {
      const running = tests.find((t) => testStatus(t, today) === 'running')
      redirect = running ? links.test(running.id) : links.home
    } else if (route.testId && !test) redirect = links.home
    else if (route.page === 'setup' && !manage) redirect = links.test(route.testId!)
    else if (route.page === 'admin' && !isAdmin) redirect = links.account
    else if (route.page === 'login' && user) redirect = '#/'
    else if (route.page === 'new' && !user) redirect = links.login
  }
  const lostCalendar = !!user && !!route.testId && !test
  useEffect(() => {
    if (!redirect) return
    if (lostCalendar) notify('Fant ikke kalenderen. Her er de du har tilgang til.', true)
    go(redirect, true)
  }, [redirect, lostCalendar, go, notify])

  const door = test && route.date ? ' ' + doorNumber(test, route.date) : ''
  const title = [titles[route.page] + door, test?.name, 'Brusklubben'].filter(Boolean).join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])

  async function logOut() {
    try {
      await post('logout')
      go(links.home)
      await reload()
      notify('Du er logget ut.')
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Kunne ikke logge ut. Prøv igjen.', true)
    }
  }

  const props: PageProps = {
    state,
    tests,
    me: test && viewerParticipant(test, user),
    canManage: manage,
    today,
    route,
    go,
    reload,
    notify,
    saveScore,
    peek: peekAt,
    guardLeave,
    back: backTo(origin.current),
  }

  function page() {
    if (redirect) return <Loading />
    switch (route.page) {
      case 'home':
      case 'new':
        return <Home {...props} />
      case 'login':
        return <Auth {...props} />
      case 'account':
        return <Account {...props} />
      case 'admin':
        return <Admin {...props} />
      case 'sodas':
        return <Sodas {...props} />
    }
    if (!test) return <Loading />
    const inTest = { ...props, test }
    switch (route.page) {
      case 'day':
        return <Day key={route.date} {...inTest} />
      case 'results':
        return <Results {...inTest} />
      case 'people':
        return <People {...inTest} />
      case 'setup':
        return <Setup {...inTest} />
      case 'overview':
        return <Overview {...inTest} />
    }
    return <Calendar {...inTest} />
  }

  const mac = /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <div className={test ? 'in-test' : undefined}>
      <a
        className="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Hopp til innhold
      </a>
      <header className="bar">
        <div className="container bar-inner">
          <a className="brand" href={links.home}>
            <img src="/kork.svg" alt="" width="30" height="30" />
            <span>Brusklubben</span>
          </a>
          {test && (
            <a
              className="bar-test"
              href={links.overview(test.id)}
              aria-current={route.page === 'overview' ? 'page' : undefined}
            >
              {test.name}
            </a>
          )}
          <a
            className="bar-link"
            href={links.home}
            aria-current={route.page === 'home' ? 'page' : undefined}
          >
            Kalendere
          </a>
          <a
            className="bar-link"
            href={links.sodas()}
            aria-current={route.page === 'sodas' ? 'page' : undefined}
          >
            Bruser
          </a>
          <button
            type="button"
            className="search-trigger"
            aria-label="Søk"
            onClick={() => setSearch(true)}
          >
            <SearchIcon size={18} aria-hidden="true" />
            <span>Søk</span>
            <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
          {user ? (
            <Menu
              label={'Konto: ' + user.name}
              trigger={
                <>
                  <Avatar name={user.name} userId={user.id} />
                  <span>{user.firstName || user.name}</span>
                  <ChevronDown className="chevron" size={16} aria-hidden="true" />
                </>
              }
            >
              <a className="menu-item mobile-only" href={links.home}>
                Kalendere
              </a>
              <a className="menu-item mobile-only" href={links.sodas()}>
                Bruser
              </a>
              <a className="menu-item" href={links.account}>
                Konto <small>@{user.username}</small>
              </a>
              {isAdmin && (
                <a className="menu-item" href={links.admin()}>
                  Admin
                </a>
              )}
              <ThemeSwitch />
              <InstallItem onManual={() => setInstall(true)} />
              <button type="button" className="menu-item" onClick={() => void logOut()}>
                Logg ut
              </button>
              <p className="menu-version">Versjon {appVersion}</p>
            </Menu>
          ) : (
            ready && (
              <>
                <Menu label="Utseende" trigger={<SunMoon size={20} aria-hidden="true" />}>
                  <a className="menu-item mobile-only" href={links.home}>
                    Kalendere
                  </a>
                  <a className="menu-item mobile-only" href={links.sodas()}>
                    Bruser
                  </a>
                  <ThemeSwitch />
                  <InstallItem onManual={() => setInstall(true)} />
                  <p className="menu-version">Versjon {appVersion}</p>
                </Menu>
                {route.page !== 'login' && (
                  <a className="button" href={links.login}>
                    {state.setupRequired ? 'Sett opp appen' : 'Logg inn'}
                  </a>
                )}
              </>
            )
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {test && (
          <TestHeader test={test} route={route} manage={manage} />
        )}
        <div className="container page">
          {update && (
            <div className="banner" role="status">
              <RefreshCw size={18} aria-hidden="true" />
              <span>Versjon {update} av appen er installert. Last inn på nytt for å oppdatere.</span>
              <Button variant="secondary" compact onClick={() => location.reload()}>
                Last inn på nytt
              </Button>
            </div>
          )}
          {error && (
            <div className="banner error" role="alert">
              <CircleAlert size={18} aria-hidden="true" />
              <span>{error}</span>
              <Button variant="secondary" compact onClick={() => void reload()}>
                Prøv igjen
              </Button>
            </div>
          )}
          {ready && route.page !== 'entry' ? (
            <PageBoundary key={route.page + (route.testId ?? '')}>
              <Suspense fallback={<Loading />}>{page()}</Suspense>
            </PageBoundary>
          ) : (
            <Loading />
          )}
        </div>
      </main>
      <div className="toast-region" role="status">
        {toast && (
          <div className="toast" key={toast.id}>
            {toast.error ? (
              <CircleAlert size={18} aria-hidden="true" />
            ) : (
              <CircleCheck size={18} aria-hidden="true" />
            )}
            <span>{toast.text}</span>
            <button type="button" aria-label="Lukk melding" onClick={() => setToast(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {search && (
        <Search tests={tests} user={user} today={today} onClose={() => setSearch(false)} />
      )}
      {install && <InstallDialog onClose={() => setInstall(false)} />}
      {leave && (
        <Dialog title="Forlate siden?" onClose={() => setLeave(null)}>
          <p>{leave.message}</p>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => setLeave(null)}>
              Bli her
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                guard.current = null
                setLeave(null)
                pushHash(leave.to)
              }}
            >
              Forlat uten å lagre
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
