import type { Route } from './model'

export type Direction = 'in' | 'out' | 'next' | 'previous'

// How deep a page lies. Login and the entry page are left out: nothing leads into or out of them.
const depths: Partial<Record<Route['page'], number>> = {
  home: 0,
  sodas: 0,
  account: 0,
  admin: 0,
  new: 1,
  calendar: 1,
  results: 1,
  setup: 1,
  day: 2,
  people: 2,
}
// Pages side by side, in the order of their bar.
const bars: Route['page'][][] = [
  ['calendar', 'results', 'setup'],
  ['home', 'sodas', 'account', 'admin'],
]

// Which way a page change goes, told from the two pages alone, so going back is always the reverse.
export function direction(from: Route, to: Route): Direction | null {
  const [a, b] = [depths[from.page], depths[to.page]]
  if (a === undefined || b === undefined) return null
  if (from.testId && to.testId && from.testId !== to.testId) return null
  if (a !== b) return a < b ? 'in' : 'out'
  const bar = bars.find((pages) => pages.includes(from.page) && pages.includes(to.page))
  const step =
    from.date && to.date
      ? to.date.localeCompare(from.date)
      : bar
        ? bar.indexOf(to.page) - bar.indexOf(from.page)
        : 0
  return step ? (step > 0 ? 'next' : 'previous') : null
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const easeOut = 'cubic-bezier(0.16, 1, 0.3, 1)'

// ---- Page changes ----
//
// Only the new page moves, and it is the real page: it takes taps from its first frame. View Transitions show
// pictures of both pages instead, and every tap until they are done is lost (Chromium 160, WebKit 27).

const starts: Record<Direction, string> = {
  in: 'scale(0.96)',
  out: 'scale(1.04)',
  next: 'translateX(24px)',
  previous: 'translateX(-24px)',
}

// Call it with the new page in place, also when nothing is to move: what is still under way ends here.
export function enterPage(page: HTMLElement, to?: Direction | null, soda?: Launch | null) {
  for (const running of page.getAnimations()) running.cancel()
  for (const copy of document.querySelectorAll('.flying')) copy.remove()
  if (reduced()) return
  // Before the page moves, so the soda is sent to where its figure ends up.
  if (soda) land(soda, page)
  if (!to) return
  // Scaled about the middle of the screen, not of a page that may be several screens long.
  page.style.transformOrigin = `50% ${innerHeight / 2 - page.getBoundingClientRect().top}px`
  page.animate(
    // Never from nothing: an empty first frame reads as a blink.
    { opacity: [0.4, 1], transform: [starts[to], 'none'] },
    { duration: to === 'in' ? 220 : 180, easing: easeOut },
  )
}

// ---- The soda on its way between its door and its page ----

export interface Launch {
  soda: string
  from: DOMRect
}

const onScreen = ({ top, bottom, width }: DOMRect) => width > 0 && bottom > 0 && top < innerHeight

// The figure of a soda and where it stands now, to be landed once the next page is there.
export function launch(figure?: Element | null): Launch | null {
  const soda = figure?.getAttribute('data-soda')
  const from = figure?.getBoundingClientRect()
  return soda && from && onScreen(from) ? { soda, from } : null
}

// A copy flies, above the page and out of the way of taps; the figure itself waits unseen until it lands.
function land({ soda, from }: Launch, page: HTMLElement) {
  const same = [...page.querySelectorAll<HTMLElement>(`[data-soda="${CSS.escape(soda)}"]`)]
  // On Luker the soda goes home to its door, not to the other places that name it.
  const figure = same.find((el) => el.closest('[data-date]')) ?? same[0]
  const to = figure?.getBoundingClientRect()
  if (!to || !onScreen(to)) return
  const copy = figure.cloneNode(true) as HTMLElement
  copy.classList.add('flying')
  Object.assign(copy.style, {
    top: to.top + scrollY + 'px',
    left: to.left + scrollX + 'px',
    width: to.width + 'px',
    height: to.height + 'px',
  })
  document.body.append(copy)
  const timing = { duration: 280, easing: easeOut }
  figure.animate({ opacity: [0, 0] }, timing)
  const flight = copy.animate(
    {
      transform: [
        `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
        'none',
      ],
    },
    timing,
  )
  flight.onfinish = flight.oncancel = () => copy.remove()
}

// ---- Dialogs, menus and messages ----

// What was clicked last. Safari does not focus a clicked button, so the focus cannot tell where a dialog came from.
let clicked: { target: Element; at: number } | null = null
if (typeof document !== 'undefined')
  document.addEventListener(
    'click',
    (event) => {
      clicked = { target: event.target as Element, at: event.timeStamp }
    },
    true,
  )

// The control whose click opened what is opening now, if any did.
export const opener = () =>
  clicked && performance.now() - clicked.at < 1000
    ? clicked.target.closest<HTMLElement>('button, a, summary')
    : null

// The dialog grows from the control that opened it, or from its own middle when no click did.
export function growFrom(control: HTMLElement | null, dialog: HTMLElement) {
  if (!control?.isConnected) return
  const { left, top, width, height } = control.getBoundingClientRect()
  dialog.style.transformOrigin = `${left + width / 2 - dialog.offsetLeft}px ${top + height / 2 - dialog.offsetTop}px`
}

// An exit for what React removes at once: a copy stays in its place for a moment. It takes no taps and no focus,
// and lies in the top layer, so it also shows over a dialog that is still open.
export function leaveCopy(element: HTMLElement) {
  if (!element.showPopover || !element.offsetWidth) return
  const { left, top, width, height } = element.getBoundingClientRect()
  const copy = element.cloneNode(true) as HTMLElement
  // Cloning keeps what is typed in a field, but not what is chosen in a list.
  const lists = element.querySelectorAll('select')
  copy.querySelectorAll('select').forEach((list, i) => (list.value = lists[i].value))
  copy.removeAttribute('open')
  copy.popover = 'manual'
  copy.inert = true
  copy.ariaHidden = 'true'
  copy.classList.add('leaving')
  Object.assign(copy.style, {
    left: left + 'px',
    top: top + 'px',
    width: width + 'px',
    height: height + 'px',
    color: getComputedStyle(element).color,
  })
  element.after(copy)
  copy.showPopover()
  copy.scrollTop = element.scrollTop
  const exit = copy.animate(
    { opacity: [1, 0], ...(!reduced() && { transform: ['none', 'scale(0.96)'] }) },
    { duration: 120, easing: 'ease-in' },
  )
  exit.onfinish = exit.oncancel = () => copy.remove()
}
