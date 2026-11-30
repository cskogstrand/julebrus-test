import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import type { User } from '../shared/types.ts'
import { field, requireValue, transaction } from './store.ts'
import type { Body } from './store.ts'

const sessionLifetime = 14 * 24 * 60 * 60
const publicColumns = 'u.id,u.name,u.username,u.role'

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

export async function createAccount(
  db: DatabaseSync,
  data: Body,
  setup: boolean,
  authorize?: () => void,
): Promise<User> {
  const name = field(data.name, 'navn', 80)
  const username = field(data.username, 'brukernavn', 64).toLocaleLowerCase('nb')
  const password = data.password
  requireValue(
    /^[a-z0-9æøå_.@-]{2,64}$/u.test(username),
    400,
    'Brukernavnet må ha 2–64 bokstaver, tall eller tegnene . @ _ -.',
  )
  requireValue(
    typeof password === 'string' && password.length >= 10 && password.length <= 256,
    400,
    'Passordet må ha 10–256 tegn.',
  )
  const role = setup ? 'admin' : (data.role ?? 'user')
  requireValue(role === 'user' || role === 'admin', 400, 'Ugyldig rolle.')
  const salt = randomBytes(16).toString('hex')
  const key = await passwordKey(password, salt)
  const user: User = { id: randomUUID(), name, username, role }
  return transaction(db, () => {
    // A reset can invalidate the administrator's session while scrypt is running.
    authorize?.()
    requireValue(!setup || needsSetup(db), 409, 'Administrator er allerede opprettet.')
    requireValue(
      !db.prepare('SELECT 1 FROM users WHERE username=?').get(username),
      409,
      'Brukernavnet er opptatt.',
    )
    db.prepare('INSERT INTO users (id,name,username,role,passwordHash) VALUES (?,?,?,?,?)').run(
      user.id,
      name,
      username,
      role,
      salt + ':' + key.toString('hex'),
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
  const [salt, hash] = row
    ? String(row.passwordHash).split(':')
    : ['unknown-account', '0'.repeat(128)]
  const key = await passwordKey(data.password, salt)
  requireValue(
    timingSafeEqual(key, Buffer.from(hash, 'hex')) && row,
    401,
    'Feil brukernavn eller passord.',
  )
  return {
    id: String(row.id),
    name: String(row.name),
    username: String(row.username),
    role: row.role as User['role'],
  }
}

export function sessionHash(request: IncomingMessage) {
  const secret = /(?:^|;\s*)julebrus_session=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.cookie ?? '',
  )?.[1]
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

export function tokenUser(db: DatabaseSync, request: IncomingMessage): User {
  const token = /^Bearer (jb_[a-f0-9]{64})$/i.exec(request.headers.authorization ?? '')?.[1]
  const row =
    token &&
    db
      .prepare(`SELECT ${publicColumns} FROM users u JOIN tokens t ON t.userId=u.id WHERE t.hash=?`)
      .get(digest(token))
  requireValue(row, 401, 'En gyldig lesetilgang kreves.')
  return row as unknown as User
}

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
  response.setHeader(
    'Set-Cookie',
    `julebrus_session=${secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${user ? sessionLifetime : 0}${secure ? '; Secure' : ''}`,
  )
}

// Bound scrypt work before hashing, including concurrent attempts with the same source address.
export function loginLimiter() {
  const attempts = new Map<string, { count: number; until: number }>()
  let lastSweep = 0
  return (ip: string) => {
    const now = Date.now()
    if (now - lastSweep > 60_000) {
      for (const [address, attempt] of attempts) if (attempt.until <= now) attempts.delete(address)
      lastSweep = now
    }
    let attempt = attempts.get(ip)
    if (!attempt || attempt.until <= now) {
      attempt = { count: 0, until: now + 15 * 60_000 }
      attempts.set(ip, attempt)
    }
    requireValue(attempt.count < 12, 429, 'For mange innloggingsforsøk. Prøv igjen om 15 minutter.')
    attempt.count++
    return () => {
      attempt.count = Math.max(0, attempt.count - 1)
    }
  }
}
