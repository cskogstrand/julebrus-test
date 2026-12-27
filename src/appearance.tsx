import { useState } from 'react'
import { EllipsisVertical, Share } from 'lucide-react'
import { Button, Dialog } from './ui'

type Theme = 'auto' | 'light' | 'dark'
const themeLabels: Record<Theme, string> = { auto: 'Auto', light: 'Lys', dark: 'Mørk' }

function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme
  return theme === 'light' || theme === 'dark' ? theme : 'auto'
}

// Also points the homescreen icon at the matching variant. Phones copy the icon when it is
// added, so it follows the theme at that moment and does not change afterwards.
export function syncThemeColor() {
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

// Automatic, light or dark, remembered on this device.
export function ThemeSwitch() {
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
// The listener has to be in place at startup, so main.tsx imports this file.
let installPrompt: (Event & { prompt(): Promise<unknown> }) | null = null
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  installPrompt = event as typeof installPrompt
})
export let installed =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true
addEventListener('appinstalled', () => (installed = true))

// Nothing where the app already runs from the homescreen.
export function InstallButton({ className = 'button secondary' }: { className?: string }) {
  const [manual, setManual] = useState(false)
  if (installed) return null
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          if (!installPrompt) return setManual(true)
          void installPrompt.prompt()
          installPrompt = null
        }}
      >
        Legg til på hjemskjerm
      </button>
      {manual && <InstallDialog onClose={() => setManual(false)} />}
    </>
  )
}

// The tip about the homescreen, for phones and tablets. "Ikke nå" is remembered per account on this device.
export function InstallHint({ userId }: { userId: string }) {
  const key = 'brusklubben.hjemskjerm.' + userId
  const [closed, setClosed] = useState(() => {
    try {
      return !!localStorage.getItem(key)
    } catch {
      return false
    }
  })
  if (installed || closed || !matchMedia('(pointer: coarse)').matches) return null
  return (
    <section className="card stack" aria-labelledby="install-hint">
      <div>
        <h2 id="install-hint">Ha appen på hjemskjermen</h2>
        <p className="muted">Da åpner du dagens luke med ett trykk.</p>
      </div>
      <div className="row">
        <InstallButton className="button secondary compact" />
        <Button
          variant="quiet"
          compact
          onClick={() => {
            setClosed(true)
            try {
              localStorage.setItem(key, '1')
            } catch {
              /* Without storage the tip is back the next time the page opens. */
            }
          }}
        >
          Ikke nå
        </Button>
      </div>
    </section>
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
