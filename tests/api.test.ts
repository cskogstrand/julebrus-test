import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { createAccount, loginLimiter, signPicture } from '../server/auth.ts'
import { importDatabase } from '../server/database-transfer.ts'
import { createApp } from '../server/index.ts'
import { openStore } from '../server/store.ts'
import type { AppState, TasteTest } from '../shared/types.ts'
import { osloToday } from '../shared/date.ts'
import { defaultSodaOptions } from '../shared/options.ts'
import { standings } from '../shared/ranking.ts'
import {
  avatarUrl,
  jpegPrefix,
  maxPhotoBytes,
  photoUrl,
  productPhotoUrl,
} from '../shared/photo.ts'

async function start(databasePath: string, publicOrigin?: string) {
  const { server } = createApp({ databasePath, publicOrigin, setupKey: 'local-test-key' })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return { server, base: 'http://127.0.0.1:' + (server.address() as AddressInfo).port }
}

async function stop(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
    server.closeIdleConnections()
  })
}

function client(base: string) {
  let cookie = ''
  async function send(path: string, body?: object, token?: string) {
    const headers: Record<string, string> = {}
    if (body) headers['content-type'] = 'application/json'
    if (token) headers.authorization = 'Bearer ' + token
    else if (cookie) headers.cookie = cookie
    const response = await fetch(base + '/api' + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
    const received = response.headers.get('set-cookie')
    if (received) {
      assert.match(received, /HttpOnly/)
      cookie = received.split(';')[0]
    }
    return { status: response.status, value: await response.json() }
  }
  async function ok(path: string, body?: object, token?: string) {
    const result = await send(path, body, token)
    assert.ok(
      result.status >= 200 && result.status < 300,
      `${path} failed: ${JSON.stringify(result)}`,
    )
    return result.value
  }
  return {
    send,
    ok,
    state: async () => (await ok('/state')) as AppState,
    photo: (testId: string, photoId: string) =>
      fetch(base + photoUrl(testId, photoId), { headers: { cookie } }),
    productPhoto: (productId: string, photoId: string) =>
      fetch(base + productPhotoUrl(productId, photoId), { headers: { cookie } }),
    avatar: (userId: string, hash: string) =>
      fetch(base + avatarUrl(userId, hash), { headers: { cookie } }),
    events: (signal?: AbortSignal) => fetch(base + '/api/events', { headers: { cookie }, signal }),
  }
}

const adminAccount = { name: 'Testleder', username: 'leder', password: 'lokalt testpassord' }
const account = { name: 'Deltaker', username: 'deltaker', password: 'langt testpassord' }
const organizer = { ...account, name: 'Arrangør', username: 'arrangor' }
const testData = { name: 'Advent', startDate: '2026-12-01', endDate: '2026-12-24' }
const bytes = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCRADKW/9k=',
  'base64',
)
const photo = jpegPrefix + bytes.toString('base64')
// Same JPEG with a comment segment, giving the replacement its own image ID.
const replacement =
  jpegPrefix +
  Buffer.concat([
    bytes.subarray(0, 2),
    Buffer.from('fffe000361', 'hex'),
    bytes.subarray(2),
  ]).toString('base64')

// An administrator, a test leader without the admin role, and an ordinary account.
async function family(base: string) {
  const admin = client(base),
    owner = client(base),
    member = client(base)
  await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
  await admin.ok('/users', organizer)
  const { id: memberId } = await admin.ok('/users', account)
  await owner.ok('/login', organizer)
  await member.ok('/login', account)
  return { admin, owner, member, memberId: memberId as string }
}

function day(offset: number) {
  const date = new Date(osloToday())
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

test('en økt i bruk fornyes, men en utløpt økt gjør ikke det', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-api-'))
  const path = join(dir, 'sessions.sqlite')
  const { base, server } = await start(path)
  const db = new DatabaseSync(path)
  try {
    const setup = await fetch(base + '/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...adminAccount, setupKey: 'local-test-key' }),
    })
    const cookie = setup.headers.get('set-cookie')!.split(';')[0]
    const open = async () => {
      const response = await fetch(base + '/api/state', { headers: { cookie } })
      const { user } = (await response.json()) as AppState
      return { user, renewed: response.headers.get('set-cookie') }
    }
    const expire = (at: number) => db.prepare('UPDATE sessions SET expires=?').run(at)
    const day = 24 * 60 * 60 * 1000

    assert.equal((await open()).renewed, null)

    expire(Date.now() + day)
    const { user, renewed } = await open()
    assert.ok(user)
    assert.equal(renewed?.split(';')[0], cookie)
    assert.match(renewed!, /HttpOnly; SameSite=Strict; Path=\/; Max-Age=1209600/)
    const { expires } = db.prepare('SELECT expires FROM sessions').get() as { expires: number }
    assert.ok(expires > Date.now() + 13 * day)

    expire(Date.now() - 1)
    assert.deepEqual(await open(), { user: null, renewed: null })
  } finally {
    db.close()
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('åpne skjermer hører straks når noen lagrer', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-api-'))
  const { base, server } = await start(join(dir, 'events.sqlite'))
  const abort = new AbortController()
  try {
    const owner = client(base),
      member = client(base)
    assert.equal((await member.events()).status, 401)
    await owner.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    await owner.ok('/users', account)
    await member.ok('/login', { username: account.username, password: account.password })
    const stream = await member.events(abort.signal)
    assert.equal(stream.headers.get('content-type'), 'text/event-stream')
    const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader()
    assert.match((await reader.read()).value!, /^: open/)
    await owner.ok('/users', { ...account, username: 'annen', name: 'Annen' })
    assert.match((await reader.read()).value!, /data: change/)
  } finally {
    abort.abort()
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('brusbilder hører til produktet, med luken som peker på et av dem', async () => {
  const { server, base } = await start(':memory:')
  // The first day has opened and the last has not, whatever today's date is.
  const testData = { name: 'Advent', startDate: day(-1), endDate: day(5) }
  try {
    const owner = client(base),
      member = client(base),
      anonymous = client(base)
    await owner.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    const user = await owner.ok('/users', account)
    await member.ok('/login', account)
    const soda = { brand: 'Oskar Sylte', productName: 'Julebrus', color: 'Lilla' }
    const old = await owner.ok('/tests', {
      name: '2025',
      startDate: '2025-12-01',
      endDate: '2025-12-24',
    })
    const { id } = await owner.ok('/tests', testData)
    const oldPath = '/tests/' + old.id + '/entries'
    const path = '/tests/' + id + '/entries'
    const sodaIn = async (testId: string, who = owner) =>
      (await who.state()).tests.find((t) => t.id === testId)!.entries[0]
    const productOf = async (who = owner) =>
      (await who.state()).products.find((p) => p.brand === 'Oskar Sylte')!

    // A door's photo joins its product's photos, dated by the door.
    const before = await owner.ok(oldPath, { ...soda, date: '2025-12-08', photo })
    let product = await productOf()
    const photoId = (await sodaIn(old.id)).photoId!
    assert.deepEqual(product.photos, [
      { id: photoId, date: '2025-12-08', testId: old.id, entryId: before.id },
    ])
    const fetched = await owner.productPhoto(product.id, photoId)
    assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), bytes)
    assert.equal((await anonymous.productPhoto(product.id, photoId)).status, 401)
    assert.equal((await member.productPhoto(product.id, photoId)).status, 404)

    // The same soda in a newer calendar has no photo of its own until it gets one, which is then
    // the product photo. The older door keeps pointing at its own.
    const now = await owner.ok(path, { ...soda, date: testData.startDate })
    assert.equal((await sodaIn(id)).photoId, undefined)
    const edit = { ...soda, id: now.id, date: testData.startDate }
    await owner.ok(path, { ...edit, photo: replacement })
    const replacementId = (await sodaIn(id)).photoId!
    product = await productOf()
    assert.deepEqual(
      product.photos!.map((p) => p.id),
      [replacementId, photoId],
    )
    assert.equal((await sodaIn(old.id)).photoId, photoId)

    // A participant sees only the photos of sodas they can see: not the 2025 calendar's, and not a
    // door that has not opened yet.
    await owner.ok('/tests/' + id + '/participants', { userId: user.id })
    assert.deepEqual(
      (await productOf(member)).photos!.map((p) => p.id),
      [replacementId],
    )
    assert.equal((await member.productPhoto(product.id, replacementId)).status, 200)
    assert.equal((await member.productPhoto(product.id, photoId)).status, 404)
    await owner.ok(path, { brand: 'Hemmelig', productName: 'Brus', date: testData.endDate, photo })
    const secret = (await owner.state()).products.find((p) => p.brand === 'Hemmelig')!
    assert.ok(!(await member.state()).products.some((p) => p.id === secret.id))
    assert.equal((await member.productPhoto(secret.id, photoId)).status, 404)

    assert.equal((await member.send(path, { ...edit, photo: null })).status, 403)
    for (const invalid of ['https://invalid.test', jpegPrefix + 'bmVp']) {
      assert.equal((await owner.send(path, { ...edit, photo: invalid })).status, 400)
    }
    assert.equal(
      (await owner.send(path, { ...edit, photo: jpegPrefix + 'A'.repeat(maxPhotoBytes * 2) }))
        .status,
      413,
    )

    // The export carries the product photos, and the doors find theirs again after an import.
    const backup = await owner.ok('/admin/export')
    assert.equal(backup.version, 3)
    assert.ok(backup.tests.every((item: { photos?: object }) => !item.photos))
    assert.equal(
      backup.productPhotos.find((p: { id: string }) => p.id === photoId).jpeg,
      photo,
    )
    assert.equal((await owner.ok('/admin/import', backup)).skippedTests, 2)
    const changed = structuredClone(backup)
    changed.productPhotos = changed.productPhotos.filter((p: { id: string }) => p.id !== photoId)
    assert.equal((await owner.send('/admin/import', changed)).status, 400)

    // Removing a door's photo only stops it pointing there; the product keeps the photo.
    await owner.ok(oldPath, { ...soda, id: before.id, date: '2025-12-08', photo: null })
    assert.equal((await sodaIn(old.id)).photoId, undefined)
    assert.equal((await productOf()).photos!.length, 2)

    // An administrator adds a photo on the product, dated today, so it becomes the product photo,
    // and deletes photos for good. Doors that showed one fall back on the product photo.
    const products = '/admin/products/' + product.id
    const large = Buffer.concat([
      bytes.subarray(0, -2),
      Buffer.alloc(maxPhotoBytes - bytes.length),
      bytes.subarray(-2),
    ])
    const added = await owner.ok(products, { photo: jpegPrefix + large.toString('base64') })
    assert.deepEqual((await productOf()).photos![0], { id: added.photoId, date: osloToday() })
    await owner.ok(products, { removePhoto: added.photoId })
    await owner.ok(products, { removePhoto: replacementId })
    assert.equal((await sodaIn(id)).photoId, undefined)
    assert.deepEqual(
      (await productOf()).photos!.map((p) => p.id),
      [photoId],
    )
    assert.equal((await owner.send(products, { removePhoto: replacementId })).status, 404)

    // The header picture is the test's own, and goes with the export.
    await owner.ok('/tests/' + id, { ...testData, photo: jpegPrefix + large.toString('base64') })
    const headerId = (await owner.state()).tests.find((t) => t.id === id)!.photoId!
    assert.equal((await owner.photo(id, headerId)).status, 200)
    const withHeader = await owner.ok('/admin/export')
    assert.ok(withHeader.tests.find((item: { test: TasteTest }) => item.test.id === id).photos[headerId])
    await owner.ok('/tests/' + id, { ...testData, photo: null })
    assert.equal((await owner.photo(id, headerId)).status, 404)

    await owner.ok('/admin/clear', { confirmation: 'SLETT ALT' })
    await owner.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    await owner.ok('/admin/import', backup)
    assert.equal((await sodaIn(old.id)).photoId, photoId)
    assert.equal((await sodaIn(id)).photoId, replacementId)
    product = await productOf()
    assert.equal((await owner.productPhoto(product.id, replacementId)).status, 200)
  } finally {
    await stop(server)
  }
})

test('eldre databaser får brusbildene flyttet til produktene', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-bilder-'))
  try {
    for (const legacy of [false, true]) {
      const file = join(dir, legacy + '.sqlite')
      let db = openStore(file)
      const doc = (photoId: string) => ({
        id: 't1',
        name: '2025',
        startDate: '2025-12-01',
        endDate: '2025-12-24',
        reveal: 'open',
        photoId: 'header',
        ownerId: null,
        participants: [],
        entries: [
          { id: 'e1', name: 'A B', date: '2025-12-08', bonus: false, color: '', sugar: '', container: '', productId: 'p1', photoId },
        ],
        scores: [],
        activity: [],
      })
      db.prepare("INSERT INTO products VALUES ('p1','A','B','','','')").run()
      db.prepare('INSERT INTO tests (id, document) VALUES (?, ?)').run('t1', JSON.stringify(doc('x')))
      db.prepare("INSERT INTO photos VALUES ('t1','x',?), ('t1','header',?)").run(bytes, bytes)
      db.exec('DROP TABLE product_photos')
      // The development build's table: one photo per product, the soda pointing at it.
      if (legacy) {
        db.exec(
          'CREATE TABLE product_photos (productId TEXT PRIMARY KEY, id TEXT NOT NULL, jpeg BLOB NOT NULL)',
        )
        db.prepare("INSERT INTO product_photos VALUES ('p1','y',?)").run(bytes)
        db.prepare('UPDATE tests SET document = ?').run(JSON.stringify(doc('y')))
      }
      db.close()
      db = openStore(file)
      assert.deepEqual(
        db.prepare('SELECT productId, id, date, testId, entryId FROM product_photos').all().map((r) => ({ ...r })),
        [
          legacy
            ? { productId: 'p1', id: 'y', date: '2025-12-08', testId: null, entryId: null }
            : { productId: 'p1', id: 'x', date: '2025-12-08', testId: 't1', entryId: 'e1' },
        ],
      )
      // Of the test's own photos, only the header picture is left.
      assert.deepEqual(db.prepare('SELECT id FROM photos').all().map((r) => r.id), ['header'])
      db.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('oppsett, to registreringsmåter, rettigheter, kalender, import, varig lagring og tilbakekalling', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-api-'))
  const database = join(dir, 'persistent.sqlite')
  let { base, server } = await start(database)
  try {
    const owner = client(base),
      member = client(base),
      outsider = client(base)
    assert.deepEqual(await owner.state(), {
      user: null,
      setupRequired: true,
      options: defaultSodaOptions,
      products: [],
      tests: [],
      users: [],
      tokens: [],
    })
    assert.equal((await owner.send('/setup', { ...adminAccount, setupKey: 'feil' })).status, 403)
    await owner.ok('/setup', { ...adminAccount, setupKey: 'local-test-key', role: 'user' })
    assert.equal((await owner.state()).user?.role, 'admin')
    assert.equal(
      (await outsider.send('/setup', { ...account, setupKey: 'local-test-key' })).status,
      409,
    )

    const { id: userId } = await owner.ok('/users', account)
    await owner.ok('/users', { ...account, username: 'utenfor', name: 'Utenfor' })
    assert.equal((await member.send('/login', { ...account, password: 'feil' })).status, 401)
    await member.ok('/login', { username: 'DELTAKER', password: account.password })
    await outsider.ok('/login', { username: 'utenfor', password: account.password })
    assert.equal((await member.send('/users', { ...account, username: 'annen' })).status, 403)
    assert.ok((await member.state()).users.every((u) => u.username && !('role' in u)))
    assert.equal((await owner.send('/tests', { ...testData, startDate: '2026-02-30' })).status, 400)
    // Open, so the participant can score whatever today's date is.
    const { id } = await owner.ok('/tests', { ...testData, reveal: 'open' })
    const path = '/tests/' + id
    assert.equal((await outsider.state()).tests.length, 0)
    assert.equal((await outsider.send(path + '/scores', {})).status, 404)
    const { id: pid } = await owner.ok(path + '/participants', { userId })
    const { id: guestId } = await owner.ok(path + '/participants', { name: 'Gjest' })
    assert.equal((await member.state()).tests.length, 1)
    assert.equal(
      (await member.send(path + '/entries', { name: 'Privat', date: '2026-12-01' })).status,
      403,
    )
    const entry = { name: 'Rød flaske', date: '2026-12-01', bonus: false }
    const { id: entryId } = await owner.ok(path + '/entries', entry)
    assert.equal((await owner.send(path + '/entries', entry)).status, 409)
    const { id: bonusId } = await owner.ok(path + '/entries', {
      ...entry,
      name: 'Brun bonus',
      bonus: true,
    })
    assert.equal((await owner.send(path, { ...testData, startDate: '2026-12-02' })).status, 400)
    assert.equal(
      (await owner.send(path + '/entries', { ...entry, date: '2026-12-25' })).status,
      400,
    )
    assert.equal((await owner.send(path + '/entries', { ...entry, id: bonusId })).status, 409)
    const score = { entryId, participantId: pid, taste: 7, texture: 8, christmas: 9 }
    assert.equal(
      (await member.send(path + '/scores', { ...score, participantId: guestId })).status,
      403,
    )
    assert.equal((await member.send(path + '/scores', { ...score, christmas: null })).status, 400)
    assert.equal((await member.send(path + '/scores', { ...score, taste: 10.1 })).status, 400)
    // Sitting out: a participant for themselves, the leader for anyone; undone, or cleared by scoring.
    const seat = { entryId, participantId: pid }
    const skips = async () => (await member.state()).tests[0].skips ?? []
    const skip = (who: typeof member, body: object) => who.send(path + '/scores', body)
    assert.equal((await skip(member, { ...seat, participantId: guestId, skip: true })).status, 403)
    assert.equal((await skip(member, { ...seat, skip: 'ja' })).status, 400)
    await member.ok(path + '/scores', { ...seat, skip: true })
    await member.ok(path + '/scores', { ...seat, skip: true })
    assert.deepEqual(await skips(), [seat])
    await owner.ok(path + '/scores', { ...seat, skip: false })
    assert.deepEqual(await skips(), [])
    await member.ok(path + '/scores', { ...seat, skip: true })
    await member.ok(path + '/scores', { ...score, taste: 0 })
    assert.deepEqual(await skips(), [])
    // Their own points a participant may clear until the table is done; the guest is still missing.
    await owner.ok(path + '/scores', { ...score, participantId: guestId })
    assert.equal((await skip(member, { ...seat, participantId: guestId, skip: true })).status, 403)
    assert.equal((await skip(member, { ...seat, skip: false })).status, 409)
    await member.ok(path + '/scores', { ...seat, skip: true, previous: { ...score, taste: 0, positive: '', negative: '' } })
    assert.deepEqual(await skips(), [seat])
    assert.ok(!(await member.state()).tests[0].scores.some((s) => s.participantId === pid))
    await member.ok(path + '/scores', { ...score, taste: 0 })
    const ownerSeat = (await owner.state()).tests[0].participants[0].id
    await owner.ok(path + '/scores', { entryId, participantId: ownerSeat, skip: true })
    const locked = await skip(member, { ...seat, skip: true })
    assert.equal(locked.status, 403)
    assert.match(locked.value.error, /Be testlederen \S+ rette dem/)
    assert.ok((await member.state()).tests[0].scores.some((s) => s.participantId === pid))
    await owner.ok(path + '/scores', { entryId, participantId: ownerSeat, skip: false })
    await owner.ok(path + '/scores', { entryId, participantId: guestId, skip: true })
    await owner.ok(path + '/scores', { entryId, participantId: guestId, skip: false })
    // The leader can clear saved points and seat the participant out instead.
    await owner.ok(path + '/scores', { ...seat, skip: true })
    assert.deepEqual(await skips(), [seat])
    assert.ok(!(await member.state()).tests[0].scores.some((s) => s.participantId === pid))
    await member.ok(path + '/scores', { ...score, taste: 0 })
    await member.ok(path + '/scores', { ...score, taste: 0, positive: 'Frisk' })
    assert.equal(
      (await member.state()).tests[0].scores.find((s) => s.participantId === pid)?.positive,
      'Frisk',
    )
    await owner.ok(path + '/scores', { ...score, texture: 7.5, christmas: 9.5 })
    // Lukt is optional, so an earlier score can get it afterwards, and stays when later left out.
    const mine = async () =>
      (await member.state()).tests[0].scores.find((s) => s.participantId === pid)
    assert.equal((await mine())?.smell, undefined)
    assert.equal((await owner.send(path + '/scores', { ...score, smell: 11 })).status, 400)
    await owner.ok(path + '/scores', { ...score, texture: 7.5, christmas: 9.5, smell: 8 })
    await owner.ok(path + '/scores', { ...score, texture: 7.5, christmas: 9.5 })
    assert.equal((await mine())?.smell, 8)
    await owner.ok(path + '/scores', { ...score, participantId: guestId })
    await owner.ok(path + '/scores', { ...score, entryId: bonusId, participantId: guestId })
    const memberTest = (await member.state()).tests[0]
    assert.equal(memberTest.scores.length, 3)
    assert.equal(memberTest.scores.find((s) => s.participantId === pid)?.texture, 7.5)
    const ownerTest = (await owner.state()).tests[0]
    assert.ok(ownerTest.activity.some((a) => a.text.includes('på vegne av Gjest')))
    // Points stay sealed until the whole table has scored: the rest sit out, so both sodas rank.
    const leaderSeat = (await owner.state()).tests.find((t) => t.id === id)!.participants[0].id
    for (const [e, who] of [[entryId, leaderSeat], [bonusId, leaderSeat], [bonusId, pid]])
      await owner.ok(path + '/scores', { entryId: e, participantId: who, skip: true })
    const secondId = (await outsider.ok('/tests', testData)).id
    assert.ok(!(await member.state()).tests.some((t) => t.id === secondId))
    const outsiderId = (await outsider.state()).user!.id
    await owner.ok(path + '/participants', { id: guestId, userId: outsiderId })
    assert.equal(
      (await outsider.state()).tests
        .find((t) => t.id === id)
        ?.scores.filter((s) => s.participantId === guestId).length,
      2,
    )

    const { id: tokenId, token } = await member.ok('/tokens', { name: 'Familiedashboard' })
    assert.equal((await member.send('/v1/tests')).status, 401)
    assert.equal((await member.send('/tests', testData, token)).status, 401)
    assert.equal((await member.send('/v1/tests', testData, token)).status, 405)
    assert.deepEqual(
      (await member.ok('/v1/tests', undefined, token)).tests.map((t: TasteTest) => t.id),
      [id],
    )
    assert.equal((await member.send('/v1/tests/' + secondId, undefined, token)).status, 404)
    const detail = await member.ok('/v1/tests/' + id, undefined, token)
    assert.equal(detail.calendar[1].bonus, true)
    assert.equal(
      (await member.ok('/v1/tests/' + id + '/calendar', undefined, token)).calendar.length,
      2,
    )
    const rankings = await member.ok('/v1/tests/' + id + '/leaderboard', undefined, token)
    assert.deepEqual(
      rankings.leaderboard.map((row: { rank: number; average: number }) => [row.rank, row.average]),
      [
        [1, 8],
        [2, 8],
      ],
    )
    assert.equal(rankings.winners.length, 1)
    assert.equal((await outsider.send('/tokens/' + tokenId + '/revoke', {})).status, 404)
    await member.ok('/tokens/' + tokenId + '/revoke', {})
    assert.equal((await member.send('/v1/tests', undefined, token)).status, 401)
    await member.ok('/logout', {})
    assert.equal((await member.state()).user, null)

    await stop(server)
    const restarted = await start(database)
    base = restarted.base
    server = restarted.server
    const reopened = client(base)
    await reopened.ok('/login', adminAccount)
    const persisted = (await reopened.state()).tests.find((t) => t.id === id)
    assert.deepEqual(persisted?.scores, ownerTest.scores)
    assert.equal(persisted?.entries.find((e) => e.id === bonusId)?.bonus, true)
  } finally {
    if (server.listening) await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('rangering inkluderer null og ser bort fra bruser uten vurderinger', () => {
  const entries = ['uten', 'null', 'delt1', 'delt2', 'siste'].map((id) => ({
    id,
    name: id,
    date: '2026-12-01',
    color: '',
    container: '',
    sugar: '',
    bonus: false,
  }))
  const scores = [
    ['null', 0],
    ['delt1', 9],
    ['delt2', 9],
    ['siste', 7],
  ].map(([id, points]) => ({
    entryId: String(id),
    participantId: 'abc',
    taste: Number(points),
    texture: Number(points),
    christmas: Number(points),
    positive: '',
    negative: '',
  }))
  const result = standings({
    id: 'test',
    name: 'Test',
    startDate: '2026-12-01',
    endDate: '2026-12-02',
    reveal: 'hidden',
    participants: [],
    activity: [],
    ownerId: 'owner',
    entries,
    scores,
  })
  assert.deepEqual(
    result.map((row) => [row.name, row.rank]),
    [
      ['delt1', 1],
      ['delt2', 1],
      ['siste', 3],
      ['null', 4],
    ],
  )
})

test('samtidige oppsett og innlegginger bevarer én administrator og én ordinær brus per dato', async () => {
  const { server, base } = await start(':memory:')
  const first = client(base)
  const second = client(base)
  try {
    const setup = { ...adminAccount, setupKey: 'local-test-key' }
    const results = await Promise.all([
      first.send('/setup', setup),
      second.send('/setup', { ...setup, username: 'andre' }),
    ])
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
    const admin = results[0].status === 200 ? first : second
    assert.equal((await admin.state()).users.length, 1)
    await admin.ok('/users', account)
    const organizer = client(base)
    await organizer.ok('/login', account)
    const { id } = await organizer.ok('/tests', testData)
    const path = '/tests/' + id
    const [entryA, entryB] = await Promise.all([
      organizer.send(path + '/entries', { name: 'Første', date: testData.startDate }),
      organizer.send(path + '/entries', { name: 'Andre', date: testData.startDate }),
    ])
    assert.deepEqual([entryA.status, entryB.status].sort(), [200, 409])
    const test = (await organizer.state()).tests[0]
    assert.equal(test.entries.length, 1)
    const entryId = test.entries[0].id
    const { id: guestId } = await organizer.ok(path + '/participants', { name: 'Gjest' })
    const score = { entryId, taste: 0, texture: 0, christmas: 0 }
    await Promise.all([
      organizer.ok(path + '/scores', { ...score, participantId: test.participants[0].id }),
      organizer.ok(path + '/scores', { ...score, participantId: guestId }),
    ])
    assert.equal((await organizer.state()).tests[0].scores.length, 2)
    // A test leader who is not an administrator can still change saved points.
    await organizer.ok(path + '/scores', { ...score, taste: 5, participantId: guestId })
  } finally {
    await stop(server)
  }
})

test('administrator eksporterer JSON, tømmer databasen og importerer filen etter nytt oppsett', async () => {
  const { server, base } = await start(':memory:')
  try {
    const admin = client(base)
    const member = client(base)
    const anonymous = client(base)
    const clear = { confirmation: 'SLETT ALT' }
    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    await admin.ok('/users', account)
    await member.ok('/login', account)
    const { token } = await admin.ok('/tokens', { name: 'Testnøkkel' })
    // A calendar with a source, no owner and scores from before smell, as older databases hold.
    const old: TasteTest = {
      id: 'gammel',
      ownerId: null,
      name: 'Gammel smaking',
      startDate: '2025-12-01',
      endDate: '2025-12-02',
      reveal: 'hidden',
      participants: [{ id: 'gjest', name: 'Gjest', userId: null }],
      entries: [
        { id: 'a', name: 'Fjellbrus julebrus', date: '2025-12-01', bonus: false, color: 'Rød', sugar: 'Ja', container: '' },
        { id: 'b', name: 'Tindebrus', date: '2025-12-02', bonus: false, color: '', sugar: '', container: '' },
      ],
      scores: ['a', 'b'].map((entryId) => ({
        entryId, participantId: 'gjest', taste: 6.5, texture: 5, christmas: 4, positive: 'God', negative: '',
      })),
      activity: [],
    }
    const file = {
      format: 'brusklubben',
      version: 1,
      exportedAt: new Date().toISOString(),
      users: [],
      tests: [{ source: 'workbook-2025', test: old }],
    }
    assert.deepEqual(await admin.ok('/admin/import', file), { importedTests: 1, skippedTests: 0 })

    for (const [path, body] of [
      ['/admin/export', undefined],
      ['/admin/import', {}],
      ['/admin/clear', clear],
    ] as const) {
      assert.equal((await anonymous.send(path, body)).status, 401)
      assert.equal((await member.send(path, body)).status, 403)
      assert.equal((await anonymous.send(path, body, token)).status, 401)
    }
    const backup = await admin.ok('/admin/export')
    assert.equal(backup.version, 1)
    assert.equal(backup.tests.length, 1)
    assert.equal((await admin.send('/admin/clear', { confirmation: '' })).status, 400)
    assert.equal(backup.tests[0].source, 'workbook-2025')
    assert.equal((await admin.state()).tests[0].id, old.id)
    assert.equal((await admin.ok('/admin/import', backup)).skippedTests, 1)
    assert.deepEqual(await admin.ok('/admin/clear', clear), { ok: true, setupRequired: true })
    assert.equal((await member.state()).user, null)
    assert.equal((await admin.state()).setupRequired, true)
    assert.equal((await admin.send('/v1/tests', undefined, token)).status, 401)
    assert.equal((await admin.send('/login', adminAccount)).status, 401)

    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    assert.deepEqual((await admin.state()).tests, [])
    assert.deepEqual(await admin.ok('/admin/import', backup), { importedTests: 1, skippedTests: 0 })
    const restored = (await admin.state()).tests[0]
    assert.deepEqual(restored.entries.map((e) => e.name), ['Fjellbrus Julebrus', 'Tindebrus Julebrus'])
    assert.deepEqual(restored.scores, old.scores)
    assert.equal(standings(restored)[0].count, 1)
    assert.equal(restored.ownerId, (await admin.state()).user?.id)
  } finally {
    await stop(server)
  }
})

test('appen leser sin egen eksport også når bildene fyller mer enn 32 MB', async () => {
  const { server, base } = await start(':memory:')
  try {
    const admin = client(base)
    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    const soda = { brand: 'Merke', color: '', sugar: '', container: '' }
    const products = Array.from({ length: 70 }, (_, i) => ({ id: 'p' + i, name: 'Brus ' + i, ...soda }))
    const file = {
      format: 'brusklubben',
      version: 3,
      exportedAt: new Date().toISOString(),
      users: [{ id: 'gammel', username: 'noen' }],
      products,
      productPhotos: products.map(({ id }) => {
        const jpeg = Buffer.concat([Buffer.from('ffd8ff', 'hex'), randomBytes(maxPhotoBytes - 5), Buffer.from('ffd9', 'hex')])
        const hash = createHash('sha256').update(jpeg).digest('hex')
        return { productId: id, id: hash, date: '2026-12-01', jpeg: jpegPrefix + jpeg.toString('base64') }
      }),
      tests: [{
        source: null,
        test: {
          ...testData, id: 'stor', ownerId: 'gammel', participants: [], scores: [], activity: [],
          entries: products.map(({ id, name }) => ({
            id: 'e' + id, productId: id, name, date: '2026-12-01', bonus: true, color: '', sugar: '', container: '',
          })),
        },
      }],
    }
    assert.deepEqual(await admin.ok('/admin/import', file), { importedTests: 1, skippedTests: 0 })
    const backup = await admin.ok('/admin/export')
    assert.ok(JSON.stringify(backup).length > 32 * 1024 * 1024)
    assert.deepEqual(await admin.ok('/admin/import', backup), { importedTests: 0, skippedTests: 1 })
  } finally {
    await stop(server)
  }
})

test('kommende bruser holdes skjult for deltakere til dagen kommer, unntatt med kikk eller åpen kalender', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-luker-'))
  const database = join(dir, 'luker.sqlite')
  const { server, base } = await start(database)
  try {
    const { admin, owner, member, memberId } = await family(base)
    const period = { name: 'Luker', startDate: day(-2), endDate: day(3) }
    for (const reveal of ['synlig', null, true]) {
      assert.equal((await owner.send('/tests', { ...period, reveal })).status, 400)
    }
    const { id } = await owner.ok('/tests', period)
    const path = '/tests/' + id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: guestId } = await owner.ok(path + '/participants', { name: 'Gjest' })
    const add = async (name: string, offset: number, extra = {}): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset), ...extra })).id
    const past = await add('Gårsdagens brus', -1)
    const current = await add('Dagens brus', 0)
    const future = await add('Hemmelig brus', 1, { color: 'Rød', sugar: 'Ja', photo })
    const bonus = await add('Hemmelig bonus', 1, { bonus: true })
    const score = { taste: 7, texture: 8, christmas: 9 }
    const own = { ...score, participantId: pid }
    await owner.ok(path + '/scores', { ...score, entryId: past, participantId: guestId })
    await owner.ok(path + '/scores', { ...own, entryId: future, positive: 'Hemmelig god' })

    const locked = await member.send(path + '/scores', { ...own, entryId: bonus })
    assert.deepEqual([locked.status, locked.value.error], [403, 'Luken er ikke åpnet ennå.'])
    await member.ok(path + '/scores', { ...own, entryId: current })

    const full = (await owner.state()).tests[0]
    assert.equal(full.reveal, 'hidden')
    assert.deepEqual(
      full.entries.map((e) => e.name),
      ['Gårsdagens brus', 'Dagens brus', 'Hemmelig brus', 'Hemmelig bonus'],
    )
    assert.equal(full.scores.length, 3)
    assert.deepEqual((await admin.state()).tests[0], full)
    const redacted = [future, bonus].map((id) => ({
      id,
      date: day(1),
      bonus: id === bonus,
      name: '',
      color: '',
      sugar: '',
      container: '',
      hidden: true,
    }))
    const seen = (await member.state()).tests[0]
    assert.deepEqual(seen.entries, [...full.entries.slice(0, 2), ...redacted])
    assert.deepEqual(
      seen.scores.map((s) => [s.entryId, s.participantId, s.taste]),
      [[past, guestId, 0], [current, pid, 7]],
    )
    // The log is for the test leader: a renamed soda is still in it under its old name.
    assert.deepEqual(seen.activity, [])
    for (const secret of ['Hemmelig', full.entries[2].photoId!]) {
      assert.ok(JSON.stringify(full).includes(secret))
      assert.ok(!JSON.stringify(seen).includes(secret))
    }

    // The rest of the table sits out, so the scored sodas are unsealed and ranked.
    const leaderSeat = (await owner.state()).tests[0].participants[0].id
    for (const [entryId, participantId] of [
      [past, leaderSeat],
      [past, pid],
      [current, leaderSeat],
      [current, guestId],
      [future, leaderSeat],
      [future, guestId],
    ])
      await owner.ok(path + '/scores', { entryId, participantId, skip: true })
    const { token } = await member.ok('/tokens', { name: 'Familiedashboard' })
    const { token: ownerToken } = await owner.ok('/tokens', { name: 'Testleder' })
    const api = '/v1/tests/' + id
    const whole = full.entries.map(({ photoId, ...entry }) => entry)
    assert.deepEqual((await member.ok(api + '/calendar', undefined, token)).calendar, seen.entries)
    assert.deepEqual((await owner.ok(api + '/calendar', undefined, ownerToken)).calendar, whole)
    const detail = await member.ok(api, undefined, token)
    assert.ok(!JSON.stringify(detail).includes('Hemmelig'))
    assert.deepEqual(detail.calendar, seen.entries)
    assert.deepEqual([detail.entryCount, detail.scoreCount], [4, 2])
    assert.deepEqual((await member.ok('/v1/tests', undefined, token)).tests[0].scoreCount, 2)
    const entryIds = (rows: { entryId: string }[]) => rows.map((row) => row.entryId).sort()
    assert.deepEqual(entryIds(detail.leaderboard), [past, current].sort())
    assert.deepEqual(
      entryIds((await member.ok(api + '/leaderboard', undefined, token)).winners),
      [past, current].sort(),
    )
    const ownerDetail = await owner.ok(api, undefined, ownerToken)
    assert.deepEqual([ownerDetail.scoreCount, ownerDetail.leaderboard.length], [3, 3])

    // A participant-level key gives the test leader and administrators the participants' view.
    for (const leader of [owner, admin]) {
      assert.equal((await leader.send('/tokens', { name: 'Feil', access: 'alt' })).status, 400)
      const { token: dash } = await leader.ok('/tokens', { name: 'Kjøkken', access: 'participant' })
      assert.deepEqual((await leader.ok(api + '/calendar', undefined, dash)).calendar, seen.entries)
      assert.equal((await leader.ok(api, undefined, dash)).scoreCount, 2)
    }
    assert.deepEqual(
      (await owner.state()).tokens.map((t) => [t.name, t.access]),
      [
        ['Kjøkken', 'participant'],
        ['Testleder', 'full'],
      ],
    )
    const { token: kitchen } = await owner.ok('/tokens', { name: 'HA', access: 'participant' })
    const ics = async (key: string, password = key) => {
      const basic = Buffer.from('ha:' + password).toString('base64')
      return fetch(base + '/api' + api + '/calendar.ics', {
        headers: { authorization: 'Basic ' + basic },
      })
    }
    const denied = await ics(kitchen, 'jb_feil')
    assert.equal(denied.status, 401)
    assert.match(denied.headers.get('www-authenticate') ?? '', /^Basic realm=/)
    const feed = await ics(kitchen)
    assert.equal(feed.status, 200)
    assert.match(feed.headers.get('content-type') ?? '', /^text\/calendar/)
    const text = await feed.text()
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n') && text.endsWith('END:VCALENDAR\r\n'))
    assert.ok(text.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
    assert.ok(!text.includes('Hemmelig'))
    const unfolded = text.replaceAll('\r\n ', '')
    assert.ok(unfolded.includes('SUMMARY:Skjult brus (bonus)\r\n'))
    assert.ok(unfolded.includes(`DTSTART;VALUE=DATE:${day(0).replaceAll('-', '')}\r\n`))
    assert.ok(unfolded.includes('SUMMARY:Dagens brus\r\nDESCRIPTION:Snitt 8\\,0 av 10 fra 1'))
    assert.equal(text.match(/BEGIN:VEVENT/g)?.length, 4)
    const leaderFeed = await (await ics(ownerToken)).text()
    assert.ok(leaderFeed.includes('SUMMARY:Hemmelig bonus (bonus)'))

    assert.equal((await member.send(path, { ...period, reveal: 'open' })).status, 403)
    assert.equal((await owner.send(path, { ...period, reveal: 'synlig' })).status, 400)
    for (const reveal of ['peek', 'open']) {
      await owner.ok(path, { ...period, reveal })
      // A settings update without reveal keeps the rule.
      await owner.ok(path, period)
      await member.ok(path + '/scores', { ...own, entryId: bonus })
      const all = (await owner.state()).tests[0]
      assert.equal(all.reveal, reveal)
      assert.deepEqual((await member.state()).tests[0], { ...all, activity: [] })
      assert.deepEqual((await member.ok(api + '/calendar', undefined, token)).calendar, whole)
      // A participant-level key keeps peek closed, since a dashboard cannot choose to peek.
      assert.deepEqual(
        (await owner.ok(api + '/calendar', undefined, kitchen)).calendar,
        reveal === 'peek' ? [...whole.slice(0, 2), ...redacted] : whole,
      )
    }
    const { id: openId } = await owner.ok('/tests', { ...period, reveal: 'open' })
    assert.equal((await owner.state()).tests.find((t) => t.id === openId)?.reveal, 'open')

    // A test saved before the rule existed has no reveal and reads as hidden.
    const db = openStore(database)
    db.prepare("UPDATE tests SET document = json_remove(document, '$.reveal') WHERE id = ?").run(id)
    db.close()
    assert.equal((await owner.state()).tests.find((t) => t.id === id)?.reveal, 'hidden')
    assert.deepEqual((await member.state()).tests[0].entries.slice(2), redacted)
    assert.deepEqual(
      (await member.ok(api + '/calendar', undefined, token)).calendar.slice(2),
      redacted,
    )
    const backup = await admin.ok('/admin/export')
    assert.ok(backup.tests.every((item: { test: TasteTest }) => item.test.reveal))
    assert.ok(!JSON.stringify(backup).includes('"hidden":true'))
  } finally {
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('samlet kalenderlagring oppretter, endrer og fjerner bruser i én udelelig operasjon', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', testData)
    const path = '/tests/' + id
    await owner.ok(path + '/participants', { userId: memberId })
    const save = (entries: unknown, as = owner) => as.send(path + '/calendar', { entries })
    const saved = async () => (await owner.state()).tests[0]
    const rows = async () => (await saved()).entries.map(({ photoId, ...entry }) => entry)
    const row = (name: string, date: number, bonus = false) => ({
      name,
      date: '2026-12-' + String(date).padStart(2, '0'),
      bonus,
    })

    assert.equal((await save([row('Første', 1)], client(base))).status, 401)
    assert.equal((await save([row('Første', 1)], member)).status, 403)
    const created = await owner.ok(path + '/calendar', {
      entries: [row('Andre', 2), row('Første', 1), row('Bonus', 1, true)],
    })
    const [second, first, bonus] = created.ids
    assert.equal(created.id, id)
    assert.deepEqual(
      (await rows()).map((e) => [e.id, e.name]),
      [
        [first, 'Første Julebrus'],
        [bonus, 'Bonus Julebrus'],
        [second, 'Andre Julebrus'],
      ],
    )
    assert.equal((await saved()).activity[0].text, 'Arrangør oppdaterte kalenderen: 3 nye.')

    // Photos are set per entry afterwards and survive later batches.
    await owner.ok(path + '/entries', { ...row('Første', 1), id: first, photo })
    await owner.ok(path + '/entries', { ...row('Bonus', 1, true), id: bonus, photo: replacement })
    let before = await saved()
    const [keptPhoto, lostPhoto] = before.entries.map((e) => e.photoId!)
    const same = await owner.ok(path + '/calendar', { entries: (await rows()).reverse() })
    assert.deepEqual(same, { id, ids: [second, bonus, first] })
    assert.deepEqual(await saved(), before)
    // Nothing is saved when one row fails, even though the other rows are valid.
    assert.equal((await save([row('Ny', 3), row('Utenfor', 25)])).status, 400)
    assert.deepEqual(await saved(), before)
    const shot = async (entryId: string, photoId: string) => {
      const entry = (await saved()).entries.find((e) => e.id === entryId)!
      return (await owner.productPhoto(entry.productId!, photoId)).status
    }
    assert.equal(await shot(bonus, lostPhoto), 200)
    const firstProduct = before.entries.find((e) => e.id === first)!.productId!
    const bonusProduct = before.entries.find((e) => e.id === bonus)!.productId!

    const mixed = await owner.ok(path + '/calendar', {
      entries: [
        row('Ny', 3),
        { ...row('Første flaske', 1), id: first, color: 'Rød' },
        { ...row('Andre', 2), id: second },
      ],
    })
    const fresh = (await rows())[2].id
    assert.deepEqual(mixed.ids, [fresh, first, second])
    before = await saved()
    assert.deepEqual(
      before.entries.map((e) => [e.id, e.name, e.color, e.photoId]),
      [
        [first, 'Første flaske', 'Rød', undefined],
        [second, 'Andre Julebrus', '', undefined],
        [fresh, 'Ny Julebrus', '', undefined],
      ],
    )
    assert.equal(
      before.activity[0].text,
      'Arrangør oppdaterte kalenderen: 1 ny, 1 endret, 1 fjernet.',
    )
    // A photo stays with its product, both when the door gets another soda and when it is removed.
    assert.equal(await shot(first, keptPhoto), 404)
    assert.equal((await owner.productPhoto(firstProduct, keptPhoto)).status, 200)
    assert.equal((await owner.productPhoto(bonusProduct, lostPhoto)).status, 200)

    await owner.ok(path + '/scores', {
      entryId: first,
      participantId: before.participants[0].id,
      taste: 5,
      texture: 5,
      christmas: 5,
    })
    before = await saved()
    const kept = await rows()
    const rejected: [number, unknown, string?][] = [
      [
        409,
        kept.map((e) => (e.id === first ? { ...e, name: 'Flyttet', date: '2026-12-05' } : e)),
        '«Første flaske» har poeng og kan ikke flyttes.',
      ],
      [409, kept.slice(1), '«Første flaske» har poeng og kan ikke fjernes.'],
      [
        409,
        [...kept, row('Dobbel', 2)],
        'Det er flere vanlige bruser på 2. desember. Gjør en av dem til bonusbrus.',
      ],
      [400, [...kept, row('Utenfor', 25)]],
      [400, [...kept, { ...row('', 6) }]],
      [400, [...kept, { ...row('Bonus', 6), bonus: 'ja' }]],
      [400, [...kept, 'brus']],
      [400, [...kept, kept[0]]],
      [404, [...kept, { ...row('Ukjent', 6), id: 'ukjent' }]],
      [400, Array.from({ length: 401 }, (_, i) => row('Bonus ' + i, 6, true))],
      [400, 'kalender'],
    ]
    for (const [status, entries, error] of rejected) {
      const result = await save(Array.isArray(entries) ? [row('Gyldig', 10), ...entries] : entries)
      assert.equal(result.status, status, JSON.stringify(result.value))
      if (error) assert.equal(result.value.error, error)
    }
    assert.equal(
      (await owner.send(path + '/calendar', { entries: kept, fyll: 'x'.repeat(256 * 1024) }))
        .status,
      413,
    )
    assert.deepEqual(await saved(), before)

    // A scored soda can still be renamed, and a full calendar fits within the size limit.
    const full = [
      ...kept.map((e) => (e.id === first ? { ...e, productName: 'igjen' } : e)),
      ...Array.from({ length: 397 }, (_, i) => row('Bonusbrus nummer ' + i, 24, true)),
    ]
    assert.equal((await owner.ok(path + '/calendar', { entries: full })).ids.length, 400)
    const after = await saved()
    assert.equal(after.entries.length, 400)
    assert.equal(after.entries[0].name, 'Første igjen')
    assert.equal(after.scores.length, 1)
    assert.equal(after.activity[0].text, 'Arrangør oppdaterte kalenderen: 397 nye, 1 endret.')
  } finally {
    await stop(server)
  }
})

test('testlederen kan fjerne deltakere som ikke har gitt poeng', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', testData)
    const path = '/tests/' + id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: guestId } = await owner.ok(path + '/participants', { name: 'Gjest' })
    const { id: entryId } = await owner.ok(path + '/entries', { name: 'Rød', date: '2026-12-01' })
    await owner.ok(path + '/scores', {
      entryId,
      participantId: guestId,
      taste: 5,
      texture: 5,
      christmas: 5,
    })
    const remove = (id?: string, as = owner) =>
      as.send(path + '/participants', { id, remove: true })
    assert.equal((await remove(pid, member)).status, 403)
    assert.equal((await remove('ukjent')).status, 404)
    assert.equal((await remove()).status, 404)
    assert.deepEqual(await remove(guestId), {
      status: 409,
      value: { error: 'Gjest har gitt poeng og kan ikke fjernes.' },
    })
    assert.equal((await member.state()).tests.length, 1)
    assert.deepEqual(await remove(pid), { status: 200, value: { id: pid } })
    const after = (await owner.state()).tests[0]
    assert.deepEqual(
      after.participants.map((p) => p.name),
      ['Arrangør', 'Gjest'],
    )
    assert.equal(after.scores.length, 1)
    assert.equal(after.activity[0].text, 'Arrangør fjernet deltakeren Deltaker.')
    assert.equal((await member.state()).tests.length, 0)
    assert.equal((await remove(pid)).status, 404)
  } finally {
    await stop(server)
  }
})

test('en deltaker med poeng fjernes bare når avsenderen oppgir hvor mange poeng som slettes', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { admin, owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Brus', startDate: day(-3), endDate: day(2) })
    const { id: otherId } = await admin.ok('/tests', { name: 'Annen', startDate: day(-3), endDate: day(2) })
    const path = '/tests/' + id
    const find = async (who = owner, testId = id) => (await who.state()).tests.find((t) => t.id === testId)!
    const leader = (await find()).participants[0].id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: guest } = await owner.ok(path + '/participants', { name: 'Gjest' })
    const add = async (name: string, offset: number, to = path): Promise<string> =>
      (await owner.ok(to + '/entries', { name, date: day(offset) })).id
    const [waiting, alone, closed] = [await add('Venter', -3), await add('Alene', -2), await add('Lukket', 2)]
    const give = (entryId: string, participantId: string, n: number) =>
      owner.ok(path + '/scores', { entryId, participantId, taste: n, texture: n, christmas: n })
    // The table waits for the guest on one soda, the guest is the only one with points on another, and a
    // closed door has everyone's points.
    await give(waiting, leader, 9)
    await give(waiting, pid, 5)
    await give(alone, guest, 10)
    for (const who of [leader, pid]) await owner.ok(path + '/scores', { entryId: alone, participantId: who, skip: true })
    for (const who of [leader, pid, guest]) await give(closed, who, 7)
    // The same person has points in another calendar.
    const there = '/tests/' + otherId
    const { id: seat } = await admin.ok(there + '/participants', { userId: memberId })
    const { id: soda } = await admin.ok(there + '/entries', { name: 'Der', date: day(-1) })
    await admin.ok(there + '/scores', { entryId: soda, participantId: seat, taste: 1, texture: 1, christmas: 1 })
    const other = JSON.stringify(await find(admin, otherId))
    assert.equal((await find(member)).scores[0].taste, 0)

    const remove = (who: typeof owner, participantId: string, body: object) =>
      who.send(path + '/participants', { id: participantId, remove: true, ...body })
    assert.equal((await remove(member, guest, { scores: 2 })).status, 403)
    for (const body of [{}, { scores: 0 }, { scores: 1 }, { scores: '2' }, { scores: true }])
      assert.equal((await remove(owner, guest, body)).status, 409)
    assert.equal((await find()).scores.length, 6)
    assert.equal((await remove(owner, guest, { scores: 2 })).status, 200)
    const after = await find()
    assert.deepEqual(after.participants.map((p) => p.id), [leader, pid])
    assert.equal(after.scores.length, 4)
    assert.ok(after.scores.every((s) => s.participantId !== guest))
    assert.equal(after.activity[0].text, 'Arrangør fjernet deltakeren Gjest og poengene for 2 bruser.')

    // Nobody is missing on the waiting soda now, so its points show. The closed door stays closed, and the soda
    // only the guest had scored has no place.
    const seen = await find(member)
    assert.deepEqual(seen.scores.map((s) => [s.entryId, s.taste]), [[waiting, 9], [waiting, 5]])
    assert.deepEqual(seen.entries.find((e) => e.id === closed), {
      id: closed, date: day(2), bonus: false, name: '', color: '', sugar: '', container: '', hidden: true,
    })
    const { token } = await owner.ok('/tokens', { name: 'HA', access: 'participant' })
    const { leaderboard } = await owner.ok('/v1' + path + '/leaderboard', undefined, token)
    assert.deepEqual(leaderboard, [{ entryId: waiting, name: 'Venter Julebrus', average: 7, count: 2, rank: 1 }])

    // An administrator may too. The account loses this calendar, and keeps the other as it was.
    assert.equal((await remove(admin, pid, { scores: 2 })).status, 200)
    assert.deepEqual((await member.state()).tests.map((t) => t.id), [otherId])
    assert.equal(JSON.stringify(await find(admin, otherId)), other)
    assert.deepEqual((await find()).skips, [{ entryId: alone, participantId: leader }])
  } finally {
    await stop(server)
  }
})

test('en valgt vinner teller ikke når en fjernet deltaker avgjør førsteplassen', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Brus', startDate: day(-3), endDate: day(-1) })
    const path = '/tests/' + id
    const leader = (await owner.state()).tests[0].participants[0].id
    const { id: guest } = await owner.ok(path + '/participants', { name: 'Gjest' })
    const { id: a } = await owner.ok(path + '/entries', { name: 'Brus A', date: day(-3) })
    const { id: b } = await owner.ok(path + '/entries', { name: 'Brus B', date: day(-2) })
    for (const [entryId, participantId, n] of [[a, leader, 8], [a, guest, 6], [b, leader, 6], [b, guest, 8]])
      await owner.ok(path + '/scores', { entryId, participantId, taste: n, texture: n, christmas: n })
    await owner.ok(path + '/winner', { entryId: b })
    const { token } = await owner.ok('/tokens', { name: 'HA' })
    const winners = async () =>
      (await owner.ok('/v1' + path + '/leaderboard', undefined, token)).winners.map((w: { entryId: string }) => w.entryId)
    assert.deepEqual(await winners(), [b])
    await owner.ok(path + '/participants', { id: guest, remove: true, scores: 2 })
    assert.deepEqual(await winners(), [a])
  } finally {
    await stop(server)
  }
})

test('en slettet kalender tar med seg alt sitt, og brusbildene blir uten å røpe en lukket luke', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { admin, owner, member, memberId } = await family(base)
    const picture = (n: number) =>
      jpegPrefix + Buffer.concat([bytes.subarray(0, 2), Buffer.from([0xff, 0xfe, 0, 3, n]), bytes.subarray(2)]).toString('base64')
    const dates = { name: 'Slettes', startDate: day(-3), endDate: day(3) }
    const { id } = await owner.ok('/tests', { ...dates, reveal: 'open' })
    const path = '/tests/' + id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const soda = (name: string, offset: number, n: number) =>
      ({ brand: 'Test', productName: name, date: day(offset), photo: picture(n) })
    const { id: opened } = await owner.ok(path + '/entries', soda('Åpen', -2, 1))
    // Photographed while its door was today, then moved to a later one: the photo keeps its first date.
    const { id: closed } = await owner.ok(path + '/entries', soda('Lukket', 0, 2))
    await owner.ok(path + '/entries', { id: closed, brand: 'Test', productName: 'Lukket', date: day(2) })
    await owner.ok(path, { ...dates, photo: picture(3) })
    await owner.ok(path + '/scores', { entryId: opened, participantId: pid, taste: 5, texture: 5, christmas: 5 })
    const header = (await owner.state()).tests[0].photoId!
    // The member has both sodas in a calendar of their own, without photos there.
    const { id: ownId } = await member.ok('/tests', { ...dates, name: 'Min egen' })
    for (const [productName, offset] of [['Åpen', -2], ['Lukket', -1]])
      await member.ok('/tests/' + ownId + '/entries', { brand: 'Test', productName, date: day(Number(offset)) })
    const untouched = async () => JSON.stringify((await admin.state()).tests.find((t) => t.id === ownId))
    const before = await untouched()
    const { token } = await owner.ok('/tokens', { name: 'HA' })
    const backup = await admin.ok('/admin/export')

    const remove = (who: typeof owner, body: object) => who.send(path, { remove: true, ...body })
    assert.equal((await remove(member, { scores: 1 })).status, 403)
    assert.match((await remove(owner, {})).value.error, /har poeng/)
    assert.equal((await remove(owner, { scores: 2 })).status, 409)
    assert.equal((await admin.state()).tests.length, 2)
    assert.deepEqual(await remove(owner, { scores: 1 }), { status: 200, value: { id, removed: true } })
    assert.equal((await remove(owner, { scores: 1 })).status, 404)
    assert.deepEqual((await admin.state()).tests.map((t) => t.id), [ownId])
    assert.equal(await untouched(), before)
    assert.equal((await admin.photo(id, header)).status, 404)
    assert.equal((await member.send(path + '/scores', { entryId: opened, participantId: pid, skip: true })).status, 404)
    assert.equal((await owner.send('/v1' + path, undefined, token)).status, 404)

    // The register keeps both sodas. The closed door's photo waits for its date for everyone but administrators.
    const photosOf = async (who: typeof owner, name: string) =>
      (await who.state()).products.find((p) => p.name === name)!.photos ?? []
    const [late] = await photosOf(admin, 'Lukket')
    assert.deepEqual(late, { id: late.id, date: day(2) })
    const product = (await admin.state()).products.find((p) => p.name === 'Lukket')!.id
    assert.equal((await admin.productPhoto(product, late.id)).status, 200)
    assert.equal((await photosOf(member, 'Åpen')).length, 1)
    assert.deepEqual(await photosOf(member, 'Lukket'), [])
    for (const who of [owner, member]) assert.equal((await who.productPhoto(product, late.id)).status, 404)

    // A backup brings the calendar back, with the photos tied to its doors again.
    assert.deepEqual(await admin.ok('/admin/import', backup), { importedTests: 1, skippedTests: 1 })
    assert.equal((await owner.state()).tests.find((t) => t.id === id)!.scores.length, 1)
    assert.deepEqual(await photosOf(admin, 'Lukket'), [{ id: late.id, date: day(2), testId: id, entryId: closed }])
    assert.equal((await remove(admin, { scores: 1 })).status, 200)
  } finally {
    await stop(server)
  }
})

test('en slettet konto mister all tilgang, og personen blir gjest med navn og poeng', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-konto-'))
  const databasePath = join(dir, 'konto.sqlite')
  const { server, base } = await start(databasePath)
  const db = new DatabaseSync(databasePath)
  try {
    const { admin, owner, member, memberId } = await family(base)
    const ids = { owner: (await owner.state()).user!.id, admin: (await admin.state()).user!.id }
    const dates = { startDate: day(-2), endDate: day(2) }
    // One calendar the account leads and takes part in, one it only takes part in, and one it has no part in.
    const { id: led } = await owner.ok('/tests', { ...dates, name: 'Ledet' })
    const { id: joined } = await member.ok('/tests', { ...dates, name: 'Med' })
    const { id: apart } = await member.ok('/tests', { ...dates, name: 'Uten' })
    await member.ok('/tests/' + joined + '/participants', { userId: ids.owner })
    for (const [id, who] of [[led, owner], [joined, member]] as const) {
      const { id: entryId } = await who.ok(`/tests/${id}/entries`, { name: 'Brus', date: day(-1) })
      const participantId = (await owner.state()).tests.find((t) => t.id === id)!.participants.find((p) => p.userId === ids.owner)!.id
      await owner.ok(`/tests/${id}/scores`, { entryId, participantId, taste: 8, texture: 8, christmas: 8 })
    }
    await owner.ok('/account', { avatar: photo })
    const { token } = await owner.ok('/tokens', { name: 'HA', access: 'full' })
    await owner.ok('/v1/tests', undefined, token)
    const all = async () => new Map((await admin.state()).tests.map((t) => [t.id, t]))
    const before = await all()
    const row = (await admin.state()).users.find((u) => u.id === ids.owner)
    assert.equal(row?.apiKeys, 1)
    assert.ok((await member.state()).users.every((u) => !('apiKeys' in u)))

    const remove = (who: typeof owner, id: string) => who.send('/users/' + id, { remove: true })
    assert.equal((await remove(member, ids.owner)).status, 403)
    assert.equal((await remove(client(base), ids.owner)).status, 401)
    assert.equal((await remove(admin, 'ukjent')).status, 404)
    assert.deepEqual(await remove(admin, ids.admin), {
      status: 409,
      value: { error: 'Du kan ikke slette din egen konto.' },
    })
    assert.deepEqual(await remove(admin, ids.owner), { status: 200, value: { id: ids.owner, removed: true } })
    assert.equal((await remove(admin, ids.owner)).status, 404)

    // Nothing of the login is left.
    assert.equal((await owner.state()).user, null)
    assert.equal((await owner.send('/login', organizer)).status, 401)
    assert.equal((await owner.send('/v1/tests', undefined, token)).status, 401)
    for (const table of ['sessions', 'tokens', 'avatars'])
      assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE userId=?`).get(ids.owner)!.n, 0)
    assert.ok((await admin.state()).users.every((u) => u.id !== ids.owner))

    const after = await all()
    for (const id of [led, joined]) {
      const [was, is] = [before.get(id)!, after.get(id)!]
      assert.deepEqual(is.scores, was.scores)
      assert.deepEqual(is.participants, was.participants.map((p) => (p.userId === ids.owner ? { ...p, userId: null } : p)))
    }
    assert.equal(after.get(led)!.ownerId, ids.admin)
    assert.equal(after.get(joined)!.ownerId, memberId)
    assert.deepEqual(after.get(apart), before.get(apart))
    assert.equal(
      after.get(led)!.activity[0].text,
      'Testleder slettet kontoen til Arrangør: personen er nå gjest, og Testleder er ny testleder.',
    )
    assert.equal(after.get(joined)!.activity[0].text, 'Testleder slettet kontoen til Arrangør: personen er nå gjest.')

    // A new account can take the guest's seat, with the points, and the export still imports.
    const { id: again } = await admin.ok('/users', organizer)
    const seat = after.get(joined)!.participants.find((p) => p.name === 'Arrangør')!
    await member.ok('/tests/' + joined + '/participants', { id: seat.id, userId: again })
    const other = openStore(':memory:')
    const boss = await createAccount(other, adminAccount, true)
    assert.equal(importDatabase(other, await admin.ok('/admin/export'), boss).importedTests, 3)
    other.close()
  } finally {
    db.close()
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('to administratorer som sletter hverandre samtidig, etterlater én', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { admin } = await family(base)
    const { id: secondId } = await admin.ok('/users', { ...account, username: 'andre', role: 'admin' })
    const second = client(base)
    await second.ok('/login', { username: 'andre', password: account.password })
    const firstId = (await admin.state()).user!.id
    const answers = await Promise.all([
      admin.send('/users/' + secondId, { remove: true }),
      second.send('/users/' + firstId, { remove: true }),
    ])
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 401])
    const left = answers[0].status === 200 ? admin : second
    assert.equal((await left.state()).users.filter((u) => u.role === 'admin').length, 1)
  } finally {
    await stop(server)
  }
})

test('egne poeng kan endres til hele bordet er ferdig, og deretter bare notatet', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { admin, owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Lås', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    const leader = (await owner.state()).tests[0].participants[0].id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: entryId } = await owner.ok(path + '/entries', { name: 'Brus', date: day(0) })
    const mine = { entryId, participantId: pid, taste: 5, texture: 6, christmas: 7 }
    const saved = async () =>
      (await owner.state()).tests[0].scores.find((s) => s.participantId === pid)!
    await member.ok(path + '/scores', mine)
    await member.ok(path + '/scores', { ...mine, taste: 8, smell: 4 })
    assert.deepEqual([(await saved()).taste, (await saved()).smell], [8, 4])

    await owner.ok(path + '/scores', { ...mine, participantId: leader })
    for (const change of [{ taste: 9 }, { taste: 8, smell: 5 }]) {
      const locked = await member.send(path + '/scores', { ...mine, ...change })
      assert.equal(locked.status, 403)
      assert.match(locked.value.error, /poengene er låst/)
    }
    await member.ok(path + '/scores', { ...mine, taste: 8, positive: 'Frisk' })
    assert.deepEqual([(await saved()).taste, (await saved()).positive], [8, 'Frisk'])
    await owner.ok(path + '/scores', { ...mine, taste: 9 })
    await admin.ok(path + '/scores', { ...mine, taste: 10 })
    assert.equal((await saved()).taste, 10)
  } finally {
    await stop(server)
  }
})

test('andres poeng og notater sendes ikke til deltakerne før alle er ferdige med brusen', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Forseglet', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    const leader = (await owner.state()).tests[0].participants[0].id
    const { id: guest } = await owner.ok(path + '/participants', { name: 'Gjest' })
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: entryId } = await owner.ok(path + '/entries', { name: 'Brus', date: day(0) })
    const score = { entryId, taste: 9, texture: 8, christmas: 7, smell: 6, positive: 'Kanel', negative: 'Bobler' }
    await owner.ok(path + '/scores', { ...score, participantId: guest })
    await member.ok(path + '/scores', { ...score, participantId: pid, taste: 3 })
    const blank = { entryId, taste: 0, texture: 0, christmas: 0, positive: '', negative: '' }
    const guestScore = { ...score, participantId: guest }
    const ownScore = { ...score, participantId: pid, taste: 3 }
    const { token } = await owner.ok('/tokens', { name: 'HA', access: 'participant' })
    for (const reveal of ['hidden', 'peek', 'open']) {
      await owner.ok(path, { name: 'Forseglet', startDate: day(-1), endDate: day(1), reveal })
      const seen = (await member.state()).tests[0]
      assert.deepEqual(seen.scores, [{ ...blank, participantId: guest }, ownScore])
      assert.deepEqual(seen.activity, [])
      assert.deepEqual((await owner.state()).tests[0].scores, [guestScore, ownScore])
      const board = await owner.ok('/v1' + path, undefined, token)
      assert.deepEqual([board.scoreCount, board.leaderboard], [2, []])
    }
    await owner.ok(path + '/scores', { ...score, participantId: leader })
    assert.deepEqual((await member.state()).tests[0].scores.slice(0, 2), [guestScore, ownScore])
    const board = await owner.ok('/v1' + path, undefined, token)
    assert.deepEqual([board.scoreCount, board.leaderboard[0].average], [3, 7])
  } finally {
    await stop(server)
  }
})

test('den som står over en ferdig brus, kan bare tas med igjen av testlederen eller en administrator', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { admin, owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Står over', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    const leader = (await owner.state()).tests[0].participants[0].id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: entryId } = await owner.ok(path + '/entries', { name: 'Brus', date: day(0) })
    const seat = { entryId, participantId: pid }
    const points = { taste: 5, texture: 6, christmas: 7 }
    const saved = async () => {
      const { scores, skips } = (await owner.state()).tests[0]
      return { scores, skips }
    }

    // Until the table is done the participant may undo it, or score straight away.
    await member.ok(path + '/scores', { ...seat, skip: true })
    await member.ok(path + '/scores', { ...seat, skip: false })
    await member.ok(path + '/scores', { ...seat, skip: true })
    await member.ok(path + '/scores', { ...seat, ...points })
    await member.ok(path + '/scores', { ...seat, skip: true })
    // Everyone sits it out: no points to see, so it can still be undone.
    await owner.ok(path + '/scores', { entryId, participantId: leader, skip: true })
    await member.ok(path + '/scores', { ...seat, skip: false })
    await member.ok(path + '/scores', { ...seat, skip: true })

    await owner.ok(path + '/scores', { ...points, entryId, participantId: leader })
    const before = await saved()
    for (const body of [{ skip: false }, points, { ...points, previous: null }]) {
      const stopped = await member.send(path + '/scores', { ...seat, ...body })
      assert.equal(stopped.status, 403)
      assert.match(stopped.value.error, /Alle er ferdige med Brus Julebrus\. Be testlederen \S+ ta deg med igjen/)
    }
    // Asking for what already is changes nothing.
    await member.ok(path + '/scores', { ...seat, skip: true })
    assert.deepEqual(await saved(), before)

    for (const manager of [owner, admin]) {
      await manager.ok(path + '/scores', { ...seat, skip: false })
      assert.deepEqual((await saved()).skips, [])
      await manager.ok(path + '/scores', { ...seat, skip: true })
      await manager.ok(path + '/scores', { ...seat, ...points })
      assert.equal((await saved()).scores.length, 2)
      await manager.ok(path + '/scores', { ...seat, skip: true })
    }
  } finally {
    await stop(server)
  }
})

test('poeng lagret i mellomtiden blir ikke overskrevet når avsenderen oppgir hva den så', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Samtidig', startDate: day(0), endDate: day(1) })
    const path = '/tests/' + id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: entryId } = await owner.ok(path + '/entries', { name: 'Brus', date: day(0) })
    const seat = { entryId, participantId: pid }
    const nine = { ...seat, taste: 9, texture: 9, christmas: 9, positive: 'Min egen' }
    const three = { ...seat, taste: 3, texture: 3, christmas: 3 }
    const saved = async () => (await owner.state()).tests[0].scores[0]

    await member.ok(path + '/scores', { ...nine, previous: null })
    const own = await saved()
    // The leader's sheet was opened empty: neither points nor sitting out may replace the member's score.
    for (const body of [three, { ...seat, skip: true }]) {
      const refused = await owner.send(path + '/scores', { ...body, previous: null })
      assert.equal(refused.status, 409)
      assert.match(refused.value.error, /^Deltaker har fått poeng for Brus Julebrus i mellomtiden/)
    }
    assert.deepEqual(await saved(), own)
    assert.equal((await owner.send(path + '/scores', { ...three, previous: 'nei' })).status, 400)

    // Opened with the score that is still there it saves; with an outdated one it does not.
    await owner.ok(path + '/scores', { ...three, previous: own })
    const stale = await member.send(path + '/scores', { ...nine, previous: own })
    assert.equal(stale.status, 409)
    assert.match(stale.value.error, /er endret i mellomtiden/)
    assert.equal((await saved()).taste, 3)
    // Clients from before the field save as they did.
    await owner.ok(path + '/scores', nine)
    assert.equal((await saved()).taste, 9)
  } finally {
    await stop(server)
  }
})

test('bytte av brus i en luke tar ikke med det gamle bildet, men lagrer et nytt', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Bytte', startDate: day(0), endDate: day(2) })
    const path = '/tests/' + id
    const soda = (brand: string) => ({ brand, productName: 'Julebrus', date: day(0) })
    const { id: entryId } = await owner.ok(path + '/entries', { ...soda('Gammel'), photo })
    const now = async () => {
      const { products, tests } = await owner.state()
      const entry = tests[0].entries[0]
      return { entry, photos: products.find((p) => p.id === entry.productId)!.photos ?? [] }
    }
    const old = await now()
    // Moving the same soda keeps its photo.
    await owner.ok(path + '/entries', { ...soda('Gammel'), id: entryId, date: day(1) })
    assert.equal((await now()).entry.photoId, old.entry.photoId)
    await owner.ok(path + '/entries', { ...soda('Ny'), id: entryId })
    let next = await now()
    assert.deepEqual([next.entry.brand, next.entry.photoId, next.photos], ['Ny', undefined, []])
    assert.equal((await owner.productPhoto(old.entry.productId!, old.entry.photoId!)).status, 200)
    await owner.ok(path + '/entries', { ...soda('Nyere'), id: entryId, photo: replacement })
    next = await now()
    assert.ok(next.entry.photoId && next.entry.photoId !== old.entry.photoId)
    assert.deepEqual(next.photos.map((p) => p.id), [next.entry.photoId])
  } finally {
    await stop(server)
  }
})

test('testlederen avslutter kalenderen, og de som mangler poeng, står over', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { admin, owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Slutt', startDate: day(-3), endDate: day(1) })
    const path = '/tests/' + id
    const current = async () => (await owner.state()).tests[0]
    const leader = (await current()).participants[0].id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const add = async (name: string, offset: number): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset) })).id
    const half = await add('Halvferdig', -2)
    const untasted = await add('Ingen smakte', -1)
    const todays = await add('Dagens', 0)
    const planned = await add('Kommende', 1)
    const score = { taste: 5, texture: 6, christmas: 7 }
    await owner.ok(path + '/scores', { ...score, entryId: half, participantId: leader })
    const { token } = await owner.ok('/tokens', { name: 'Dashboard' })
    const unscored = async () =>
      (await owner.ok('/v1' + path + '/unscored', undefined, token)).entries.map(
        (e: { id: string }) => e.id,
      )
    assert.deepEqual(await unscored(), [half, untasted, todays])

    assert.equal((await member.send(path + '/finish', {})).status, 403)
    assert.equal((await client(base).send(path + '/finish', {})).status, 401)
    assert.deepEqual(await owner.ok(path + '/finish', {}), { id, skipped: 5 })
    const after = await current()
    assert.deepEqual(await unscored(), [])
    // The half-tasted soda gets its place, the untasted ones get none, and tomorrow's still waits.
    assert.deepEqual(standings(after).map((row) => row.entryId), [half])
    assert.ok(!after.skips!.some((s) => s.entryId === planned))
    assert.equal(after.scores.length, 1)
    assert.match(after.activity[0].text, /^Arrangør avsluttet kalenderen\..*5 ganger/)
    // Nothing left to do: nothing is saved or logged.
    assert.deepEqual(await admin.ok(path + '/finish', {}), { id, skipped: 0 })
    assert.deepEqual(await current(), after)

    // Undone for one person, and they are asked again.
    await owner.ok(path + '/scores', { entryId: half, participantId: pid, skip: false })
    assert.deepEqual(await unscored(), [half])
    await member.ok(path + '/scores', { ...score, entryId: half, participantId: pid })
    assert.equal(standings(await current())[0].count, 2)
  } finally {
    await stop(server)
  }
})

test('testlederen velger vinner når førsteplassen er delt, og kan angre', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Likt', startDate: day(-3), endDate: day(0) })
    const path = '/tests/' + id
    const leader = (await owner.state()).tests[0].participants[0].id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const add = async (name: string, offset: number, value: number): Promise<string> => {
      const { id: entryId } = await owner.ok(path + '/entries', { name, date: day(offset) })
      const points = { taste: value, texture: value, christmas: value, smell: value }
      for (const participantId of [leader, pid])
        await owner.ok(path + '/scores', { ...points, entryId, participantId })
      return entryId
    }
    const tied = [await add('Fjellbrus', -3, 8), await add('Nordlys', -2, 8)]
    const last = await add('Tindebrus', -1, 5)
    const { token } = await owner.ok('/tokens', { name: 'Dashboard' })
    const winners = async () =>
      (await owner.ok('/v1' + path + '/leaderboard', undefined, token)).winners.map(
        (row: { entryId: string }) => row.entryId,
      )
    const pick = (entryId: string | null | undefined, who = owner) => who.send(path + '/winner', { entryId })

    // The last day is not over yet.
    assert.equal((await pick(tied[1])).status, 409)
    await owner.ok(path, { name: 'Likt', startDate: day(-3), endDate: day(-1) })
    assert.deepEqual((await winners()).sort(), [...tied].sort())
    assert.equal((await pick(tied[1], member)).status, 403)
    assert.equal((await pick(last)).status, 409)
    assert.equal((await pick(undefined)).status, 409)
    assert.equal((await pick(tied[1])).status, 200)
    assert.deepEqual(await winners(), [tied[1]])
    const { leaderboard } = await owner.ok('/v1' + path, undefined, token)
    assert.deepEqual(
      leaderboard.map((row: { rank: number }) => row.rank),
      [1, 2, 3],
    )
    for (const row of leaderboard)
      assert.deepEqual(Object.keys(row), ['entryId', 'name', 'average', 'count', 'rank'])
    const log = async () => (await owner.state()).tests[0].activity[0].text
    assert.equal(await log(), 'Arrangør valgte Nordlys Julebrus som vinner.')
    assert.equal((await pick(tied[0])).status, 200)
    assert.deepEqual(await winners(), [tied[0]])
    assert.equal((await pick(null)).status, 200)
    assert.equal(await log(), 'Arrangør angret valget av vinner.')
    assert.equal((await winners()).length, 2)
    assert.ok(!('winnerId' in (await owner.state()).tests[0]))
  } finally {
    await stop(server)
  }
})

test('en valgt vinner som fjernes fra kalenderen, stopper ikke import av eksporten', async () => {
  const source = await start(':memory:')
  const target = await start(':memory:')
  try {
    const { admin, owner } = await family(source.base)
    const { id } = await owner.ok('/tests', { name: 'Likt', startDate: day(-3), endDate: day(-1) })
    const path = '/tests/' + id
    const current = async () => (await owner.state()).tests[0]
    const participantId = (await current()).participants[0].id
    const points = { taste: 8, texture: 8, christmas: 8, smell: 8, participantId }
    for (const [name, offset] of [['Fjellbrus', -3], ['Nordlys', -2]] as const) {
      const { id: entryId } = await owner.ok(path + '/entries', { name, date: day(offset) })
      await owner.ok(path + '/scores', { ...points, entryId })
    }
    const [kept, gone] = (await current()).entries
    await owner.ok(path + '/winner', { entryId: gone.id })
    await owner.ok(path + '/scores', { entryId: gone.id, participantId, skip: true })
    assert.equal((await current()).winnerId, gone.id)
    await owner.ok(path + '/calendar', { entries: [kept] })
    assert.ok(!('winnerId' in (await current())))

    const file = await admin.ok('/admin/export')
    const { admin: receiver } = await family(target.base)
    assert.deepEqual(await receiver.ok('/admin/import', file), { importedTests: 1, skippedTests: 0 })
    const [restored] = (await receiver.state()).tests
    assert.deepEqual(restored.entries.map((e) => e.id), [kept.id])
    assert.equal(restored.scores.length, 1)
  } finally {
    await Promise.all([stop(source.server), stop(target.server)])
  }
})

// A calendar with one ten per criterion, the leader, a member and a guest, and three sodas up to today.
async function tenTable(base: string) {
  const people = await family(base)
  const { owner, member, memberId } = people
  const { id } = await owner.ok('/tests', { name: 'Tiere', startDate: day(-3), endDate: day(1) })
  const path = '/tests/' + id
  const current = async () => (await owner.state()).tests[0]
  const leader = (await current()).participants[0].id
  const { id: pid }: { id: string } = await owner.ok(path + '/participants', { userId: memberId })
  const { id: guest }: { id: string } = await owner.ok(path + '/participants', { name: 'Kari' })
  const add = async (productName: string, offset: number): Promise<string> =>
    (await owner.ok(path + '/entries', { brand: 'Test', productName, date: day(offset) })).id
  const sodas = [await add('Nordlys', -3), await add('Fjellbrus', -2), await add('Tindebrus', -1)]
  const plain = { smell: 6, taste: 6, texture: 6, christmas: 6 }
  const scoreOf = async (entryId: string, who = pid) =>
    (await current()).scores.find((s) => s.entryId === entryId && s.participantId === who)
  const give = (entryId: string, values: object, extra: object = {}, by = member, who = pid) =>
    by.send(path + '/scores', { ...plain, ...values, entryId, participantId: who, ...extra })
  const lower = async (entryId: string, values: object, who = pid) => ({
    entryId,
    values,
    previous: await scoreOf(entryId, who),
  })
  return { ...people, path, current, leader, pid, guest, add, sodas, plain, scoreOf, give, lower }
}

test('én tier per kategori: en ny tier krever at den gamle settes ned i samme lagring', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, path, current, guest, sodas, scoreOf, give, lower } = await tenTable(base)
    const [a, b, c] = sodas
    const status = async (request: ReturnType<typeof give>) => (await request).status
    assert.equal((await current()).singleTen, true)
    assert.equal(await status(give(a, { taste: 10, smell: 10 })), 200)
    // Another criterion has its own ten, and another person theirs.
    assert.equal(await status(give(b, { texture: 10 })), 200)
    assert.equal(await status(give(b, { taste: 10 }, {}, owner, guest)), 200)

    const refused = await give(c, { taste: 10 })
    assert.equal(refused.status, 409)
    assert.equal(
      refused.value.error,
      'Test Nordlys har alt tieren din for smak. Velg hva Test Nordlys skal få i stedet.',
    )
    assert.match((await give(c, { taste: 10 }, {}, owner, guest)).value.error, /har alt tieren til Kari for smak/)
    assert.equal(await scoreOf(c), undefined)

    // Only the ten that moves, only downwards in half steps, and only with a new ten.
    const taste = async (to: unknown) => ({ lower: [await lower(a, { taste: to })] })
    for (const to of [10, 9.7, -1, '9', null])
      assert.equal(await status(give(c, { taste: 10 }, await taste(to))), 400)
    assert.equal(await status(give(c, { taste: 9 }, await taste(8))), 400)
    assert.equal(await status(give(c, { taste: 10 }, { lower: [await lower(a, { taste: 9, smell: 1 })] })), 400)
    assert.equal(await status(give(c, { taste: 10 }, { lower: 'nei' })), 400)
    // Someone else's ten cannot be named: the soda is looked up for the person being scored.
    assert.equal(await status(give(c, { taste: 10 }, { lower: [await lower(b, { taste: 1 }, guest)] })), 409)
    assert.equal((await scoreOf(b, guest))?.taste, 10)

    // Changed since the sheet was opened: neither soda is touched.
    const stale = { lower: [await lower(a, { taste: 9.5 })] }
    await owner.ok(path + '/scores', { ...(await scoreOf(a)), texture: 7 })
    assert.equal(await status(give(c, { taste: 10 }, stale)), 409)
    assert.deepEqual([(await scoreOf(a))?.taste, await scoreOf(c)], [10, undefined])

    // Two at once.
    const both = { lower: [await lower(a, { taste: 9.5, smell: 0 })] }
    assert.equal(await status(give(c, { taste: 10, smell: 10 }, both)), 200)
    const after = await scoreOf(a)
    assert.deepEqual([after?.smell, after?.taste, after?.texture], [0, 9.5, 7])
    // Both sodas are sealed, so the log says that points changed, but no number or criterion.
    assert.deepEqual(
      (await current()).activity.slice(0, 2).map((line) => line.text),
      ['Deltaker endret poengene for Test Nordlys.', 'Deltaker ga poeng til Test Tindebrus.'],
    )
    assert.equal(await status(give(c, { taste: 8, smell: 10 })), 200)
    assert.equal((await current()).activity[0].text, 'Deltaker endret poengene for Test Tindebrus.')
    // Sitting out frees the ten.
    await member.ok(path + '/scores', { entryId: c, participantId: (await scoreOf(c))!.participantId, skip: true })
    assert.equal(await status(give(b, { texture: 10, smell: 10 })), 200)
  } finally {
    await stop(server)
  }
})

test('en låst tier kan bare settes ned av den som ga den, når den flyttes', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, path, current, leader, pid, guest, sodas, plain, scoreOf, give, lower } =
      await tenTable(base)
    const [a, b, c] = sodas
    await give(a, { taste: 10 })
    for (const who of [leader, guest]) await give(a, {}, {}, owner, who)
    // Locked: no way to lower it alone, or along with something that is not a new ten.
    assert.equal((await give(a, { taste: 9 })).status, 403)
    assert.equal((await give(b, { taste: 9 }, { lower: [await lower(a, { taste: 9 })] })).status, 400)
    assert.equal((await give(b, { taste: 10 }, { lower: [await lower(a, { texture: 1 })] })).status, 400)
    // Nor in someone else's name.
    assert.equal(
      (await give(b, { taste: 10 }, { lower: [await lower(a, { taste: 9 })] }, member, guest)).status,
      403,
    )
    // A finished soda does not open for a new ten.
    await give(c, {})
    for (const who of [leader, guest]) await give(c, {}, {}, owner, who)
    assert.equal((await give(c, { taste: 10 }, { lower: [await lower(a, { taste: 9 })] })).status, 403)
    assert.equal((await scoreOf(a))?.taste, 10)

    assert.equal((await give(b, { taste: 10 }, { lower: [await lower(a, { taste: 9 })] })).status, 200)
    assert.deepEqual(
      [(await scoreOf(a))?.taste, (await scoreOf(a))?.texture, (await scoreOf(b))?.taste],
      [9, plain.texture, 10],
    )
    assert.equal((await give(a, { taste: 10 })).status, 403)

    // The log has the numbers of the finished soda, but not which sealed soda took the ten.
    const log = async (n: number) => (await current()).activity.slice(0, n).map((line) => line.text)
    assert.deepEqual(await log(2), [
      'Deltaker satte ned smak for Test Nordlys fra 10 til 9.',
      'Deltaker ga poeng til Test Fjellbrus.',
    ])
    // The other way around the sealed soda is the one lowered.
    assert.equal((await give(c, { taste: 10 }, { lower: [await lower(b, { taste: 8 })] }, owner, pid)).status, 200)
    assert.deepEqual(await log(2), [
      'Arrangør endret poengene for Test Fjellbrus på vegne av Deltaker.',
      'Arrangør endret poengene for Test Tindebrus på vegne av Deltaker.',
    ])
    // Both finished: nothing to hide.
    assert.equal((await give(a, { taste: 10 }, { lower: [await lower(c, { taste: 9.5 })] }, owner, pid)).status, 200)
    assert.equal(
      (await log(1))[0],
      'Arrangør satte ned smak for Test Tindebrus fra 10 til 9,5 på vegne av Deltaker, for å gi tieren til Test Nordlys.',
    )
  } finally {
    await stop(server)
  }
})

test('loggen nevner regelen som slås av eller på', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, path, current } = await tenTable(base)
    const set = async (values: object) => {
      const before = (await current()).activity.length
      await owner.ok(path, { name: 'Tiere', startDate: day(-3), endDate: day(1), ...values })
      const { activity } = await current()
      return activity.slice(0, activity.length - before).map((line) => line.text)
    }
    assert.deepEqual(await set({ singleTen: false }), ['Arrangør slo av «Bare én tier per kategori».'])
    assert.deepEqual(await set({ singleTen: true }), ['Arrangør slo på «Bare én tier per kategori».'])
    assert.deepEqual(await set({ reveal: 'peek' }), ['Arrangør slo på «La deltakerne tjuvtitte».'])
    assert.deepEqual(await set({ reveal: 'hidden', name: 'Nytt navn' }), [
      'Arrangør endret oppsettet.',
      'Arrangør slo av «La deltakerne tjuvtitte».',
    ])
    assert.deepEqual(await set({}), ['Arrangør endret oppsettet.'])
  } finally {
    await stop(server)
  }
})

test('en kalender uten julescore lagrer, viser og regner poeng uten den', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const dates = { name: 'Sommerbrus', startDate: day(-2), endDate: day(1) }
    assert.equal((await owner.send('/tests', { ...dates, christmasScore: 'nei' })).status, 400)
    const { id } = await owner.ok('/tests', { ...dates, christmasScore: false })
    const path = '/tests/' + id
    const current = async (who = owner) => (await who.state()).tests[0]
    assert.equal((await current()).christmasScore, false)
    const leader = (await current()).participants[0].id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: a } = await owner.ok(path + '/entries', { name: 'Brus A', date: day(-2) })
    const { id: b } = await owner.ok(path + '/entries', { name: 'Brus B', date: day(-1) })
    const save = (who: typeof owner, participantId: string, entryId: string, values: object) =>
      who.send(path + '/scores', { entryId, participantId, ...values })

    // A client that still asks for julescore is told, not cut short in silence; an empty one is fine.
    const old = await save(member, pid, a, { taste: 10, texture: 7, christmas: 8 })
    assert.equal(old.status, 409)
    assert.match(old.value.error, /ikke julescore/)
    assert.equal((await save(member, pid, a, { taste: 10 })).status, 400)
    assert.equal((await save(member, pid, a, { taste: 10, texture: 7, christmas: null })).status, 200)
    const own = { entryId: a, participantId: pid, taste: 10, texture: 7, positive: '', negative: '' }
    assert.deepEqual((await current(member)).scores, [own])

    // Sealed for the others, without a julescore that was never given.
    const blank = { entryId: a, participantId: pid, taste: 0, texture: 0, positive: '', negative: '' }
    const helper = client(base)
    await owner.ok(path + '/participants', { name: 'Gjest' })
    assert.equal((await save(owner, leader, a, { taste: 4, texture: 5 })).status, 200)
    assert.deepEqual((await current(member)).scores, [own, { ...blank, participantId: leader }])

    // The conflict check, the one ten and its log work on the categories that are left.
    assert.equal((await save(member, pid, a, { ...own, texture: 8, previous: { ...own, texture: 1 } })).status, 409)
    assert.equal((await save(member, pid, a, { ...own, texture: 8, previous: own })).status, 200)
    assert.equal((await save(member, pid, b, { taste: 10, texture: 6 })).status, 409)
    const lower = [{ entryId: a, values: { taste: 9 }, previous: { ...own, texture: 8 } }]
    assert.equal((await save(member, pid, b, { taste: 10, texture: 6, lower })).status, 200)
    assert.equal((await current(member)).scores[0].taste, 9)

    // Sitting out finishes the soda. (9 + 8 + 4 + 5) / 4, and nothing about julescore in the read API.
    const guest = (await current()).participants[2].id
    await owner.ok(path + '/scores', { entryId: a, participantId: guest, skip: true })
    const { token } = await owner.ok('/tokens', { name: 'HA', access: 'participant' })
    const board = await helper.ok('/v1' + path, undefined, token)
    assert.deepEqual(board.leaderboard, [{ entryId: a, name: 'Brus A', average: 6.5, count: 2, rank: 1 }])
    assert.ok(!('christmasScore' in board))
  } finally {
    await stop(server)
  }
})

test('julescore kan bare slås av og på så lenge kalenderen ikke har poeng', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const dates = { name: 'Brus', startDate: day(-1), endDate: day(1) }
    const { id } = await owner.ok('/tests', { ...dates, christmasScore: true })
    const path = '/tests/' + id
    const current = async () => (await owner.state()).tests[0]
    const set = (values: object, who = owner) => who.send(path, { ...dates, ...values })
    assert.ok(!('christmasScore' in (await current())))
    const { id: participantId } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: entryId } = await owner.ok(path + '/entries', { name: 'Brus', date: day(0) })
    assert.equal((await set({ christmasScore: false }, member)).status, 403)
    assert.equal((await set({ christmasScore: null })).status, 400)

    assert.equal((await set({ christmasScore: false })).status, 200)
    assert.equal((await current()).activity[0].text, 'Arrangør slo av «Gi julescore».')
    // Settings saved by a client that does not know the choice leave it alone.
    assert.equal((await set({})).status, 200)
    assert.equal((await current()).christmasScore, false)
    const seat = { entryId, participantId }
    await member.ok(path + '/scores', { ...seat, taste: 5, texture: 6 })
    const refused = await set({ name: 'Nytt navn', christmasScore: true })
    assert.equal(refused.status, 409)
    assert.match(refused.value.error, /har poeng/)
    assert.equal((await current()).name, 'Brus')
    assert.equal((await set({ name: 'Nytt navn', christmasScore: false })).status, 200)

    // Sitting out clears the only points, so the choice is open again.
    await member.ok(path + '/scores', { ...seat, skip: true })
    assert.equal((await set({ christmasScore: true })).status, 200)
    assert.equal((await current()).activity[0].text, 'Arrangør endret oppsettet.')
    assert.equal((await current()).activity[1].text, 'Arrangør slo på «Gi julescore».')
    assert.equal((await member.send(path + '/scores', { ...seat, taste: 5, texture: 6 })).status, 400)
    await member.ok(path + '/scores', { ...seat, taste: 5, texture: 6, christmas: 7 })
    assert.equal((await set({ christmasScore: false })).status, 409)
    assert.equal((await current()).scores[0].christmas, 7)
  } finally {
    await stop(server)
  }
})

test('tiere fra før regelen ble slått på, stopper ingenting før det gis en ny', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, path, current, sodas, scoreOf, give, lower } = await tenTable(base)
    const [a, b, c] = sodas
    const set = (singleTen: unknown) =>
      owner.send(path, { name: 'Tiere', startDate: day(-3), endDate: day(1), singleTen })
    assert.equal((await set('ja')).status, 400)
    assert.equal((await set(false)).status, 200)
    assert.equal((await give(a, { taste: 10 })).status, 200)
    assert.equal((await give(b, { taste: 10 })).status, 200)
    // Without the rule nothing may be lowered along the way.
    assert.equal((await give(c, { taste: 10 }, { lower: [await lower(a, { taste: 1 })] })).status, 409)
    assert.equal((await set(true)).status, 200)
    // Other settings leave it alone.
    await owner.ok(path, { name: 'Tiere', startDate: day(-3), endDate: day(1) })
    assert.equal((await current()).singleTen, true)

    assert.equal((await give(a, { taste: 10, texture: 7 }, { positive: 'Frisk' })).status, 200)
    assert.equal((await give(c, { taste: 10 }, { lower: [await lower(a, { taste: 9 })] })).status, 409)
    const all = { lower: [await lower(a, { taste: 9 }), await lower(b, { taste: 8.5 })] }
    assert.equal((await give(c, { taste: 10 }, all)).status, 200)
    assert.deepEqual(
      [(await scoreOf(a))?.taste, (await scoreOf(a))?.positive, (await scoreOf(b))?.taste],
      [9, 'Frisk', 8.5],
    )
  } finally {
    await stop(server)
  }
})

test('en tier bak en lukket luke røpes ikke', async () => {
  for (const reveal of ['hidden', 'peek']) {
    const { server, base } = await start(':memory:')
    try {
      const { owner, path, pid, add, sodas, plain, give, lower } = await tenTable(base)
      const secret = await add('Hemmelig', 1)
      await owner.ok(path, { name: 'Tiere', startDate: day(-3), endDate: day(1), reveal })
      await owner.ok(path + '/scores', { ...plain, taste: 10, entryId: secret, participantId: pid })
      const known = await lower(secret, { taste: 9 })
      const answers = await Promise.all(
        [known, { ...known, entryId: 'finnes-ikke' }].map((item) => give(sodas[0], { taste: 10 }, { lower: [item] })),
      )
      assert.equal(answers[0].status, 409)
      assert.deepEqual(answers[0], answers[1])
      assert.doesNotMatch(answers[0].value.error, /Hemmelig/)
      // The leader sees every door, and is asked.
      assert.equal((await give(sodas[0], { taste: 10 }, {}, owner)).status, 409)
      assert.equal((await give(sodas[0], { taste: 10 })).status, 200)
    } finally {
      await stop(server)
    }
  }
})

test('en ny deltaker midt i kalenderen står over brusene de andre er ferdige med', async () => {
  const { server, base } = await start(':memory:')
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Midt i', startDate: day(-3), endDate: day(1) })
    const path = '/tests/' + id
    const current = async () => (await owner.state()).tests[0]
    const leader = (await current()).participants[0].id
    const { id: guest } = await owner.ok(path + '/participants', { name: 'Gjest' })
    const add = async (name: string, offset: number): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset) })).id
    const score = { taste: 5, texture: 6, christmas: 7 }
    const done = await add('Ferdig', -3)
    const half = await add('Halvferdig', -2)
    const untasted = await add('Ingen smakte', -1)
    const planned = await add('Kommende', 1)
    for (const participantId of [leader, guest]) {
      await owner.ok(path + '/scores', { ...score, entryId: done, participantId })
      await owner.ok(path + '/scores', { entryId: untasted, participantId, skip: true })
    }
    await owner.ok(path + '/scores', { ...score, entryId: half, participantId: guest })
    const before = standings(await current())
    assert.deepEqual(before.map((row) => row.entryId), [done])

    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const { id: late } = await owner.ok(path + '/participants', { name: 'Sen gjest' })
    const after = await current()
    assert.deepEqual(standings(after), before)
    for (const who of [pid, late])
      assert.deepEqual(
        after.skips!.filter((s) => s.participantId === who).map((s) => s.entryId),
        [done, untasted],
      )
    assert.ok(!after.skips!.some((s) => s.entryId === planned))
    // Editing someone already at the table changes nothing. Only the leader can bring the newcomer in on a finished soda.
    await owner.ok(path + '/participants', { id: late, name: 'Sen' })
    assert.deepEqual((await current()).skips, after.skips)
    assert.equal(
      (await member.send(path + '/scores', { ...score, entryId: done, participantId: pid })).status,
      403,
    )
    await owner.ok(path + '/scores', { ...score, entryId: done, participantId: pid })
    assert.equal(standings(await current())[0].count, 3)
  } finally {
    await stop(server)
  }
})

test('administrator styrer valgene for farge, sukker og emballasje', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-valg-'))
  const database = join(dir, 'valg.sqlite')
  // A database from before the lists existed gets the table when the server opens it.
  const old = openStore(database)
  old.exec('DROP TABLE settings')
  old.close()
  const { server, base } = await start(database)
  try {
    const anonymous = client(base)
    const { admin, owner, member } = await family(base)
    for (const viewer of [anonymous, member, admin])
      assert.deepEqual((await viewer.state()).options, defaultSodaOptions)

    const options = {
      colors: [
        { name: ' Grønn ', hex: '#2E9E6B', ukjent: true },
        { name: 'Rød', hex: '#e5484d' },
      ],
      sugars: [
        { name: 'Lett', sugarFree: false },
        { name: 'Nei', sugarFree: true },
      ],
      containers: [{ name: 'Glass 0,5 l', shape: 'glass' }],
      ukjent: 'felt',
    }
    assert.equal((await anonymous.send('/admin/options', options)).status, 401)
    assert.equal((await member.send('/admin/options', options)).status, 403)
    assert.equal((await owner.send('/admin/options', options)).status, 403)
    assert.deepEqual((await member.state()).options, defaultSodaOptions)
    assert.deepEqual(await admin.ok('/admin/options', options), { ok: true })
    // Names are trimmed, colour codes are stored in lower case, and unknown fields are dropped.
    const saved = {
      ...options,
      colors: [{ name: 'Grønn', hex: '#2e9e6b' }, options.colors[1]],
      ukjent: undefined,
    }
    delete saved.ukjent
    for (const viewer of [anonymous, member, admin])
      assert.deepEqual((await viewer.state()).options, saved)

    const many = Array.from({ length: 41 }, (_, i) => ({ name: 'Farge ' + i, hex: '#000000' }))
    const rejected: [object, string][] = [
      [{ ...saved, colors: [] }, 'Listen over farger må ha mellom 1 og 40 valg.'],
      [{ ...saved, colors: many }, 'Listen over farger må ha mellom 1 og 40 valg.'],
      [{ ...saved, sugars: 'Ja' }, 'Listen over sukkervalg må ha mellom 1 og 40 valg.'],
      [{ colors: saved.colors, sugars: saved.sugars }, 'Listen over emballasjer må ha mellom 1 og 40 valg.'],
      [{ ...saved, containers: ['Boks'] }, 'Ugyldig valg i listen over emballasjer.'],
      [
        { ...saved, colors: [{ name: '  ', hex: '#000000' }] },
        'Alle farger må ha et navn på opptil 80 tegn.',
      ],
      [
        { ...saved, sugars: [{ name: 'x'.repeat(81), sugarFree: true }] },
        'Alle sukkervalg må ha et navn på opptil 80 tegn.',
      ],
      [
        { ...saved, containers: [{ name: 7, shape: 'can' }] },
        'Alle emballasjer må ha et navn på opptil 80 tegn.',
      ],
      [
        { ...saved, colors: [...saved.colors, { name: 'GRØNN ', hex: '#00ff00' }] },
        '«GRØNN» står flere ganger i listen over farger.',
      ],
      [
        { ...saved, colors: [{ name: 'Blå', hex: 'blue' }] },
        'Fargen «Blå» må ha en fargekode på formen #rrggbb.',
      ],
      [
        { ...saved, colors: [{ name: 'Blå', hex: '#12345' }] },
        'Fargen «Blå» må ha en fargekode på formen #rrggbb.',
      ],
      [{ ...saved, sugars: [{ name: 'Litt', sugarFree: 'nei' }] }, 'Velg om «Litt» er sukkerfri.'],
      [
        { ...saved, containers: [{ name: 'Kartong', shape: 'box' }] },
        'Velg form for emballasjen «Kartong»: glassflaske, plastflaske eller boks.',
      ],
    ]
    for (const [body, error] of rejected)
      assert.deepEqual(await admin.send('/admin/options', body), { status: 400, value: { error } })
    assert.deepEqual((await admin.state()).options, saved)
    const full = (list: string, rest: object) =>
      Array.from({ length: 40 }, (_, i) => ({ name: (list + ' ' + i).padEnd(80, 'å'), ...rest }))
    const largest = {
      colors: full('Farge', { hex: '#abcdef' }),
      sugars: full('Sukker', { sugarFree: false }),
      containers: full('Emballasje', { shape: 'plastic' }),
    }
    // The longest lists the rules allow fit within the size limit.
    await admin.ok('/admin/options', largest)
    assert.deepEqual((await admin.state()).options, largest)
    await admin.ok('/admin/options', saved)

    // Sodas store plain text: values outside the lists are kept, and a list change without `from` renames nothing.
    const { id } = await owner.ok('/tests', testData)
    const path = '/tests/' + id
    const values = { color: 'Turkis', sugar: 'Litt', container: 'Kartong' }
    await owner.ok(path + '/entries', { name: 'Utenfor', date: '2026-12-01', ...values })
    await owner.ok(path + '/calendar', {
      entries: [
        ...(await owner.state()).tests[0].entries,
        { name: 'Listet', date: '2026-12-02', color: 'Grønn', sugar: 'Lett', container: 'Glass 0,5 l' },
      ],
    })
    await admin.ok('/admin/options', {
      ...saved,
      colors: [{ name: 'Gressgrønn', hex: '#2e9e6b' }],
    })
    assert.deepEqual(
      (await owner.state()).tests[0].entries.map(({ color, sugar, container }) => ({
        color,
        sugar,
        container,
      })),
      [values, { color: 'Grønn', sugar: 'Lett', container: 'Glass 0,5 l' }],
    )
    assert.ok(!JSON.stringify(await admin.ok('/admin/export')).includes('Gressgrønn'))

    // The lists survive a restart, and "Tøm database" brings the defaults back.
    await stop(server)
    const restarted = await start(database)
    try {
      const again = client(restarted.base)
      assert.equal((await again.state()).options.colors[0].name, 'Gressgrønn')
      await again.ok('/login', adminAccount)
      await again.ok('/admin/clear', { confirmation: 'SLETT ALT' })
      assert.deepEqual((await again.state()).options, defaultSodaOptions)
    } finally {
      await stop(restarted.server)
    }
  } finally {
    if (server.listening) await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('en bruker endrer eget navn, brukernavn, profilbilde og passord', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-profil-'))
  const database = join(dir, 'profil.sqlite')
  // A database from before profile pictures existed gets the table when the server opens it.
  const old = openStore(database)
  old.exec('DROP TABLE avatars')
  old.close()
  const { server, base } = await start(database)
  try {
    const anonymous = client(base)
    const { admin, owner, member, memberId } = await family(base)
    const { token } = await member.ok('/tokens', { name: 'Familiedashboard' })
    // The account takes part in two tests, each with a guest of the same name.
    const testIds = [
      (await owner.ok('/tests', testData)).id,
      (await admin.ok('/tests', { ...testData, name: 'Påske' })).id,
    ]
    for (const [i, leader] of [owner, admin].entries()) {
      await leader.ok('/tests/' + testIds[i] + '/participants', { userId: memberId })
      await leader.ok('/tests/' + testIds[i] + '/participants', { name: account.name })
    }

    assert.equal((await anonymous.send('/account', { name: 'Ukjent' })).status, 401)
    assert.deepEqual(
      await member.ok('/account', { firstName: ' Ann Kristin ', lastName: 'Fornyet', role: 'admin' }),
      { id: memberId },
    )
    // Only the name changed: the role is not the account's own to set.
    assert.deepEqual((await member.state()).user, {
      id: memberId,
      name: 'Ann Kristin Fornyet',
      firstName: 'Ann Kristin',
      lastName: 'Fornyet',
      username: account.username,
      role: 'user',
    })
    const tests = (await admin.state()).tests
    assert.deepEqual(tests.map((t) => t.id).sort(), [...testIds].sort())
    for (const { participants } of tests) {
      assert.deepEqual(
        participants.filter((p) => p.userId === memberId || p.name === account.name),
        [
          { id: participants[1].id, name: 'Ann Kristin Fornyet', userId: memberId },
          { id: participants[2].id, name: account.name, userId: null },
        ],
      )
    }
    assert.equal((await member.send('/account', { name: ' ' })).status, 400)
    assert.equal((await member.send('/account', { username: 'x' })).status, 400)
    assert.deepEqual(await member.send('/account', { username: organizer.username.toUpperCase() }), {
      status: 409,
      value: { error: 'Brukernavnet er opptatt.' },
    })
    await member.ok('/account', { username: 'Fornyet', name: 'Fornyet' })
    assert.equal((await member.state()).user?.username, 'fornyet')

    // A new password needs the current one, and ends the account's other sessions.
    const elsewhere = client(base)
    const login = { username: 'fornyet', password: account.password }
    await elsewhere.ok('/login', login)
    const password = randomUUID()
    for (const currentPassword of [undefined, 7, randomUUID()]) {
      assert.deepEqual(await member.send('/account', { password, currentPassword }), {
        status: 403,
        value: { error: 'Feil nåværende passord.' },
      })
    }
    const short = { password: 'kort', currentPassword: account.password }
    assert.equal((await member.send('/account', short)).status, 400)
    assert.ok((await elsewhere.state()).user)
    await member.ok('/account', { password, currentPassword: account.password })
    assert.equal((await member.state()).user?.id, memberId)
    assert.equal((await elsewhere.state()).user, null)
    assert.equal((await elsewhere.send('/login', login)).status, 401)
    await elsewhere.ok('/login', { ...login, password })
    assert.equal((await member.ok('/v1/tests', undefined, token)).tests.length, 2)

    // The picture is set, replaced and removed, and every logged-in account can fetch it.
    await member.ok('/account', { avatar: photo })
    const { users } = await owner.state()
    const hash = users.find((u) => u.id === memberId)!.avatar!
    assert.match(hash, /^[a-f0-9]{64}$/)
    assert.ok(users.every((u) => u.id === memberId || !('avatar' in u)))
    assert.equal((await member.state()).user?.avatar, hash)
    assert.equal((await member.state()).users.find((u) => u.id === memberId)?.avatar, hash)
    const picture = await owner.avatar(memberId, hash)
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), bytes)
    assert.deepEqual(
      ['content-type', 'cache-control', 'content-security-policy'].map((h) => picture.headers.get(h)),
      ['image/jpeg', 'private, max-age=31536000, immutable', "default-src 'none'; sandbox"],
    )
    assert.equal((await anonymous.avatar(memberId, hash)).status, 401)
    assert.equal((await owner.avatar('ukjent', hash)).status, 404)
    for (const invalid of ['https://invalid.test', jpegPrefix + 'bmVp', 7]) {
      assert.equal((await member.send('/account', { avatar: invalid })).status, 400)
    }
    assert.equal(
      (await member.send('/account', { avatar: jpegPrefix + 'A'.repeat(maxPhotoBytes * 2) })).status,
      413,
    )
    await member.ok('/account', { avatar: replacement })
    const replaced = (await member.state()).user!.avatar!
    assert.notEqual(replaced, hash)
    assert.equal((await owner.avatar(memberId, hash)).status, 404)
    assert.equal((await owner.avatar(memberId, replaced)).status, 200)
    // Other changes leave the picture alone.
    await member.ok('/account', { name: 'Deltaker' })
    assert.equal((await member.state()).user?.avatar, replaced)
    await member.ok('/account', { avatar: null })
    assert.ok(!('avatar' in (await member.state()).user!))
    assert.ok((await owner.state()).users.every((u) => !('avatar' in u)))
    assert.equal((await owner.avatar(memberId, replaced)).status, 404)
  } finally {
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('gjetting på nåværende passord teller mot innloggingsgrensen', async () => {
  const { server, base } = await start(':memory:')
  try {
    const admin = client(base)
    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    const password = randomUUID()
    for (let i = 0; i < 12; i++) {
      const guess = await admin.send('/account', { password, currentPassword: randomUUID() })
      assert.equal(guess.status, 403)
    }
    const right = { password, currentPassword: adminAccount.password }
    assert.equal((await admin.send('/account', right)).status, 429)
    assert.equal((await client(base).send('/login', adminAccount)).status, 429)
    // Other changes to the profile are not password attempts.
    await admin.ok('/account', { name: 'Fortsatt leder' })
  } finally {
    await stop(server)
  }
})

test('et glemt passord kan nullstilles utenfra, én gang per innstilling', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-passord-'))
  const databasePath = join(dir, 'p.sqlite')
  // What a start with the setting `name` prints, and the app after it.
  const boot = async (name: string) => {
    const app = createApp({ databasePath, setupKey: 'local-test-key' })
    const printed = await app.resetPassword(name)
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
    return { printed, server: app.server, base: 'http://127.0.0.1:' + (app.server.address() as AddressInfo).port }
  }
  const login = async (base: string, password: string) =>
    (await client(base).send('/login', { ...adminAccount, password })).status
  try {
    let app = await boot('')
    assert.equal(app.printed, undefined)
    const { owner } = await family(app.base)
    const { id: ownerId } = (await owner.state()).user!
    const db = openStore(databasePath)
    const sessions = () => db.prepare('SELECT userId FROM sessions').all().map((row) => row.userId)
    assert.equal(sessions().length, 3)
    await stop(app.server)

    app = await boot('Leder ')
    const password = /^Nytt passord for «leder»: (\S+) /.exec(app.printed ?? '')![1]
    assert.equal(sessions().length, 2)
    assert.ok(sessions().includes(ownerId))
    assert.equal(await login(app.base, adminAccount.password), 401)
    assert.equal(await login(app.base, password), 200)
    await stop(app.server)

    // The setting is still there at the next start, also after everything was deleted and set up again.
    app = await boot('leder')
    assert.equal(app.printed, undefined)
    const admin = client(app.base)
    await admin.ok('/login', { ...adminAccount, password })
    await admin.ok('/admin/clear', { confirmation: 'SLETT ALT' })
    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    await stop(app.server)
    app = await boot('leder')
    assert.equal(app.printed, undefined)
    assert.equal(await login(app.base, adminAccount.password), 200)
    await stop(app.server)

    // A name nobody has changes nothing and tells who the administrators are.
    app = await boot('ledre')
    assert.match(app.printed ?? '', /^Fant ingen konto .*«ledre»\. Administratorer: leder\./)
    assert.equal(await login(app.base, adminAccount.password), 200)
    await stop(app.server)

    // Emptied and filled in again, it acts again.
    app = await boot('')
    assert.equal(app.printed, undefined)
    await stop(app.server)
    app = await boot('leder')
    assert.match(app.printed ?? '', /^Nytt passord/)
    await stop(app.server)
    db.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('videresendte adresser teller bare fra en proxy husstanden har oppgitt', async () => {
  // Every test request comes from 127.0.0.1, so that is the proxy.
  const run = async (trustedProxies?: string[]) => {
    const { server } = createApp({ databasePath: ':memory:', setupKey: 'local-test-key', trustedProxies })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
    await client(base).ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    const login = (forwarded: string, password: string = adminAccount.password) =>
      fetch(base + '/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': forwarded, 'x-forwarded-proto': 'https' },
        body: JSON.stringify({ ...adminAccount, password }),
      })
    return { server, login }
  }
  // Without the setting, or with one that is not an address or names someone else, a made-up address gives no
  // new attempts and the cookie works over HTTP.
  for (const proxies of [undefined, ['tull', '', '127.0.0.0/', '127.0.0.0/99', '10.0.0.0/8']]) {
    const { server, login } = await run(proxies)
    try {
      assert.doesNotMatch((await login('192.0.2.1')).headers.get('set-cookie')!, /Secure/)
      const guesses = await Promise.all(Array.from({ length: 12 }, (_, i) => login('192.0.2.' + i, 'feil')))
      assert.ok(guesses.every(({ status }) => status === 401))
      assert.equal((await login('192.0.2.99')).status, 429)
    } finally {
      await stop(server)
    }
  }
  for (const proxies of [['127.0.0.1'], ['172.30.33.0/24', '127.0.0.0/8']]) {
    const { server, login } = await run(proxies)
    try {
      // The proxy adds the address it saw last. What the sender wrote before it does not count.
      const guesses = await Promise.all(
        Array.from({ length: 12 }, (_, i) => login(`198.51.100.${i}, 192.0.2.1`, 'feil')),
      )
      assert.ok(guesses.every(({ status }) => status === 401))
      assert.equal((await login('198.51.100.99, 192.0.2.1')).status, 429)
      const other = await login('192.0.2.2')
      assert.equal(other.status, 200)
      assert.match(other.headers.get('set-cookie')!, /; Secure$/)
    } finally {
      await stop(server)
    }
  }
})

test('oppdiktede adresser gjennom en proxy gir ikke flere forsøk enn proxyens egen grense', () => {
  const limit = loginLimiter()
  for (let i = 0; i < 60; i++) limit('203.0.113.' + i, '172.30.33.5')
  assert.throws(() => limit('203.0.113.99', '172.30.33.5'), /For mange innloggingsforsøk/)
  // A login that succeeds gives its attempt back, and those not coming through the proxy are not affected.
  const other = loginLimiter()
  for (let i = 0; i < 70; i++) other('203.0.113.' + i, '172.30.33.5')()
  limit('192.0.2.1', null)
})

test('administrator endrer brukere, og minst én administrator består', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-brukere-'))
  const database = join(dir, 'brukere.sqlite')
  const { server, base } = await start(database)
  try {
    const anonymous = client(base)
    const { admin, owner, member, memberId } = await family(base)
    const adminId = (await admin.state()).user!.id
    const path = '/users/' + memberId
    const { id: testId } = await owner.ok('/tests', testData)
    await owner.ok('/tests/' + testId + '/participants', { userId: memberId })

    assert.equal((await anonymous.send(path, { name: 'Ukjent' })).status, 401)
    assert.equal((await owner.send(path, { name: 'Ukjent' })).status, 403)
    assert.equal((await member.send(path, { role: 'admin' })).status, 403)
    assert.equal((await admin.send('/users/ukjent', { name: 'Ukjent' })).status, 404)
    assert.equal((await admin.send(path, { role: 'sjef' })).status, 400)
    assert.deepEqual(await admin.send(path, { username: adminAccount.username }), {
      status: 409,
      value: { error: 'Brukernavnet er opptatt.' },
    })
    assert.deepEqual((await admin.state()).users.find((u) => u.id === memberId), {
      id: memberId,
      name: account.name,
      firstName: account.name,
      lastName: '',
      username: account.username,
      role: 'user',
      apiKeys: 0,
    })

    assert.deepEqual(
      await admin.ok(path, { name: 'Omdøpt', username: 'omdopt', role: 'admin', avatar: photo }),
      { id: memberId },
    )
    const edited = (await member.state()).user!
    assert.deepEqual(
      [edited.name, edited.username, edited.role, typeof edited.avatar],
      ['Omdøpt', 'omdopt', 'admin', 'string'],
    )
    assert.equal((await owner.state()).tests[0].participants[1].name, 'Omdøpt')
    assert.equal((await admin.avatar(memberId, edited.avatar!)).status, 200)

    // With two administrators either can step down, but never the last one.
    await member.ok('/users/' + adminId, { role: 'user' })
    assert.equal((await admin.send(path, { name: 'Ukjent' })).status, 403)
    const last = { status: 409, value: { error: 'Appen må ha minst én administrator.' } }
    assert.deepEqual(await member.send(path, { role: 'user' }), last)
    assert.deepEqual(await member.send(path, { name: 'Deltaker', role: 'user' }), last)
    assert.equal((await member.state()).user?.name, 'Omdøpt')
    await member.ok(path, { role: 'admin', name: 'Deltaker' })
    await member.ok('/users/' + adminId, { role: 'admin' })
    await admin.ok(path, { role: 'user' })
    assert.equal((await member.state()).user?.role, 'user')

    // A reset needs no current password and logs the account out everywhere.
    const reset = randomUUID()
    assert.equal((await admin.send(path, { password: 'kort' })).status, 400)
    assert.ok((await member.state()).user)
    await admin.ok(path, { password: reset })
    assert.equal((await member.state()).user, null)
    const login = { username: 'omdopt', password: account.password }
    assert.equal((await member.send('/login', login)).status, 401)
    await member.ok('/login', { ...login, password: reset })
    // An administrator who resets their own password stays logged in here only.
    const elsewhere = client(base)
    await elsewhere.ok('/login', adminAccount)
    await admin.ok('/users/' + adminId, { password: randomUUID() })
    assert.equal((await admin.state()).user?.id, adminId)
    assert.equal((await elsewhere.state()).user, null)

    const stored = () => {
      const db = openStore(database)
      try {
        return db.prepare('SELECT COUNT(*) AS n FROM avatars').get()!.n
      } finally {
        db.close()
      }
    }
    assert.equal(stored(), 1)
    await admin.ok('/admin/clear', { confirmation: 'SLETT ALT' })
    assert.equal(stored(), 0)
    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    assert.equal((await admin.avatar(memberId, edited.avatar!)).status, 404)
  } finally {
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('dagens brus kan hentes som JSON og bilde med en API-nøkkel', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-i-dag-'))
  const { server, base } = await start(join(dir, 'i-dag.sqlite'))
  try {
    const { admin, owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'I dag', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const add = async (name: string, offset: number, extra = {}): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset), ...extra })).id
    await add('Gårsdagens brus', -1, { photo })
    const bonus = await add('Dagens bonus', 0, { bonus: true, photo })
    const main = await add('Dagens brus', 0)
    await add('Hemmelig brus', 1, { photo })
    const score = { taste: 6, texture: 7, christmas: 8 }
    await owner.ok(path + '/scores', { ...score, participantId: pid, entryId: main })
    const leaderSeat = (await owner.state()).tests[0].participants[0].id
    await owner.ok(path + '/scores', { entryId: main, participantId: leaderSeat, skip: true })
    const { token } = await member.ok('/tokens', { name: 'Dashboard' })
    const api = '/v1/tests/' + id + '/today'

    // The main soda comes first, then bonus sodas, each with its ranking.
    const today = await member.ok(api, undefined, token)
    assert.deepEqual(
      [today.date, today.photo, today.entries.map((e: { id: string }) => e.id)],
      [day(0), true, [main, bonus]],
    )
    assert.deepEqual(
      [today.entries[0].average, today.entries[0].count, today.entries[0].rank],
      [7, 1, 1],
    )
    assert.deepEqual([today.entries[1].average, today.entries[1].count], [null, 0])
    assert.ok(!('photoId' in today.entries[1]))
    assert.ok(!JSON.stringify(today).includes('Hemmelig'))

    // Without a photo on the main soda, the picture is the bonus soda's.
    const picture = await fetch(base + '/api' + api + '.jpg', {
      headers: { authorization: 'Basic ' + Buffer.from('ha:' + token).toString('base64') },
    })
    assert.equal(picture.status, 200)
    assert.equal(picture.headers.get('content-type'), 'image/jpeg')
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), bytes)
    assert.equal((await fetch(base + '/api' + api + '.jpg')).status, 401)

    // Without its own photo the bonus soda shows its product photo, until that is deleted.
    await owner.ok(path + '/entries', {
      id: bonus,
      name: 'Dagens bonus',
      date: day(0),
      bonus: true,
      photo: null,
    })
    assert.equal((await member.ok(api, undefined, token)).photo, true)
    const product = (await admin.state()).products.find((p) => p.brand === 'Dagens' && p.name === 'bonus')!
    await admin.ok('/admin/products/' + product.id, { removePhoto: product.photos![0].id })
    assert.equal((await member.send(api + '.jpg', undefined, token)).status, 404)
    assert.equal((await member.ok(api, undefined, token)).photo, false)
  } finally {
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('bruser til og med i dag som mangler poeng kan hentes med en API-nøkkel', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-mangler-'))
  const { server, base } = await start(join(dir, 'mangler.sqlite'))
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Mangler', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    const { id: pid } = await owner.ok(path + '/participants', { userId: memberId })
    const leader = (await owner.state()).tests[0].participants.find((p) => p.id !== pid)!.id
    const add = async (name: string, offset: number, extra = {}): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset), ...extra })).id
    const bonus = await add('Dagens bonus', 0, { bonus: true, photo })
    const main = await add('Dagens brus', 0)
    const yesterday = await add('Gårsdagens brus', -1)
    await add('Morgendagens brus', 1)
    const { token } = await member.ok('/tokens', { name: 'Dashboard' })
    const { token: full } = await owner.ok('/tokens', { name: 'Full', access: 'full' })
    const missing = async (key = token) => {
      const result = await member.ok('/v1' + path + '/unscored', undefined, key)
      assert.equal(result.date, day(0))
      assert.ok(result.entries.every((e: object) => !('photoId' in e)))
      return result.entries.map((e: { id: string; missing: { id: string }[] }) => [
        e.id,
        e.missing.map((p) => p.id).sort(),
      ])
    }
    const both = [leader, pid].sort()
    const score = { taste: 6, texture: 7, christmas: 8 }

    // Oldest first, bonus sodas after the main one, and never tomorrow's, not even with full access.
    assert.deepEqual(await missing(), [[yesterday, both], [main, both], [bonus, both]])
    assert.deepEqual(await missing(full), await missing())

    // A score or sitting out removes the participant, and a finished soda leaves the list.
    await owner.ok(path + '/scores', { ...score, participantId: pid, entryId: yesterday })
    assert.deepEqual((await missing())[0], [yesterday, [leader]])
    await owner.ok(path + '/scores', { entryId: yesterday, participantId: leader, skip: true })
    assert.deepEqual(await missing(), [[main, both], [bonus, both]])
    assert.equal((await fetch(base + '/api/v1' + path + '/unscored')).status, 401)
  } finally {
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('bildet av en brus kan hentes på id uten å avsløre skjulte bruser', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-bilde-'))
  const { server, base } = await start(join(dir, 'bilde.sqlite'))
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Bilder', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    await owner.ok(path + '/participants', { userId: memberId })
    const add = async (name: string, offset: number, extra = {}): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset), ...extra })).id
    const own = await add('Ringnes Julebrus', -1, { photo })
    const product = await add('Ringnes Julebrus', 0)
    const bare = await add('Uten bilde', 0, { bonus: true })
    const secret = await add('Hemmelig brus', 1, { photo })
    const { token } = await member.ok('/tokens', { name: 'Dashboard', access: 'participant' })
    const { token: full } = await owner.ok('/tokens', { name: 'Full', access: 'full' })
    const picture = (entryId: string, key?: string) =>
      fetch(base + '/api/v1' + path + '/entries/' + entryId + '.jpg', {
        headers: key
          ? { authorization: 'Basic ' + Buffer.from('ha:' + key).toString('base64') }
          : {},
      })

    for (const entryId of [own, product]) {
      const response = await picture(entryId, token)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('content-type'), 'image/jpeg')
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
    }
    assert.equal((await picture(bare, token)).status, 404)
    assert.equal((await picture('ukjent', token)).status, 404)
    assert.equal((await picture(own)).status, 401)

    assert.equal((await picture(secret, token)).status, 404)
    assert.equal((await picture(secret, full)).status, 200)
    await owner.ok(path, { name: 'Bilder', startDate: day(-1), endDate: day(1), reveal: 'peek' })
    assert.equal((await owner.state()).tests[0].reveal, 'peek')
    assert.equal((await picture(secret, token)).status, 404)
  } finally {
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('signerte bildelenker virker uten nøkkel, men bare for bildet de ble laget for', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-lenke-'))
  const file = join(dir, 'lenke.sqlite')
  let { server, base } = await start(file)
  const db = new DatabaseSync(file)
  try {
    const { owner, member, memberId } = await family(base)
    const { id } = await owner.ok('/tests', { name: 'Lenker', startDate: day(-1), endDate: day(1) })
    const path = '/tests/' + id
    await owner.ok(path + '/participants', { userId: memberId })
    const add = async (name: string, offset: number, extra = {}): Promise<string> =>
      (await owner.ok(path + '/entries', { name, date: day(offset), ...extra })).id
    const own = await add('Ringnes Julebrus', -1, { photo })
    const product = await add('Ringnes Julebrus', 0)
    const bare = await add('Uten bilde', 0, { bonus: true })
    await add('Hemmelig brus', 1, { photo })
    const { token, id: keyId } = await member.ok('/tokens', { name: 'Dashboard', access: 'participant' })
    const images = async (): Promise<Record<string, string>> =>
      Object.fromEntries(
        (await member.ok('/v1' + path + '/unscored', undefined, token)).entries.map(
          (e: { id: string; image: string | null }) => [e.id, e.image],
        ),
      )
    const status = async (url: string) => (await fetch(url)).status

    const links = await images()
    assert.deepEqual(Object.keys(links).sort(), [own, product, bare].sort())
    assert.equal(links[bare], null)
    assert.deepEqual(await images(), links)
    for (const entryId of [own, product]) {
      assert.ok(links[entryId].startsWith(base + '/api/v1/'))
      const response = await fetch(links[entryId])
      assert.equal(response.status, 200)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
    }

    // A changed signature, another soda, a later expiry and another endpoint are all refused.
    const edit = (name: string, value: string) => {
      const url = new URL(links[own])
      url.searchParams.set(name, value)
      return url.href
    }
    const until = Number(new URL(links[own]).searchParams.get('expires'))
    assert.ok(until * 1000 >= Date.now() + 86_400_000)
    assert.equal(await status(edit('signature', 'feil')), 403)
    assert.equal(await status(links[own].replace(own, product)), 403)
    assert.equal(await status(edit('expires', String(until + 1))), 403)
    assert.equal(await status(links[own].replace('/entries/' + own + '.jpg', '')), 401)

    // An expired link is refused even with a correct signature.
    const { hash } = db.prepare('SELECT hash FROM tokens WHERE id=?').get(keyId) as { hash: string }
    const photoId = (await owner.state()).tests[0].entries.find((e) => e.id === own)!.photoId!
    assert.equal(signPicture(hash, id, own, photoId, until), new URL(links[own]).searchParams.get('signature'))
    const past = Math.floor(Date.now() / 1000) - 1
    const expired = new URL(edit('expires', String(past)))
    expired.searchParams.set('signature', signPicture(hash, id, own, photoId, past))
    assert.equal(await status(expired.href), 403)

    // A new picture gives a new link and ends the old one.
    await owner.ok(path + '/entries', {
      id: own,
      name: 'Ringnes Julebrus',
      date: day(-1),
      photo: replacement,
    })
    const renewed = (await images())[own]
    assert.notEqual(renewed, links[own])
    assert.equal(await status(links[own]), 403)
    assert.equal(await status(renewed), 200)

    // PUBLIC_ORIGIN replaces the address of the call.
    await stop(server)
    ;({ server, base } = await start(file, 'https://brus.example'))
    const response = await fetch(base + '/api/v1' + path + '/unscored', {
      headers: { authorization: 'Bearer ' + token },
    })
    const entries = (await response.json()).entries as { id: string; image: string }[]
    const link = new URL(entries.find((e) => e.id === own)!.image)
    assert.equal(link.origin, 'https://brus.example')
    const local = base + link.pathname + link.search
    assert.equal(await status(local), 200)

    // Revoking the key ends its links.
    db.prepare('DELETE FROM tokens WHERE id=?').run(keyId)
    assert.equal(await status(local), 403)
  } finally {
    db.close()
    await stop(server)
    await rm(dir, { recursive: true, force: true })
  }
})
