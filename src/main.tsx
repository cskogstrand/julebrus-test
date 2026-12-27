import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ComponentType, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  CircleAlert,
  CircleCheck,
  CircleUserRound,
  CupSoda,
  Eye,
  GalleryVerticalEnd,
  RefreshCw,
  Search as SearchIcon,
  Settings2,
  ShieldCheck,
  SunMoon,
  Trophy,
  X,
} from 'lucide-react'
import type { AppState, SodaOptions, TasteTest, User } from '../shared/types'
import { ApiError, newestOnly, post } from './api'
import { confirmDiscard, discardUnsaved, forgetUnsaved, onAsk, unsavedMessage } from './unsaved'
import { forgetDrafts } from './pages/drafts'
import { appVersion } from './version'
import { dateLabel, osloToday, periodLabel } from './format'
import {
  afterLogin,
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
  startHash,
  viewerParticipant,
  withFirstNames,
} from './model'
import type { PageProps, Route } from './model'
import { direction, enterPage, launch } from './motion'
import type { Direction, Launch } from './motion'
import { InstallButton, ThemeSwitch, syncThemeColor } from './appearance'
import { Avatar, Bottle, Button, Dialog, cls, useExit } from './ui'
import Auth from './pages/Auth'
import Home from './pages/Home'
import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-700.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import './style.css'

// A page that can be fetched before it is opened. lazy() shows the skeleton for a moment even when the code is
// here, unless it gets its answer at once instead of from a promise.
function ahead<P>(load: () => Promise<{ default: ComponentType<P> }>) {
  type Page = Awaited<ReturnType<typeof load>>
  let page: Page | undefined
  const fetchPage = async () => (page = await load())
  const now = { then: (done: (page: Page) => void) => done(page!) } as unknown as Promise<Page>
  return [lazy(() => (page ? now : fetchPage())), fetchPage] as const
}

// Loaded on demand, so a page that fails to load never takes the rest of the app with it.
const [Calendar, loadCalendar] = ahead(() => import('./pages/Calendar'))
const [Day, loadDay] = ahead(() => import('./pages/Day'))
const [Results, loadResults] = ahead(() => import('./pages/Results'))
const People = lazy(() => import('./pages/People'))
const Setup = lazy(() => import('./pages/Setup'))
const Account = lazy(() => import('./pages/Account'))
const Admin = lazy(() => import('./pages/Admin'))
const Sodas = lazy(() => import('./pages/Sodas'))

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
  sodas: 'Alle bruser',
  calendar: 'Luker',
  day: 'Luke',
  results: 'Resultater',
  people: 'Deltaker',
  setup: 'Oppsett',
}

const previewNotes = {
  hidden: 'Slik ser deltakerne kalenderen. Kommende luker er hemmelige til dagen.',
  peek: 'Slik ser deltakerne kalenderen. Kommende luker er lukket, men de kan tjuvtitte.',
  open: 'Deltakerne ser hele kalenderen, akkurat som deg.',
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
// The soda in the link that was just followed, for its way to the page it leads to.
let followed: Element | null = null
// Route links stay plain <a href="#/…"> for middle-click, copy and screen readers; a plain click goes
// through pushHash. Runs after React's handlers, so one that prevents the default still wins.
document.addEventListener('click', (event) => {
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#/"]')
  if (!link || link.target || event.defaultPrevented || event.button) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  followed = link.querySelector('.bottle')
  pushHash(link.getAttribute('href')!)
  followed = null
})

// ---- Shell parts ----

function MenuPanel({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useExit(ref)
  return (
    <div className="menu-panel" ref={ref}>
      {children}
    </div>
  )
}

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
      {open && <MenuPanel>{children}</MenuPanel>}
    </div>
  )
}

function Toast({ text, error, onClose }: { text: string; error: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useExit(ref)
  const Icon = error ? CircleAlert : CircleCheck
  return (
    <div className="toast" ref={ref}>
      <Icon size={18} aria-hidden="true" />
      <span>{text}</span>
      <button type="button" aria-label="Lukk melding" onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

// One level's pages: the test's, or the ones for all calendars. `parent` is the tab a page without its own lies under.
function Tabs({
  label,
  className,
  tabs,
  page,
  parent,
}: {
  label: string
  className?: string
  tabs: { page: Route['page']; href: string; label: string; icon: ComponentType }[]
  page: Route['page']
  parent?: Route['page']
}) {
  return (
    <nav className={cls('tabs', className)} aria-label={label}>
      {tabs.map((tab) => (
        <a
          key={tab.page}
          href={tab.href}
          aria-current={tab.page === page ? 'page' : tab.page === parent ? 'true' : undefined}
        >
          <tab.icon aria-hidden="true" />
          {tab.label}
        </a>
      ))}
    </nav>
  )
}

// The bottom bar on a phone outside a calendar. From tablet width the same pages are in the top bar.
function SiteTabs({ route, isAdmin }: { route: Route; isAdmin: boolean }) {
  return (
    <Tabs
      label="Sider for alle kalendere"
      className="site-tabs"
      page={route.page}
      parent={route.page === 'new' ? 'home' : undefined}
      tabs={[
        { page: 'home', href: links.home, label: 'Kalendere', icon: GalleryVerticalEnd },
        { page: 'sodas', href: links.sodas(), label: 'Alle bruser', icon: CupSoda },
        { page: 'account', href: links.account, label: 'Konto', icon: CircleUserRound },
        ...(isAdmin
          ? [{ page: 'admin' as const, href: links.admin(), label: 'Admin', icon: ShieldCheck }]
          : []),
      ]}
    />
  )
}

// The test's tabs: a strip under the bar from tablet width, the bottom bar on a phone. The test's name sits
// in the bar and leads to its doors.
function TestHeader({ test, route, manage }: { test: TasteTest; route: Route; manage: boolean }) {
  const tabs = [
    { page: 'calendar' as const, href: links.test(test.id), label: 'Luker', icon: CalendarDays },
    { page: 'results' as const, href: links.results(test.id), label: 'Resultater', icon: Trophy },
    ...(manage
      ? [{ page: 'setup' as const, href: links.setup(test.id), label: 'Oppsett', icon: Settings2 }]
      : []),
  ]
  // A door belongs to the doors, a participant's sheet to the results.
  const parent = route.page === 'day' ? 'calendar' : route.page === 'people' ? 'results' : undefined
  return (
    <div className="band">
      <div className="container">
        {/* The day page has its own h1. */}
        {route.page !== 'day' && (
          <h1 className="sr-only">
            {titles[route.page]} · {test.name}
          </h1>
        )}
        <Tabs label="Sider i kalenderen" tabs={tabs} page={route.page} parent={parent} />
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
            autoComplete="off"
            autoCorrect="off"
            enterKeyHint="search"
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
      <span className="sr-only">Henter …</span>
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

// Runs once the page beside it is on screen, also when its code had to load first.
function Arrived({ run }: { run: () => void }) {
  useLayoutEffect(run, [])
  return null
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
  const [leave, setLeave] = useState<{ message: string; discard: () => void } | null>(null)
  const [update, setUpdate] = useState('')
  // Someone was logged in here, and the session is gone without them logging out.
  const [ended, setEnded] = useState(false)
  const leaving = useRef(false)
  const [, setPeeks] = useState(0)

  const identity = useRef<string | null>(null)
  // What the stable callbacks below need from the latest render.
  const live = useRef({ route })
  live.current = { route }
  // Set while the app itself changes the page, after a save or a yes to losing the changes.
  const unguarded = useRef(false)
  // The page a door was opened from. Stepping between doors keeps it.
  const origin = useRef<Route | null>(null)
  // Our own numbering of history entries, to tell back from forward when a navigation is called off.
  const position = useRef(0)
  const reverting = useRef(false)
  // How far down each page was when it was left.
  const scrolls = useRef(new Map<string, number>())
  // How the page on its way in arrives: where it starts, from which side, and the soda that comes along.
  const arrival = useRef<{ scroll: number; way?: Direction | null; soda?: Launch | null }>({ scroll: 0 })
  const page = useRef<HTMLDivElement>(null)

  const reload = useMemo(() => newestOnly(async (isNewest) => {
    try {
      const response = await fetch('/api/state', { cache: 'no-store' })
      if (!response.ok) throw new Error('state')
      const json: AppState = await response.json()
      if (!isNewest()) return
      const userId = json.user?.id ?? null
      if (identity.current !== userId) setSearch(false)
      applySodaOptions(json.options)
      setAvatars(json.users)
      setPhotoState(json)
      // On screen before the caller goes on: a route change right after would otherwise render first,
      // without the calendar it leads to.
      flushSync(() => {
        if (identity.current !== userId) setEnded(!userId && !!identity.current && !leaving.current)
        identity.current = userId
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

  // `traversed`: by the browser's back or forward, which returns to where the page was, like every way out.
  // `still`: the browser has shown the change itself, as Safari does when you swipe back.
  const show = useCallback((next: Route, traversed = false, still = false) => {
    const from = live.current.route
    live.current.route = next
    if (next.page === 'day' && from.page !== 'day') origin.current = from
    setRoute(next)
    setSearch(false)
    setLeave(null)
    if (next.path !== from.path) {
      scrolls.current.set(from.path, window.scrollY)
      const way = direction(from, next)
      const back = traversed || way === 'out'
      arrival.current = {
        scroll: (back && scrolls.current.get(next.path)) || 0,
        way: still ? null : way,
        // Out of a door its first soda goes back; on the way in it is the one that was tapped.
        soda: still
          ? null
          : launch(from.page === 'day' && way === 'out' ? document.querySelector('.page .bottle') : followed),
      }
      window.scrollTo(0, 0)
      document.getElementById('main')?.focus({ preventScroll: true })
    }
  }, [])

  const go = useCallback(
    (hash: string, replace = false) => {
      if (!replace) {
        unguarded.current = true
        pushHash(hash)
        unguarded.current = false
        return
      }
      history.replaceState(history.state, '', hash)
      show(readRoute())
    },
    [show],
  )

  const peekAt = useCallback((entryId: string) => {
    const { testId } = live.current.route
    if (!testId) return
    peek(testId, entryId)
    setPeeks((n) => n + 1)
  }, [])

  const saveScore = useCallback(
    async (score: Parameters<PageProps['saveScore']>[0]) => {
      const { route } = live.current
      if (!route.testId) throw new Error('Åpne en kalender for å gi poeng.')
      try {
        await post('tests/' + encodeURIComponent(route.testId) + '/scores', score)
      } catch (cause) {
        // Someone scored in the meantime: show what they gave behind the message.
        if (cause instanceof ApiError && cause.status === 409) await reload()
        throw cause
      }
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
    // The browser would put the old page's position back before the new page is there.
    history.scrollRestoration = 'manual'
    if (typeof history.state?.i !== 'number') history.replaceState({ i: 0 }, '')
    position.current = history.state.i
    // Comes right before the hashchange of the same step.
    let swiped = false
    const popped = (event: PopStateEvent) => {
      // A browser too old to say may have done it.
      swiped = event.hasUAVisualTransition !== false
    }
    const change = () => {
      const still = swiped
      swiped = false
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
      const message = unsavedMessage()
      if (message && steps && next.path !== from.path && !unguarded.current) {
        // Step back to the page with unsaved work and ask before leaving it.
        reverting.current = true
        const to = location.hash
        setLeave({
          message,
          discard: () => {
            discardUnsaved()
            go(to)
          },
        })
        history.go(steps)
        return
      }
      position.current = i
      show(next, typeof stored === 'number', still)
    }
    const unload = (event: BeforeUnloadEvent) => {
      if (unsavedMessage()) event.preventDefault()
    }
    // Development reloads the page after each code change. Asking first stalls the tab behind the browser's
    // dialog, one reload per change, so the reload goes ahead and unsaved work is lost.
    import.meta.hot?.on('vite:beforeFullReload', forgetUnsaved)
    onAsk((message, discard) => setLeave({ message, discard }))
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
    window.addEventListener('popstate', popped)
    window.addEventListener('hashchange', change)
    window.addEventListener('beforeunload', unload)
    window.addEventListener('keydown', shortcut)
    scheme.addEventListener('change', syncThemeColor)
    return () => {
      window.removeEventListener('popstate', popped)
      window.removeEventListener('hashchange', change)
      window.removeEventListener('beforeunload', unload)
      import.meta.hot?.off('vite:beforeFullReload', forgetUnsaved)
      window.removeEventListener('keydown', shortcut)
      scheme.removeEventListener('change', syncThemeColor)
    }
  }, [show, go])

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
    // The login page remembers where you were going.
    if (!user && route.page !== 'login')
      redirect = route.page === 'entry' ? links.login : links.loginTo(location.hash)
    else if (route.page === 'entry') redirect = startHash(tests, today)
    else if (route.testId && !test) redirect = links.home
    else if (route.page === 'setup' && !manage) redirect = links.test(route.testId!)
    else if (route.page === 'admin' && !isAdmin) redirect = links.account
    else if (route.page === 'login' && user) redirect = afterLogin(route)
  }
  // The pages people move between all evening: fetched ahead, so the first tap on a door finds its page ready.
  const userReady = !!user
  useEffect(() => {
    // One that fails is fetched again, and reported, when it is opened.
    if (userReady) for (const load of [loadCalendar, loadDay, loadResults]) load().catch(() => {})
  }, [userReady])
  const lostCalendar = !!user && !!route.testId && !test
  useEffect(() => {
    if (!redirect) return
    if (lostCalendar) notify('Fant ikke kalenderen. Her er de du har tilgang til.', true)
    go(redirect, true)
  }, [redirect, lostCalendar, go, notify])

  function arrive() {
    const { scroll, way, soda } = arrival.current
    arrival.current = { scroll: 0 }
    if (scroll) window.scrollTo(0, scroll)
    enterPage(page.current!, way, soda)
  }

  const door = test && route.date ? ' ' + doorNumber(test, route.date) : ''
  const title = [titles[route.page] + door, test?.name, 'Brusklubben'].filter(Boolean).join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])

  async function logOut() {
    leaving.current = true
    try {
      await post('logout')
      if (user) forgetDrafts(user.id)
      await reload()
      // The next person to log in starts on their own page, not on this one.
      go(links.login, true)
      notify('Du er logget ut.')
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Kunne ikke logge ut. Prøv igjen.', true)
    } finally {
      leaving.current = false
    }
  }

  // A test leader looking at the doors as the participants see them.
  const preview = manage && route.page === 'calendar' && route.query.vis === 'deltaker'
  const props: PageProps = {
    state,
    tests,
    me: test && viewerParticipant(test, user),
    canManage: manage && !preview,
    today,
    route,
    go,
    reload,
    notify,
    saveScore,
    peek: peekAt,
    back: backTo(origin.current),
  }

  function content() {
    if (redirect) return <Loading />
    switch (route.page) {
      case 'home':
      case 'new':
        return <Home {...props} />
      case 'login':
        return <Auth {...props} ended={ended} />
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
        // By account too: what one person has entered must not follow the page to the next.
        return <Day key={[user!.id, test.id, route.date].join('/')} {...inTest} />
      case 'results':
        return <Results {...inTest} />
      case 'people':
        return <People {...inTest} />
      case 'setup':
        return <Setup {...inTest} />
    }
    return <Calendar {...inTest} />
  }

  // On the way to another page there is nothing to show a bar for yet.
  const outside = !!user && !test && !redirect
  const mac = /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <div className={test || outside ? 'has-tabs' : undefined}>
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
            {/* On a phone this is the way out of the calendar, to the bar for all of them. */}
            {test && <ChevronLeft className="brand-out" size={16} strokeWidth={2.5} aria-hidden="true" />}
            <img src="/kork.svg" alt="" width="30" height="30" />
            <span>Brusklubben</span>
          </a>
          {test && (
            <a
              className="bar-test"
              href={links.test(test.id)}
            >
              {test.name}
            </a>
          )}
          {user && (
            <>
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
                Alle bruser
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
            </>
          )}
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
              {test && (
                <>
                  <a className="menu-item mobile-only" href={links.home}>
                    Kalendere
                  </a>
                  <a className="menu-item mobile-only" href={links.sodas()}>
                    Alle bruser
                  </a>
                </>
              )}
              <a className="menu-item" href={links.account}>
                Konto <small>@{user.username}</small>
              </a>
              {isAdmin && (
                <a className="menu-item" href={links.admin()}>
                  Admin
                </a>
              )}
              <button
                type="button"
                className="menu-item"
                onClick={() => confirmDiscard(unsavedMessage(), () => void logOut())}
              >
                Logg ut
              </button>
              <p className="menu-version">Versjon {appVersion}</p>
            </Menu>
          ) : (
            ready && (
              <>
                <Menu label="Meny" trigger={<SunMoon size={20} aria-hidden="true" />}>
                  <ThemeSwitch />
                  <InstallButton className="menu-item" />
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
        {outside && <SiteTabs route={route} isAdmin={isAdmin} />}
        {test && (
          <TestHeader test={test} route={route} manage={manage} />
        )}
        <div className="container page" ref={page}>
          {update && (
            <div className="banner" role="status">
              <RefreshCw size={18} aria-hidden="true" />
              <span>Versjon {update} av appen er klar.</span>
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
          {preview && (
            <div className="banner">
              <Eye size={18} aria-hidden="true" />
              <span>{previewNotes[test!.reveal]}</span>
              <a className="link" href={links.setup(test!.id, 'test')}>
                Vis som testleder
              </a>
            </div>
          )}
          {ready && route.page !== 'entry' ? (
            <PageBoundary key={route.path}>
              <Suspense fallback={<Loading />}>
                {content()}
                <Arrived run={arrive} />
              </Suspense>
            </PageBoundary>
          ) : (
            <Loading />
          )}
        </div>
      </main>
      <div className="toast-region" role="status">
        {toast && (
          <Toast key={toast.id} text={toast.text} error={toast.error} onClose={() => setToast(null)} />
        )}
      </div>
      {search && (
        <Search tests={tests} user={user} today={today} onClose={() => setSearch(false)} />
      )}
      {leave && (
        <Dialog title="Forkaste endringene?" onClose={() => setLeave(null)}>
          <p>{leave.message}</p>
          <div className="row end">
            <Button variant="secondary" data-autofocus onClick={() => setLeave(null)}>
              Bli her
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                // Closed first: under an open dialog the next page cannot take the focus.
                flushSync(() => setLeave(null))
                leave.discard()
              }}
            >
              Forkast endringene
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
