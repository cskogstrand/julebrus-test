import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import type { TokenAccess, User } from '../shared/types.ts'
import { changeTestsOf, decodePhoto, field, nameFields, record, requireValue, transaction } from './store.ts'
import type { Body } from './store.ts'

const sessionLifetime = 14 * 24 * 60 * 60
const publicColumns = 'u.id,u.name,u.firstName,u.lastName,u.username,u.role'

export function digest(secret: string) {
  return createHash('sha256').update(secret).digest('hex')
}

export function sameSecret(input: unknown, key: string) {
  return (
    typeof input === 'string' &&
    timingSafeEqual(Buffer.from(digest(input), 'hex'), Buffer.from(digest(key), 'hex'))
  )
}

function passwordKey(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    )
  })
}

function usernameField(input: unknown) {
  const username = field(input, 'brukernavn', 64).toLocaleLowerCase('nb')
  requireValue(
    /^[a-z0-9æøå_.@-]{2,64}$/u.test(username),
    400,
    'Brukernavnet må ha 2–64 bokstaver, tall eller tegnene . @ _ -.',
  )
  return username
}

function passwordField(input: unknown) {
  requireValue(
    typeof input === 'string' && input.length >= 10 && input.length <= 256,
    400,
    'Passordet må ha 10–256 tegn.',
  )
  return input
}

async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await passwordKey(password, salt)).toString('hex')
}

// Hashes even when there is no stored hash, so a missing account takes as long as a wrong password.
async function passwordMatches(password: string, stored: unknown) {
  const [salt, hash] = stored ? String(stored).split(':') : ['unknown-account', '0'.repeat(128)]
  return timingSafeEqual(await passwordKey(password, salt), Buffer.from(hash, 'hex'))
}

function roleField(input: unknown): User['role'] {
  requireValue(input === 'user' || input === 'admin', 400, 'Ugyldig rolle.')
  return input
}

export async function createAccount(
  db: DatabaseSync,
  data: Body,
  setup: boolean,
  authorize?: () => void,
): Promise<User> {
  const names = nameFields(data)
  requireValue(names, 400, 'Skriv inn fornavn.')
  const username = usernameField(data.username)
  const password = passwordField(data.password)
  const role = setup ? 'admin' : roleField(data.role ?? 'user')
  const hash = await passwordHash(password)
  const user: User = { id: randomUUID(), ...names, username, role }
  return transaction(db, () => {
    // A reset can invalidate the administrator's session while scrypt is running.
    authorize?.()
    requireValue(!setup || needsSetup(db), 409, 'Appen er allerede satt opp. Logg inn.')
    requireValue(
      !db.prepare('SELECT 1 FROM users WHERE username=?').get(username),
      409,
      'Brukernavnet er opptatt.',
    )
    db.prepare(
      'INSERT INTO users (id,name,firstName,lastName,username,role,passwordHash) VALUES (?,?,?,?,?,?,?)',
    ).run(
      user.id,
      user.name,
      user.firstName,
      user.lastName,
      username,
      role,
      hash,
    )
    if (setup) {
      db.prepare(
        `UPDATE tests SET document=json_set(document,'$.ownerId',?)
        WHERE source='workbook-2025' AND json_type(document,'$.ownerId')='null'`,
      ).run(user.id)
    }
    return user
  })
}

export function needsSetup(db: DatabaseSync) {
  return !db.prepare('SELECT 1 FROM users LIMIT 1').get()
}

export async function checkPassword(db: DatabaseSync, data: Body): Promise<User> {
  const username = field(data.username, 'brukernavn', 64).toLocaleLowerCase('nb')
  requireValue(
    typeof data.password === 'string' && data.password.length <= 256,
    401,
    'Feil brukernavn eller passord.',
  )
  const row = db.prepare('SELECT * FROM users WHERE username=?').get(username)
  requireValue(
    (await passwordMatches(data.password, row?.passwordHash)) && row,
    401,
    'Feil brukernavn eller passord.',
  )
  return {
    id: String(row.id),
    name: String(row.name),
    firstName: String(row.firstName),
    lastName: String(row.lastName),
    username: String(row.username),
    role: row.role as User['role'],
  }
}

// Changes the fields that are present in `data`. An administrator (`admin`) may also set the role,
// and sets a new password without the current one. `authorize` runs inside the transaction, as in
// createAccount.
export async function updateAccount(
  db: DatabaseSync,
  request: IncomingMessage,
  id: string,
  data: Body,
  admin: boolean,
  authorize: () => void,
) {
  const stored = db.prepare('SELECT passwordHash FROM users WHERE id=?').get(id)
  requireValue(stored, 404, 'Fant ikke kontoen. Last siden på nytt.')
  const names = nameFields(data)
  const username = data.username === undefined ? null : usernameField(data.username)
  const role = admin && data.role !== undefined ? roleField(data.role) : null
  const avatar = data.avatar == null ? data.avatar : decodePhoto(data.avatar)
  const password = data.password === undefined ? null : passwordField(data.password)
  if (password !== null && !admin) {
    const current = data.currentPassword
    requireValue(
      typeof current === 'string' &&
        current.length <= 256 &&
        (await passwordMatches(current, stored.passwordHash)),
      403,
      'Feil nåværende passord.',
    )
  }
  const hash = password === null ? null : await passwordHash(password)
  return transaction(db, () => {
    authorize()
    const account = db.prepare('SELECT name, role FROM users WHERE id=?').get(id)
    requireValue(account, 404, 'Fant ikke kontoen. Last siden på nytt.')
    requireValue(
      !username || !db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').get(username, id),
      409,
      'Brukernavnet er opptatt.',
    )
    requireValue(
      role !== 'user' ||
        account.role !== 'admin' ||
        db.prepare("SELECT 1 FROM users WHERE role='admin' AND id<>?").get(id),
      409,
      'Appen må ha minst én administrator.',
    )
    db.prepare(
      `UPDATE users SET name=COALESCE(?,name), firstName=COALESCE(?,firstName), lastName=COALESCE(?,lastName),
        username=COALESCE(?,username), role=COALESCE(?,role), passwordHash=COALESCE(?,passwordHash) WHERE id=?`,
    ).run(names?.name ?? null, names?.firstName ?? null, names?.lastName ?? null, username, role, hash, id)
    // Participants store a copy of their account's name.
    if (names && names.name !== account.name)
      changeTestsOf(db, id, (test) => {
        for (const person of test.participants) if (person.userId === id) person.name = names.name
      })
    // A new password ends the account's sessions. The one making the change stays logged in.
    if (hash) {
      db.prepare('DELETE FROM sessions WHERE userId=? AND hash<>?').run(id, sessionHash(request))
    }
    if (avatar === null) db.prepare('DELETE FROM avatars WHERE userId=?').run(id)
    else if (avatar) {
      db.prepare(
        `INSERT INTO avatars (userId, id, jpeg) VALUES (?,?,?)
          ON CONFLICT(userId) DO UPDATE SET id = excluded.id, jpeg = excluded.jpeg`,
      ).run(id, avatar.id, avatar.bytes)
    }
    return { id }
  })
}

// Deletes an account with its login, API keys and picture. In the calendars the person becomes a guest with the
// same name and points, and the administrator who deletes takes over those the account led. That administrator,
// given by `authorize`, is never the one deleted, so there is always one left.
export function deleteAccount(db: DatabaseSync, id: string, authorize: () => User) {
  return transaction(db, () => {
    const admin = authorize()
    const account = db.prepare('SELECT name FROM users WHERE id=?').get(id)
    requireValue(account, 404, 'Fant ikke kontoen. Last siden på nytt.')
    requireValue(id !== admin.id, 409, 'Du kan ikke slette din egen konto.')
    changeTestsOf(db, id, (test) => {
      const person = test.participants.find((p) => p.userId === id)
      const led = test.ownerId === id
      if (person) person.userId = null
      if (led) test.ownerId = admin.id
      const now = [person && 'personen er nå gjest', led && `${admin.name} er ny testleder`].filter(Boolean)
      record(test, `${admin.name} slettet kontoen til ${account.name}: ${now.join(', og ')}.`)
    })
    for (const table of ['sessions', 'tokens', 'avatars']) db.prepare(`DELETE FROM ${table} WHERE userId=?`).run(id)
    db.prepare('DELETE FROM users WHERE id=?').run(id)
    return { id, removed: true }
  })
}

// Gives an account a new password from outside the app, for an administrator who has forgotten theirs. The same
// `input` as last time does nothing, so a setting left in place acts once. An empty one clears the way for a new.
export async function resetPassword(db: DatabaseSync, input: string) {
  const username = input.trim().toLocaleLowerCase('nb')
  const last = db.prepare("SELECT value FROM settings WHERE key='passwordReset'").get()
  if (username === (last ? JSON.parse(String(last.value)) : '')) return
  const password = randomBytes(12).toString('base64url')
  const hash = await passwordHash(password)
  return transaction(db, () => {
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('passwordReset', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(JSON.stringify(username))
    if (!username) return
    const account = db.prepare('SELECT id FROM users WHERE username=?').get(username)
    if (!account) {
      const admins = db.prepare("SELECT username FROM users WHERE role='admin' ORDER BY username").all()
      return `Fant ingen konto med brukernavnet «${username}». Administratorer: ${admins.map((row) => row.username).join(', ') || 'ingen'}. Rett brukernavnet og start på nytt.`
    }
    db.prepare('UPDATE users SET passwordHash=? WHERE id=?').run(hash, account.id)
    db.prepare('DELETE FROM sessions WHERE userId=?').run(account.id)
    return `Nytt passord for «${username}»: ${password} – logg inn og bytt det under Konto.`
  })
}

function sessionSecret(request: IncomingMessage) {
  return (
    /(?:^|;\s*)julebrus_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1] ?? ''
  )
}

export function sessionHash(request: IncomingMessage) {
  const secret = sessionSecret(request)
  return secret ? digest(secret) : ''
}

export function sessionUser(db: DatabaseSync, request: IncomingMessage): User | undefined {
  const row = db
    .prepare(
      `SELECT ${publicColumns} FROM users u JOIN sessions s ON s.userId=u.id WHERE s.hash=? AND s.expires>?`,
    )
    .get(sessionHash(request), Date.now())
  return row as unknown as User | undefined
}

interface ApiKey {
  user: User
  access: TokenAccess
  id: string
  hash: string
}

export function findKey(db: DatabaseSync, column: 'id' | 'hash', value: string): ApiKey | undefined {
  const row = db
    .prepare(
      `SELECT ${publicColumns}, t.access, t.id AS keyId, t.hash FROM users u JOIN tokens t ON t.userId=u.id WHERE t.${column}=?`,
    )
    .get(value)
  if (!row) return
  const { access, keyId, hash, ...user } = row as unknown as User & {
    access: TokenAccess
    keyId: string
    hash: string
  }
  return { user, access, id: keyId, hash }
}

// Accepts `Bearer <key>`, or Basic auth with the key as password for clients that only do Basic.
export function tokenUser(db: DatabaseSync, request: IncomingMessage): ApiKey {
  const [scheme, value = ''] = (request.headers.authorization ?? '').split(' ')
  const secret = /^basic$/i.test(scheme)
    ? Buffer.from(value, 'base64').toString().split(':').slice(1).join(':')
    : /^bearer$/i.test(scheme) && value
  const token = /^jb_[a-f0-9]{64}$/i.exec(secret || '')?.[0]
  const key = token && findKey(db, 'hash', digest(token))
  requireValue(key, 401, 'En gyldig API-nøkkel kreves.')
  return key
}

// A picture link is signed with the stored hash of the key that gave it, so it dies with the key.
export const signPicture = (hash: string, testId: string, entryId: string, photoId: string, expires: number) =>
  createHmac('sha256', hash)
    .update(JSON.stringify([testId, entryId, photoId, expires]))
    .digest('base64url')

export function setSession(
  db: DatabaseSync,
  request: IncomingMessage,
  response: ServerResponse,
  user: User | null,
  secure: boolean,
) {
  const secret = user ? randomBytes(32).toString('hex') : ''
  transaction(db, () => {
    db.prepare('DELETE FROM sessions WHERE hash=? OR expires<=?').run(
      sessionHash(request),
      Date.now(),
    )
    if (user)
      db.prepare('INSERT INTO sessions (hash,userId,expires) VALUES (?,?,?)').run(
        digest(secret),
        user.id,
        Date.now() + sessionLifetime * 1000,
      )
  })
  setCookie(response, secret, secure)
}

// Extends a session in use, at most once a day. The secret stays the same so parallel tabs keep working.
export function renewSession(
  db: DatabaseSync,
  request: IncomingMessage,
  response: ServerResponse,
  secure: boolean,
) {
  const now = Date.now()
  const expires = now + sessionLifetime * 1000
  const { changes } = db
    .prepare('UPDATE sessions SET expires=? WHERE hash=? AND expires>? AND expires<=?')
    .run(expires, sessionHash(request), now, expires - 24 * 60 * 60 * 1000)
  if (changes) setCookie(response, sessionSecret(request), secure)
}

function setCookie(response: ServerResponse, secret: string, secure: boolean) {
  response.setHeader(
    'Set-Cookie',
    `julebrus_session=${secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${secret ? sessionLifetime : 0}${secure ? '; Secure' : ''}`,
  )
}

// Bound scrypt work before hashing, including concurrent attempts with the same source address. Behind a `proxy`
// all its visitors together have a limit too, since some proxies pass on an address the visitor made up.
export function loginLimiter() {
  const attempts = new Map<string, { count: number; until: number }>()
  let lastSweep = 0
  return (ip: string, proxy: string | null) => {
    const now = Date.now()
    if (now - lastSweep > 60_000) {
      for (const [address, attempt] of attempts) if (attempt.until <= now) attempts.delete(address)
      lastSweep = now
    }
    const limits: [string, number][] = [[ip, 12]]
    if (proxy) limits.push(['proxy ' + proxy, 60])
    const counted = limits.map(([key, max]) => {
      let attempt = attempts.get(key)
      if (!attempt || attempt.until <= now) {
        attempt = { count: 0, until: now + 15 * 60_000 }
        attempts.set(key, attempt)
      }
      requireValue(attempt.count < max, 429, 'For mange innloggingsforsøk. Prøv igjen om 15 minutter.')
      return attempt
    })
    for (const attempt of counted) attempt.count++
    return () => {
      for (const attempt of counted) attempt.count = Math.max(0, attempt.count - 1)
    }
  }
}
