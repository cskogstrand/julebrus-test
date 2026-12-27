import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { BlockList, isIP } from 'node:net'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { DatabaseSync } from 'node:sqlite'
import type { AppState, Entry, TasteTest, User } from '../shared/types.ts'
import { maxPhotoBytes } from '../shared/photo.ts'
import { standings, unscored } from '../shared/ranking.ts'
import { osloToday } from '../shared/date.ts'
import {
  checkPassword,
  createAccount,
  deleteAccount,
  digest,
  findKey,
  loginLimiter,
  needsSetup,
  sameSecret,
  renewSession,
  resetPassword,
  sessionUser,
  setSession,
  signPicture,
  tokenUser,
  updateAccount,
} from './auth.ts'
import { exportDatabase, importDatabase } from './database-transfer.ts'
import {
  correctSoda,
  linkAllEntries,
  productsFor,
  renameBrand,
  saveOptions,
  saveProduct,
} from './products.ts'
import {
  createTest,
  field,
  forViewer,
  HttpError,
  openStore,
  productPhoto,
  productPhotos,
  sodaPhoto,
  sodaPhotoId,
  readTest,
  record,
  requireValue,
  sodaOptions,
  transaction,
  updateTest,
  visibleTests,
} from './store.ts'
import type { Body } from './store.ts'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.avif': 'image/avif',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

async function serveStatic(path: string, request: IncomingMessage, response: ServerResponse) {
  requireValue(request.method === 'GET' || request.method === 'HEAD', 405, 'Ugyldig metode.')
  const file = resolve(dist, '.' + path)
  requireValue(
    file === resolve(dist) || file.startsWith(resolve(dist) + sep),
    404,
    'Fant ikke filen.',
  )
  const target = extname(file) ? file : resolve(dist, 'index.html')
  let bytes: Buffer
  try {
    bytes = await readFile(target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    throw new HttpError(
      404,
      target === resolve(dist, 'index.html')
        ? 'Kjør npm run build for å bygge appen.'
        : 'Fant ikke filen.',
    )
  }
  response.setHeader('Content-Type', mime[extname(target)] ?? 'application/octet-stream')
  response.setHeader(
    'Cache-Control',
    path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
  )
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'self'; form-action 'self'; base-uri 'none'; object-src 'none'",
  )
  response.end(request.method === 'HEAD' ? undefined : bytes)
}

function json(response: ServerResponse, data: unknown, status = 200) {
  response.statusCode = status
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.end(JSON.stringify(data))
}

async function requestBody(request: IncomingMessage, byteLimit = 16_384): Promise<Body> {
  requireValue(
    request.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json',
    415,
    'Forespørselen må inneholde JSON.',
  )
  requireValue(
    Number(request.headers['content-length'] || 0) <= byteLimit,
    413,
    'Filen er for stor. Velg en mindre.',
  )
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of request) {
    length += chunk.length
    requireValue(length <= byteLimit, 413, 'Filen er for stor. Velg en mindre.')
    chunks.push(chunk)
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Filen kan ikke leses. Velg en fil fra Brusklubben.')
  }
  requireValue(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    400,
    'Filen kan ikke leses. Velg en fil fra Brusklubben.',
  )
  return value
}

// `immutable` only where the URL carries or signs the image's SHA-256, so a new image always gets a new URL.
function jpeg(response: ServerResponse, bytes: unknown, immutable = false) {
  response.setHeader(
    'Cache-Control',
    immutable ? 'private, max-age=31536000, immutable' : 'private, no-store',
  )
  response.setHeader('Content-Type', 'image/jpeg')
  response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
  response.end(bytes)
}

function state(db: DatabaseSync, user: User | undefined): AppState {
  const setupRequired = needsSetup(db)
  const options = sodaOptions(db)
  if (!user)
    return { user: null, setupRequired, options, products: [], tests: [], users: [], tokens: [] }
  const columns =
    'u.id, name, firstName, lastName, username' +
    (user.role === 'admin' ? ', role, (SELECT count(*) FROM tokens t WHERE t.userId=u.id) AS apiKeys' : '')
  const users = db
    .prepare(
      `SELECT ${columns}, a.id AS avatar FROM users u LEFT JOIN avatars a ON a.userId=u.id ORDER BY firstName, lastName`,
    )
    .all()
    .map(({ avatar, ...row }) => (avatar ? { ...row, avatar } : row)) as unknown as AppState['users']
  const avatar = users.find((account) => account.id === user.id)?.avatar
  const tokens = db
    .prepare('SELECT id,name,access,createdAt FROM tokens WHERE userId=? ORDER BY createdAt DESC')
    .all(user.id) as unknown as AppState['tokens']
  const tests = visibleTests(db, user).map((test) => forViewer(test, user))
  const products = productsFor(db, user, tests)
  return {
    user: avatar ? { ...user, avatar } : user,
    setupRequired,
    options,
    products,
    tests,
    users,
    tokens,
  }
}

function summary(test: TasteTest) {
  return {
    id: test.id,
    name: test.name,
    startDate: test.startDate,
    endDate: test.endDate,
    entryCount: test.entries.length,
    participantCount: test.participants.length,
    scoreCount: test.scores.length,
  }
}

const badLink = 'Bildelenken er ugyldig eller utløpt.'

// `link` is the query of a signed picture link, which stands in for the API key.
function integration(
  db: DatabaseSync,
  request: IncomingMessage,
  path: string,
  link: URLSearchParams | undefined,
  publicOrigin: string | undefined,
) {
  requireValue(request.method === 'GET', 405, 'Integrasjons-API-et støtter bare lesing.')
  const expires = Number(link?.get('expires'))
  const key = link ? findKey(db, 'id', link.get('key') ?? '') : tokenUser(db, request)
  requireValue(key && (!link || expires * 1000 > Date.now()), 403, badLink)
  const { user, access } = key
  const today = osloToday()
  if (path === '/api/v1/tests') {
    return { tests: visibleTests(db, user).map((test) => summary(view(test))) }
  }
  const match = /^\/api\/v1\/tests\/([^/]+)(?:\/(calendar|calendar\.ics|leaderboard|today|today\.jpg|unscored|entries\/([^/]+)\.jpg))?$/.exec(
    path,
  )
  requireValue(match, 404, 'Ukjent API-endepunkt.')
  const test = view(readTest(db, user, match[1]))
  if (match[2] === 'calendar.ics') return icsCalendar(test)
  if (match[3]) {
    // view() strips the photo and product from hidden sodas, so they answer 404 too.
    const entry = test.entries.find((e) => e.id === match[3])
    const tests = visibleTests(db, user).map(view)
    if (link) {
      const photoId = entry && sodaPhotoId(db, entry, tests)
      requireValue(
        photoId &&
          sameSecret(link.get('signature'), signPicture(key.hash, test.id, entry.id, photoId, expires)),
        403,
        badLink,
      )
    }
    const jpeg = entry && sodaPhoto(db, test, entry, tests)
    requireValue(jpeg, 404, 'Fant ikke bilde av brusen.')
    return jpeg
  }
  if (match[2] === 'unscored') {
    const tests = visibleTests(db, user).map(view)
    const https = request.headers['x-forwarded-proto'] === 'https'
    const origin = publicOrigin || (https ? 'https://' : 'http://') + request.headers.host
    // The end of tomorrow in UTC: the same link all day, and valid for at least 24 hours.
    const expires = (Math.floor(Date.now() / 86_400_000) + 2) * 86_400
    const image = (entry: Entry) => {
      const photoId = sodaPhotoId(db, entry, tests)
      if (!photoId) return null
      const signature = signPicture(key.hash, test.id, entry.id, photoId, expires)
      const picture = `/api/v1/tests/${encodeURIComponent(test.id)}/entries/${encodeURIComponent(entry.id)}.jpg`
      return `${origin}${picture}?key=${key.id}&expires=${expires}&signature=${signature}`
    }
    const entries = unscored(test, today).map(({ entry, missing }) => {
      const { photoId, ...rest } = entry
      return {
        ...rest,
        missing: missing.map((p) => ({ id: p.id, name: p.name })),
        image: image(entry),
      }
    })
    return { date: today, entries }
  }
  // Today's sodas, the main one before any bonus sodas.
  const todays = test.entries
    .filter((entry) => entry.date === today)
    .sort((a, b) => Number(a.bonus) - Number(b.bonus))
  // The first of today's sodas with a photo of its own or a product photo.
  const tests = todays.length ? visibleTests(db, user).map(view) : []
  const jpeg = todays.map((entry) => sodaPhoto(db, test, entry, tests)).find(Boolean)
  if (match[2] === 'today.jpg') {
    requireValue(jpeg, 404, 'Dagens brus har ikke bilde.')
    return jpeg
  }
  const calendar = test.entries.map(({ photoId, ...entry }) => entry)
  if (match[2] === 'calendar') return { calendar }
  // The documented fields only: what decides a tie stays inside the app.
  const leaderboard = standings(test, today).map(({ entryId, name, average, count, rank }) => ({
    entryId,
    name,
    average,
    count,
    rank,
  }))
  const winners = leaderboard.filter((row) => row.rank === 1)
  if (match[2] === 'leaderboard') return { leaderboard, winners }
  if (match[2] === 'today') {
    const ranking = new Map(leaderboard.map((row) => [row.entryId, row]))
    const entries = todays.map(({ photoId, ...entry }) => {
      const row = ranking.get(entry.id)
      return { ...entry, average: row?.average ?? null, count: row?.count ?? 0, rank: row?.rank ?? null }
    })
    return { date: today, photo: Boolean(jpeg), entries }
  }
  return {
    ...summary(test),
    calendar,
    leaderboard,
    winners,
    participants: test.participants.map((p) => ({ id: p.id, name: p.name })),
  }

  function view(test: TasteTest) {
    if (access === 'full') return forViewer(test, user, today)
    // A dashboard cannot choose to peek, so peek reads as hidden.
    const strict = test.reveal === 'peek' ? { ...test, reveal: 'hidden' as const } : test
    return forViewer(strict, user, today, false)
  }
}

// RFC 5545 text: escaped, CRLF-terminated, folded at 75 octets.
function icsLine(line: string) {
  const parts = ['']
  for (const char of line) {
    const room = parts.length === 1 ? 75 : 74
    if (Buffer.byteLength(parts.at(-1)! + char) > room) parts.push('')
    parts[parts.length - 1] += char
  }
  return parts.join('\r\n ') + '\r\n'
}

const icsText = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')
const icsDate = (date: string) => date.replaceAll('-', '')

// One all-day event per soda, with its ranking in the description. Secret sodas stay unnamed.
function icsCalendar(test: TasteTest) {
  const ranking = new Map(standings(test).map((row) => [row.entryId, row]))
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Brusklubben//Brusklubben//NO',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + icsText(test.name),
    'X-PUBLISHED-TTL:PT15M',
  ]
  for (const entry of test.entries) {
    const next = new Date(entry.date + 'T00:00:00Z')
    next.setUTCDate(next.getUTCDate() + 1)
    const name = entry.hidden ? 'Skjult brus' : entry.name
    const row = ranking.get(entry.id)
    const count = row && (row.count === 1 ? '1 vurdering' : row.count + ' vurderinger')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${entry.id}@brusklubben`,
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + icsDate(entry.date),
      'DTEND;VALUE=DATE:' + icsDate(next.toISOString().slice(0, 10)),
      'SUMMARY:' + icsText(entry.bonus ? name + ' (bonus)' : name),
      ...(row
        ? [
            'DESCRIPTION:' +
              icsText(
                `Snitt ${row.average.toFixed(1).replace('.', ',')} av 10 fra ${count}. ` +
                  `Plass ${row.rank} av ${ranking.size}.`,
              ),
          ]
        : []),
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(icsLine).join('')
}

interface ServerOptions {
  databasePath: string
  setupKey?: string
  secureCookies?: boolean
  publicOrigin?: string
  // Addresses or networks, such as 172.30.33.0/24, whose X-Forwarded headers count.
  trustedProxies?: string[]
  onSetupRequired?: (key: string) => void
}

function requireAdmin(db: DatabaseSync, request: IncomingMessage) {
  const user = sessionUser(db, request)
  requireValue(user, 401, 'Logg inn for å fortsette.')
  requireValue(user.role === 'admin', 403, 'Bare en administrator kan gjøre dette.')
  return user
}

// Tells who a request came from. Forwarded headers count only from the household's own proxy, since anyone else
// can write what they like in them. The last address not a proxy's is the one the proxy itself saw.
function requestOrigins(proxies: string[]) {
  const trusted = new BlockList()
  for (const proxy of proxies) {
    const [address, bits] = proxy.trim().split('/')
    const family = isIP(address) === 6 ? 'ipv6' : 'ipv4'
    try {
      if (bits === undefined) trusted.addAddress(address, family)
      else trusted.addSubnet(address, Number(bits || NaN), family)
    } catch {
      console.error(`«${proxy}» i trusted_proxies er ikke en IP-adresse eller et nett, og brukes ikke.`)
    }
  }
  const isProxy = (ip: string) => trusted.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4')
  return (request: IncomingMessage) => {
    // An IPv6 socket gives IPv4 addresses as ::ffff:192.0.2.1.
    const peer = (request.socket.remoteAddress ?? '').replace(/^::ffff:(?=\d+\.)/, '')
    if (!isIP(peer) || !isProxy(peer)) return { ip: peer || 'local', proxy: null, https: false }
    const hops = String(request.headers['x-forwarded-for'] ?? '').split(',').map((hop) => hop.trim())
    return {
      ip: hops.findLast((hop) => isIP(hop) && !isProxy(hop)) ?? peer,
      proxy: peer,
      https: request.headers['x-forwarded-proto'] === 'https',
    }
  }
}

export function createApp(options: ServerOptions) {
  const db = openStore(options.databasePath)
  linkAllEntries(db)
  let setupKey = options.setupKey || randomBytes(24).toString('base64url')
  const limit = loginLimiter()
  const originOf = requestOrigins(options.trustedProxies ?? [])
  // Open screens listening for changes. They only hear that something changed and fetch their own state.
  const listeners = new Set<ServerResponse>()
  const notify = () => {
    for (const listener of listeners) listener.write('data: change\n\n')
  }
  // Keeps proxies from closing a quiet stream.
  const keepAlive = setInterval(() => {
    for (const listener of listeners) listener.write(': ping\n\n')
  }, 25_000).unref()
  const server = createServer(async (request, response) => {
    const { ip, proxy, https } = originOf(request)
    const secure = options.secureCookies || https
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'same-origin')
    if (request.method === 'POST')
      response.once('finish', () => {
        if (response.statusCode < 400) notify()
      })
    try {
      let path, query
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        path = decodeURIComponent(url.pathname)
        query = url.searchParams
      } catch {
        throw new HttpError(400, 'Ugyldig URL.')
      }
      if (!path.startsWith('/api/')) {
        await serveStatic(path, request, response)
        return
      }
      if (path.startsWith('/api/v1/')) {
        const link =
          query.has('signature') && /\/entries\/[^/]+\.jpg$/.test(path) ? query : undefined
        let result
        try {
          result = integration(db, request, path, link, options.publicOrigin)
        } catch (error) {
          // Lets Basic-only clients such as Home Assistant's Remote Calendar ask for the key.
          if (error instanceof HttpError && error.status === 401) {
            response.setHeader('WWW-Authenticate', 'Basic realm="Brusklubben", charset="UTF-8"')
          }
          throw error
        }
        if (result instanceof Uint8Array) jpeg(response, result, Boolean(link))
        else if (typeof result !== 'string') json(response, result)
        else {
          response.setHeader('Cache-Control', 'no-store')
          response.setHeader('Content-Type', 'text/calendar; charset=utf-8')
          response.end(result)
        }
        return
      }
      if (request.method === 'GET' && path === '/api/events') {
        requireValue(sessionUser(db, request), 401, 'Logg inn for å fortsette.')
        response.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        })
        response.write(': open\n\n')
        listeners.add(response)
        request.once('close', () => listeners.delete(response))
        return
      }
      if (request.method === 'GET' && path === '/api/state') {
        renewSession(db, request, response, secure)
        json(response, state(db, sessionUser(db, request)))
        return
      }
      const photo = /^\/api\/tests\/([^/]+)\/photos\/([a-f0-9]{64})$/.exec(path)
      if (request.method === 'GET' && photo) {
        const user = sessionUser(db, request)
        requireValue(user, 401, 'Logg inn for å fortsette.')
        readTest(db, user, photo[1])
        const row = db
          .prepare('SELECT jpeg FROM photos WHERE testId=? AND id=?')
          .get(photo[1], photo[2])
        requireValue(row, 404, 'Fant ikke bildet.')
        jpeg(response, row.jpeg, true)
        return
      }
      const shot = /^\/api\/products\/([^/]+)\/photos\/([a-f0-9]{64})$/.exec(path)
      if (request.method === 'GET' && shot) {
        const user = sessionUser(db, request)
        requireValue(user, 401, 'Logg inn for å fortsette.')
        const tests = visibleTests(db, user).map((test) => forViewer(test, user))
        const seen = productPhotos(db, tests, user.role === 'admin')
          .get(shot[1])
          ?.some((photo) => photo.id === shot[2])
        const bytes = seen && productPhoto(db, shot[1], shot[2])
        requireValue(bytes, 404, 'Fant ikke bildet.')
        jpeg(response, bytes, true)
        return
      }
      const avatar = /^\/api\/users\/([^/]+)\/avatar\/([a-f0-9]{64})$/.exec(path)
      if (request.method === 'GET' && avatar) {
        requireValue(sessionUser(db, request), 401, 'Logg inn for å fortsette.')
        const row = db
          .prepare('SELECT jpeg FROM avatars WHERE userId=? AND id=?')
          .get(avatar[1], avatar[2])
        requireValue(row, 404, 'Fant ikke bildet.')
        jpeg(response, row.jpeg, true)
        return
      }
      const adminOperation = path.startsWith('/api/admin/')
      if (adminOperation) requireAdmin(db, request)
      if (request.method === 'GET' && path === '/api/admin/export') {
        const backup = exportDatabase(db)
        response.setHeader(
          'Content-Disposition',
          `attachment; filename="brusklubben-${new Date().toISOString().slice(0, 10)}.json"`,
        )
        json(response, backup)
        return
      }
      requireValue(request.method === 'POST', 405, 'Ugyldig metode.')
      const origin = request.headers.origin
      requireValue(
        !origin ||
          origin === options.publicOrigin ||
          origin === 'https://' + request.headers.host ||
          origin === 'http://' + request.headers.host,
        403,
        'Åpne appen på den vanlige adressen og prøv igjen.',
      )
      let byteLimit
      // shortcut: the whole file is held in memory, about four times its size at the peak. 64 MiB takes 360 to
      // 420 MiB, twice that kills a process limited to 512. Read it as a stream when files get larger.
      if (path === '/api/admin/import') byteLimit = 64 * 1024 * 1024
      if (path === '/api/admin/options') byteLimit = 64 * 1024
      // Bodies that can carry a photo: a soda, the test's header picture, an account picture, a
      // product photo.
      const large =
        /^\/api\/(?:tests\/[^/]+(?:\/(entries|calendar|correct))?|account|users\/[^/]+|admin\/products\/[^/]+)$/.exec(
          path,
        )
      if (large) {
        requireValue(sessionUser(db, request), 401, 'Logg inn for å fortsette.')
        byteLimit = large[1] === 'calendar' ? 256 * 1024 : Math.ceil(maxPhotoBytes / 3) * 4 + 16_384
      }
      const body = await requestBody(request, byteLimit)
      const user = adminOperation ? requireAdmin(db, request) : sessionUser(db, request)
      if (path === '/api/login' || path === '/api/setup') {
        const succeeded = limit(ip, proxy)
        let account
        if (path === '/api/setup') {
          requireValue(needsSetup(db), 409, 'Appen er allerede satt opp. Logg inn.')
          requireValue(sameSecret(body.setupKey, setupKey), 403, 'Feil oppsettsnøkkel. Kopier den fra loggen på nytt.')
          account = await createAccount(db, body, true)
        } else {
          account = await checkPassword(db, body)
        }
        setSession(db, request, response, account, secure)
        succeeded()
        json(response, { id: account.id })
        return
      }
      requireValue(user, 401, 'Logg inn for å fortsette.')
      if (path === '/api/admin/import') {
        json(response, importDatabase(db, body, user))
      } else if (path === '/api/admin/clear') {
        requireValue(
          body.confirmation === 'SLETT ALT',
          400,
          'Skriv SLETT ALT for å bekrefte.',
        )
        transaction(db, () => {
          requireAdmin(db, request)
          // The last password reset stays noted, or a setting left in place would act again.
          db.exec(
            "DELETE FROM sessions; DELETE FROM tokens; DELETE FROM tests; DELETE FROM users; DELETE FROM settings WHERE key<>'passwordReset'; DELETE FROM products;",
          )
        })
        setSession(db, request, response, null, secure)
        setupKey = options.setupKey || randomBytes(24).toString('base64url')
        options.onSetupRequired?.(setupKey)
        json(response, { ok: true, setupRequired: true })
      } else if (path === '/api/admin/options') {
        saveOptions(db, body)
        json(response, { ok: true })
      } else if (path === '/api/admin/brands') {
        json(response, renameBrand(db, body))
      } else if (path.startsWith('/api/admin/products/')) {
        json(response, saveProduct(db, path.slice('/api/admin/products/'.length), body))
      } else if (path === '/api/logout') {
        setSession(db, request, response, null, secure)
        json(response, { ok: true })
      } else if (path === '/api/users') {
        requireValue(user.role === 'admin', 403, 'Bare en administrator kan lage kontoer.')
        const account = await createAccount(db, body, false, () => requireAdmin(db, request))
        json(response, { id: account.id }, 201)
      } else if (path === '/api/account') {
        // The current password is a guess like a login, and counts against the same limit.
        const succeeded =
          body.password === undefined ? null : limit(ip, proxy)
        const result = await updateAccount(db, request, user.id, body, false, () =>
          requireValue(sessionUser(db, request)?.id === user.id, 401, 'Logg inn for å fortsette.'),
        )
        succeeded?.()
        json(response, result)
      } else if (path === '/api/tests') {
        const test = createTest(user, body)
        record(test, `${user.name} lagde kalenderen.`)
        db.prepare('INSERT INTO tests (id,document) VALUES (?,?)').run(
          test.id,
          JSON.stringify(test),
        )
        json(response, { id: test.id }, 201)
      } else if (path === '/api/tokens') {
        const name = field(body.name, 'navnet på nøkkelen', 80)
        const access = body.access ?? 'full'
        requireValue(access === 'full' || access === 'participant', 400, 'Ugyldig tilgangsnivå.')
        const id = randomUUID()
        const token = 'jb_' + randomBytes(32).toString('hex')
        db.prepare(
          'INSERT INTO tokens (id,userId,name,access,hash,createdAt) VALUES (?,?,?,?,?,?)',
        ).run(id, user.id, name, access, digest(token), new Date().toISOString())
        json(response, { id, token }, 201)
      } else {
        const revoke = /^\/api\/tokens\/([^/]+)\/revoke$/.exec(path)
        if (revoke) {
          const result = db
            .prepare('DELETE FROM tokens WHERE id=? AND userId=?')
            .run(revoke[1], user.id)
          requireValue(result.changes, 404, 'Fant ikke API-nøkkelen. Last siden på nytt.')
          json(response, { ok: true })
          return
        }
        const edited = /^\/api\/users\/([^/]+)$/.exec(path)
        if (edited) {
          requireValue(user.role === 'admin', 403, 'Bare en administrator kan endre kontoer.')
          const authorize = () => requireAdmin(db, request)
          if (body.remove === true) json(response, deleteAccount(db, edited[1], authorize))
          else json(response, await updateAccount(db, request, edited[1], body, true, authorize))
          return
        }
        const corrected = /^\/api\/tests\/([^/]+)\/correct$/.exec(path)
        if (corrected) {
          json(response, correctSoda(db, user, corrected[1], body))
          return
        }
        const match = /^\/api\/tests\/([^/]+)(?:\/(entries|participants|scores|calendar|finish|winner))?$/.exec(
          path,
        )
        requireValue(match, 404, 'Ukjent API-endepunkt.')
        json(response, updateTest(db, user, match[1], match[2] ?? '', body))
      }
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('Serverfeil:', error)
      json(
        response,
        { error: error instanceof HttpError ? error.message : 'Noe gikk galt på serveren. Prøv igjen om litt.' },
        error instanceof HttpError ? error.status : 500,
      )
    }
  })
  server.on('close', () => {
    clearInterval(keepAlive)
    for (const listener of listeners) listener.end()
    db.close()
  })
  return { server, setupRequired: needsSetup(db), setupKey, resetPassword: (name: string) => resetPassword(db, name) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 3000)
  function printSetupKey(key: string) {
    console.log(
      process.env.JULEBRUS_SETUP_KEY
        ? 'Bruk JULEBRUS_SETUP_KEY for å lage den første kontoen.'
        : `Oppsettsnøkkel for første administrator: ${key}`,
    )
  }
  // The app's options in Home Assistant. Elsewhere the same choices are environment variables.
  const optionsFile = '/data/options.json'
  const choices: { reset_password_for?: string; trusted_proxies?: string[] } = existsSync(optionsFile)
    ? JSON.parse(readFileSync(optionsFile, 'utf8'))
    : {}
  const app = createApp({
    databasePath: process.env.JULEBRUS_DB || resolve('data/julebrus.sqlite'),
    setupKey: process.env.JULEBRUS_SETUP_KEY,
    onSetupRequired: printSetupKey,
    secureCookies:
      process.env.COOKIE_SECURE === 'true' || process.env.PUBLIC_ORIGIN?.startsWith('https://'),
    publicOrigin: process.env.PUBLIC_ORIGIN,
    trustedProxies: process.env.TRUSTED_PROXIES ? process.env.TRUSTED_PROXIES.split(',') : choices.trusted_proxies,
  })
  const reset = await app.resetPassword(process.env.JULEBRUS_RESET_PASSWORD_FOR || choices.reset_password_for || '')
  if (reset) console.log(reset)
  app.server.listen(port, host, () => {
    console.log(`Brusklubben lytter på http://${host}:${port}`)
    if (app.setupRequired) printSetupKey(app.setupKey)
  })
}
