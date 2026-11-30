import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { createApp } from '../server/index.ts'
import type { AppState, TasteTest } from '../shared/types.ts'
import { standings } from '../shared/ranking.ts'
import { jpegPrefix, maxPhotoBytes, photoUrl } from '../shared/photo.ts'

async function start(databasePath: string) {
  const { server } = createApp({ databasePath, setupKey: 'local-test-key' })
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
  }
}

const adminAccount = { name: 'Testleder', username: 'leder', password: 'lokalt testpassord' }
const account = { name: 'Deltaker', username: 'deltaker', password: 'langt testpassord' }
const testData = { name: 'Advent', startDate: '2026-12-01', endDate: '2026-12-24' }

test('brusbilder følger tilgang, redigering og sikkerhetskopi', async () => {
  const { server, base } = await start(':memory:')
  try {
    const owner = client(base),
      member = client(base),
      anonymous = client(base)
    await owner.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    const user = await owner.ok('/users', account)
    await member.ok('/login', account)
    const { id } = await owner.ok('/tests', testData)
    const path = '/tests/' + id + '/entries'
    const entry = { name: 'Rød', date: testData.startDate }
    const bytes = Buffer.from(
      '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCRADKW/9k=',
      'base64',
    )
    const photo = jpegPrefix + bytes.toString('base64')
    const first = await owner.ok(path, { ...entry, photo })
    const photoId = (await owner.state()).tests[0].entries[0].photoId!
    assert.deepEqual(Buffer.from(await (await owner.photo(id, photoId)).arrayBuffer()), bytes)
    assert.equal((await anonymous.photo(id, photoId)).status, 401)
    assert.equal((await member.photo(id, photoId)).status, 404)
    await owner.ok('/tests/' + id + '/participants', { userId: user.id })
    assert.equal((await member.photo(id, photoId)).headers.get('content-type'), 'image/jpeg')
    const edit = { ...entry, id: first.id }
    assert.equal((await member.send(path, { ...edit, photo: null })).status, 403)
    await owner.ok(path, { ...edit, name: 'Rød flaske' })
    for (const invalid of ['https://invalid.test', jpegPrefix + 'bmVp']) {
      assert.equal((await owner.send(path, { ...edit, photo: invalid })).status, 400)
    }
    assert.equal(
      (await owner.send(path, { ...edit, photo: jpegPrefix + 'A'.repeat(maxPhotoBytes * 2) }))
        .status,
      413,
    )
    const backup = await owner.ok('/admin/export')
    assert.equal(backup.tests[0].photos[photoId], photo)
    assert.equal((await owner.ok('/admin/import', backup)).skippedTests, 1)
    const changed = structuredClone(backup)
    delete changed.tests[0].photos[photoId]
    assert.equal((await owner.send('/admin/import', changed)).status, 400)

    const second = await owner.ok(path, { ...entry, bonus: true, photo })
    // Same JPEG with a comment segment, giving the replacement its own image ID.
    const replacement =
      jpegPrefix +
      Buffer.concat([
        bytes.subarray(0, 2),
        Buffer.from('fffe000361', 'hex'),
        bytes.subarray(2),
      ]).toString('base64')
    await owner.ok(path, { ...edit, photo: replacement })
    const replacementId = (await owner.state()).tests[0].entries[0].photoId!
    assert.notEqual(replacementId, photoId)
    assert.equal((await owner.photo(id, photoId)).status, 200)
    await owner.ok(path, { ...entry, id: second.id, bonus: true, photo: null })
    assert.equal((await owner.photo(id, photoId)).status, 404)
    assert.equal((await owner.photo(id, replacementId)).status, 200)

    await owner.ok('/admin/clear', { confirmation: 'TØM DATABASE' })
    await owner.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    await owner.ok('/admin/import', backup)
    assert.deepEqual(Buffer.from(await (await owner.photo(id, photoId)).arrayBuffer()), bytes)
    assert.equal((await owner.photo(id, replacementId)).status, 404)
  } finally {
    await stop(server)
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
    assert.equal((await member.send('/tests/import-2025', {})).status, 403)
    assert.equal((await owner.send('/tests', { ...testData, startDate: '2026-02-30' })).status, 400)
    const { id } = await owner.ok('/tests', testData)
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
    await member.ok(path + '/scores', { ...score, taste: 0 })
    await member.ok(path + '/scores', { ...score, texture: 7.5, christmas: 9.5 })
    await owner.ok(path + '/scores', { ...score, participantId: guestId })
    await owner.ok(path + '/scores', { ...score, entryId: bonusId, participantId: guestId })
    const memberTest = (await member.state()).tests[0]
    assert.equal(memberTest.scores.length, 3)
    assert.equal(memberTest.scores.find((s) => s.participantId === pid)?.texture, 7.5)
    assert.ok(memberTest.activity.some((a) => a.text.includes('på vegne av Gjest')))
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
        [1, 8],
      ],
    )
    assert.equal(rankings.winners.length, 2)
    assert.equal((await outsider.send('/tokens/' + tokenId + '/revoke', {})).status, 404)
    await member.ok('/tokens/' + tokenId + '/revoke', {})
    assert.equal((await member.send('/v1/tests', undefined, token)).status, 401)
    await member.ok('/logout', {})
    assert.equal((await member.state()).user, null)

    const first = await owner.ok('/tests/import-2025', {})
    assert.deepEqual(await owner.ok('/tests/import-2025', {}), first)
    const archive = (await owner.state()).tests.find((t) => t.id === first.id)!
    assert.equal(archive.entries.length, 25)
    assert.equal(archive.scores.length, 100)
    assert.ok(archive.participants.every((p) => p.userId === null))
    assert.ok(archive.scores.some((s) => s.taste === 7.2))
    assert.ok(standings(archive).length > 0)
    await stop(server)
    const restarted = await start(database)
    base = restarted.base
    server = restarted.server
    const reopened = client(base)
    await reopened.ok('/login', adminAccount)
    const persisted = (await reopened.state()).tests.find((t) => t.id === id)
    assert.deepEqual(persisted?.scores, memberTest.scores)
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
  } finally {
    await stop(server)
  }
})

test('administrator eksporterer JSON, tømmer databasen og importerer 2025 etter nytt oppsett', async () => {
  const { server, base } = await start(':memory:')
  try {
    const admin = client(base)
    const member = client(base)
    const anonymous = client(base)
    const clear = { confirmation: 'TØM DATABASE' }
    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    await admin.ok('/users', account)
    await member.ok('/login', account)
    const { token } = await admin.ok('/tokens', { name: 'Testnøkkel' })
    const archive = await admin.ok('/tests/import-2025', {})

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
    assert.equal((await admin.state()).tests[0].id, archive.id)
    assert.equal((await admin.ok('/admin/import', backup)).skippedTests, 1)
    assert.deepEqual(await admin.ok('/admin/clear', clear), { ok: true, setupRequired: true })
    assert.equal((await member.state()).user, null)
    assert.equal((await admin.state()).setupRequired, true)
    assert.equal((await admin.send('/v1/tests', undefined, token)).status, 401)
    assert.equal((await admin.send('/login', adminAccount)).status, 401)

    await admin.ok('/setup', { ...adminAccount, setupKey: 'local-test-key' })
    assert.deepEqual((await admin.state()).tests, [])
    assert.deepEqual(await admin.ok('/admin/import', backup), { importedTests: 1, skippedTests: 0 })
    assert.equal((await admin.ok('/tests/import-2025', {})).id, archive.id)
    const restored = (await admin.state()).tests[0]
    assert.equal(restored.entries.length, 25)
    assert.equal(restored.scores.length, 100)
    assert.equal(restored.ownerId, (await admin.state()).user?.id)
  } finally {
    await stop(server)
  }
})
