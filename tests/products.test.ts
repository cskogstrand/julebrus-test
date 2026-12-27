import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { AppState, Entry, Product, TasteTest } from '../shared/types.ts'
import { osloToday } from '../shared/date.ts'
import { byProduct, similarBrands, splitSodaName } from '../shared/products.ts'
import { createApp } from '../server/index.ts'
import { exportDatabase, importDatabase } from '../server/database-transfer.ts'
import { HttpError, openStore } from '../server/store.ts'

async function start(databasePath: string) {
  const { server } = createApp({ databasePath, setupKey: 'local-test-key' })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const stop = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeIdleConnections()
    })
  return { base, stop }
}

function client(base: string) {
  let cookie = ''
  async function send(path: string, body?: object) {
    const response = await fetch(base + '/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const received = response.headers.get('set-cookie')
    if (received) cookie = received.split(';')[0]
    return { status: response.status, value: await response.json() }
  }
  async function ok(path: string, body?: object) {
    const result = await send(path, body)
    assert.ok(result.status < 300, `${path} failed: ${JSON.stringify(result)}`)
    return result.value
  }
  return { send, ok, state: async () => (await ok('/state')) as AppState }
}

function day(offset: number) {
  const date = new Date(osloToday())
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

// An administrator, a test leader and a participant, each logged in.
async function family(base: string) {
  const admin = client(base),
    leader = client(base),
    member = client(base)
  const password = 'lokalt testpassord'
  await admin.ok('/setup', {
    name: 'Admin',
    username: 'admin',
    password,
    setupKey: 'local-test-key',
  })
  await admin.ok('/users', { name: 'Leder', username: 'leder', password })
  const { id: memberId } = await admin.ok('/users', {
    name: 'Deltaker',
    username: 'deltaker',
    password,
  })
  await leader.ok('/login', { username: 'leder', password })
  await member.ok('/login', { username: 'deltaker', password })
  return { admin, leader, member, memberId: memberId as string }
}

const glass = { color: 'Brun', sugar: 'Ja', container: 'Glassflaske' }

test('navnet på en brus deles i merke og navn', () => {
  const cases: [string, string[], string, string][] = [
    ['Nøysom - Gamlebyens julebrus', [], 'Nøysom', 'Gamlebyens julebrus'],
    ['Unil; sukkerfri julebrus', [], 'Unil', 'Sukkerfri julebrus'],
    ['Aass\tjulebrus', [], 'Aass', 'Julebrus'],
    [
      'Hamar og Lillehammer Bryggeri lett julebrus',
      ['Hamar', 'Hamar og Lillehammer Bryggeri'],
      'Hamar og Lillehammer Bryggeri',
      'Lett julebrus',
    ],
    ['ringnes julebrus (glass)', ['Ringnes'], 'Ringnes', 'Julebrus'],
    ['Aass Julebrus', ['Aas'], 'Aass', 'Julebrus'],
    ['Oskar  Sylte Rudolf & Nissens julebrus', [], 'Oskar Sylte Rudolf & Nissens', 'Julebrus'],
    ['Hansa Fersk Juleøl', [], 'Hansa Fersk', 'Juleøl'],
    ['Solo Super', [], 'Solo', 'Super'],
    ['Ringnes', [], 'Ringnes', 'Julebrus'],
    ['Nøysom - Gamlebyens julebrus (Reprise)', [], 'Nøysom', 'Gamlebyens julebrus'],
    ['   ', [], '', ''],
  ]
  for (const [text, brands, brand, name] of cases)
    assert.deepEqual(splitSodaName(text, brands), { brand, name }, text)
})

test('samme produkt to ganger i en kalender grupperes sammen, uansett store og små bokstaver', () => {
  const soda = (key: string, name: string, container = 'Glassflaske') => ({
    key,
    brand: 'Fjellbrus',
    name,
    color: 'Rød',
    sugar: 'Ja',
    container,
  })
  const groups = byProduct([soda('a', 'Julebrus'), soda('b', 'julebrus'), soda('c', 'Julebrus', 'Boks')])
  const repeated = [...groups.values()].filter((list) => list.length > 1)
  assert.deepEqual(repeated.map((list) => list.map((item) => item.key)), [['a', 'b']])
})

test('brusene kobles til produkter som finnes fra før eller opprettes, også i samlet lagring', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-produkter-'))
  const { base, stop } = await start(join(dir, 'p.sqlite'))
  try {
    const { admin, leader, member } = await family(base)
    const { id } = await leader.ok('/tests', { name: 'Advent', startDate: day(1), endDate: day(6) })
    const path = '/tests/' + id
    const ringnes = { brand: 'Ringnes', productName: 'Julebrus', ...glass }
    const first = await leader.ok(path + '/entries', {
      ...ringnes,
      name: 'ignoreres',
      date: day(1),
    })
    await leader.ok(path + '/entries', {
      ...ringnes,
      brand: ' ringnes ',
      productName: 'JULEBRUS',
      date: day(2),
    })
    let state = await leader.state()
    assert.equal(state.products.length, 1)
    const [product] = state.products
    assert.deepEqual(
      state.tests[0].entries.map((e) => [e.productId, e.name, e.brand, e.productName]),
      [
        [product.id, 'Ringnes Julebrus', 'Ringnes', 'Julebrus'],
        [product.id, 'Ringnes Julebrus', 'Ringnes', 'Julebrus'],
      ],
    )

    // The whole calendar: same values reuse the product, another container is another product,
    // and a row without a brand stays a free-text soda.
    const saved = state.tests[0].entries
    const rows = [
      ...saved.map(({ id, date, bonus, color, sugar, container, brand, productName }) => ({
        id,
        date,
        bonus,
        color,
        sugar,
        container,
        brand,
        productName,
      })),
      { ...ringnes, container: 'Aluboks', date: day(3) },
      { ...ringnes, brand: 'RINGNES', date: day(4) },
      { name: 'Fritekst', date: day(5), color: '', sugar: '', container: '' },
    ]
    await leader.ok(path + '/calendar', { entries: rows })
    state = await leader.state()
    const entries = state.tests[0].entries
    assert.equal(state.products.length, 3)
    const can = state.products.find((p) => p.container === 'Aluboks')!
    // A row without a brand has its name split, and gets a product too.
    const typed = state.products.find((p) => p.brand === 'Fritekst')!
    assert.deepEqual(
      entries.map((e) => e.productId),
      [product.id, product.id, can.id, product.id, typed.id],
    )
    assert.equal(entries[4].name, 'Fritekst Julebrus')

    // A new colour points the soda to another product and leaves the old one as it is.
    await leader.ok(path + '/entries', { ...ringnes, id: first.id, date: day(1), color: 'Rød' })
    state = await leader.state()
    assert.equal(state.products.length, 4)
    const red = state.products.find((p) => p.color === 'Rød')!
    assert.equal(state.tests[0].entries[0].productId, red.id)
    assert.ok(state.products.some((p) => p.id === product.id))
    // A row without a brand is split into brand and name, in the case it was typed.
    await leader.ok(path + '/entries', { id: first.id, name: 'Egen brus', date: day(1) })
    state = await leader.state()
    assert.deepEqual(
      [state.tests[0].entries[0].name, state.tests[0].entries[0].brand],
      ['Egen brus', 'Egen'],
    )

    assert.equal((await leader.send(path + '/entries', { brand: 'X', date: day(6) })).status, 400)
    assert.equal(
      (
        await leader.send(path + '/entries', {
          brand: 'X'.repeat(81),
          productName: 'Y',
          date: day(6),
        })
      ).status,
      400,
    )
    // Admin only.
    for (const who of [leader, member, client(base)]) {
      const status = who === leader || who === member ? 403 : 401
      assert.equal(
        (await who.send('/admin/products/' + product.id, { remove: true })).status,
        status,
      )
      assert.equal((await who.send('/admin/brands', { from: 'Ringnes', to: 'X' })).status, status)
    }
    assert.ok((await admin.state()).products.length === 5)
  } finally {
    await stop()
  }
})

test('administrator gir nytt navn, slår sammen og sletter produkter', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-produkter-'))
  const { base, stop } = await start(join(dir, 'p.sqlite'))
  try {
    const { admin, leader } = await family(base)
    const { id } = await leader.ok('/tests', { name: 'Advent', startDate: day(1), endDate: day(4) })
    const path = '/tests/' + id
    const add = (date: string, brand: string, productName: string, extra = {}) =>
      leader.ok(path + '/entries', { brand, productName, date, ...glass, ...extra })
    await add(day(1), 'Aas', 'Julebrus')
    await add(day(2), 'Aass', 'Julebrus')
    await add(day(3), 'Aas', 'Juleøl')
    await add(day(4), 'Mack', 'Julebrus', { container: 'Aluboks' })
    const product = (state: AppState, brand: string, name: string) =>
      state.products.find((p) => p.brand === brand && p.name === name)!
    let state = await admin.state()
    assert.equal(state.products.length, 4)

    // An edit that makes a product equal another merges the two.
    const mack = product(state, 'Mack', 'Julebrus')
    const edited = await admin.ok('/admin/products/' + mack.id, { ...mack, name: 'Jule brus' })
    assert.deepEqual(edited, { id: mack.id, merged: false, label: 'Mack Jule brus' })
    let entries = (await admin.state()).tests[0].entries
    assert.equal(entries[3].name, 'Mack Jule brus')
    const { token } = await admin.ok('/tokens', { name: 'Integrasjon' })
    const calendar = await (
      await fetch(base + '/api/v1/tests/' + id + '/calendar', {
        headers: { authorization: 'Bearer ' + token },
      })
    ).json()
    assert.equal(calendar.calendar[3].name, 'Mack Jule brus')
    assert.equal(calendar.calendar[3].productName, 'Jule brus')

    const aas = product(state, 'Aas', 'Julebrus')
    const aass = product(state, 'Aass', 'Julebrus')
    const merged = await admin.ok('/admin/products/' + aas.id, { ...aas, brand: 'AASS' })
    assert.deepEqual(merged, { id: aass.id, merged: true, label: 'Aass Julebrus' })
    state = await admin.state()
    assert.equal(state.products.length, 3)
    entries = state.tests[0].entries
    assert.deepEqual(
      entries.slice(0, 2).map((e) => [e.productId, e.name]),
      [
        [aass.id, 'Aass Julebrus'],
        [aass.id, 'Aass Julebrus'],
      ],
    )

    // Renaming a brand moves all its products, merging those that collide.
    await add(day(4), 'Aass', 'Juleøl', { id: entries[3].id })
    state = await admin.state()
    assert.equal(state.products.length, 4)
    const renamed = await admin.ok('/admin/brands', { from: 'aas', to: ' Aass ' })
    assert.deepEqual(renamed, { products: 1, merged: 1 })
    state = await admin.state()
    assert.equal(state.products.length, 3)
    entries = state.tests[0].entries
    assert.equal(entries[2].productId, entries[3].productId)
    assert.equal(entries[2].name, 'Aass Juleøl')
    assert.equal((await admin.send('/admin/brands', { from: 'Finnes ikke', to: 'X' })).status, 404)
    assert.equal((await admin.send('/admin/brands', { from: 'Aass', to: '' })).status, 400)

    // Only a product no soda uses can be deleted.
    const used = await admin.send('/admin/products/' + aass.id, { remove: true })
    assert.equal(used.status, 409)
    const leftover = product(state, 'Mack', 'Jule brus')
    assert.equal((await admin.send('/admin/products/' + leftover.id, { remove: true })).status, 200)
    assert.equal((await admin.state()).products.length, 2)
    assert.equal((await admin.send('/admin/products/' + leftover.id, { remove: true })).status, 404)
    const invalid = await admin.send('/admin/products/' + aass.id, { ...aass, brand: '' })
    assert.equal(invalid.status, 400)
  } finally {
    await stop()
  }
})

const pixel =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCRADKW/9k='
// Another image: the same JPEG with a comment segment.
const comment = Buffer.from(pixel.split(',')[1], 'base64')
const pixel2 =
  'data:image/jpeg;base64,' +
  Buffer.concat([
    comment.subarray(0, 2),
    Buffer.from('fffe000361', 'hex'),
    comment.subarray(2),
  ]).toString('base64')

test('testlederen retter en brus i egne kalendere, og administrator retter overalt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-retting-'))
  const { base, stop } = await start(join(dir, 'p.sqlite'))
  try {
    const { admin, leader, member, memberId } = await family(base)
    const period = { startDate: day(-1), endDate: day(3) }
    const create = async (who: typeof admin, name: string) => {
      const { id } = await who.ok('/tests', { name, ...period })
      await who.ok('/tests/' + id + '/participants', { userId: memberId })
      return id as string
    }
    const [mine, second, foreign] = [
      await create(leader, 'Min'),
      await create(leader, 'Min andre'),
      await create(admin, 'Andres'),
    ]
    const soda = { brand: 'Aas', productName: 'Julebrus', color: '', sugar: 'Ja', container: 'Boks' }
    const add = async (who: typeof admin, id: string, date: string, extra = {}) =>
      (await who.ok('/tests/' + id + '/entries', { ...soda, date, ...extra })).id as string
    const door = await add(leader, mine, day(-1), { photo: pixel })
    const other = await add(leader, second, day(0))
    const entry = async (testId: string, id: string, who = admin) =>
      (await who.state()).tests.find((t) => t.id === testId)!.entries.find((e) => e.id === id)!
    const correct = (who: typeof admin, id: string, body: object, testId = mine) =>
      who.send('/tests/' + testId + '/correct', { id, ...body })
    const participantId = (await leader.state()).tests.find((t) => t.id === mine)!.participants[0].id
    await leader.ok('/tests/' + mine + '/scores', { entryId: door, participantId, taste: 5, texture: 5, christmas: 5 })

    // Only the test leader or an administrator, and only sodas in that calendar.
    assert.equal((await correct(member, door, { color: 'Rød' })).status, 403)
    assert.equal((await correct(leader, 'x', { color: 'Rød' }, foreign)).status, 404)
    assert.equal((await correct(leader, other, { color: 'Rød' })).status, 404)
    assert.equal((await correct(leader, door, { brand: '' })).status, 400)

    // Only their own calendars use it: the product itself is corrected, in both.
    const before = await entry(mine, door)
    const fixed = await correct(leader, door, { brand: 'Aass', color: 'Rød' })
    assert.deepEqual([fixed.status, fixed.value.id, fixed.value.tests.sort()], [200, door, [mine, second].sort()])
    const after = await entry(mine, door)
    assert.deepEqual(after, { ...before, brand: 'Aass', name: 'Aass Julebrus', color: 'Rød' })
    assert.equal((await entry(second, other)).productId, before.productId)
    let state = await leader.state()
    assert.equal(state.products.length, 1)
    assert.equal(state.tests.find((t) => t.id === mine)!.scores.length, 1)
    assert.equal(state.tests.find((t) => t.id === second)!.activity[0].text, 'Leder rettet Aass Julebrus.')
    assert.deepEqual((await correct(leader, door, { color: 'Rød' })).value, { id: door, tests: [] })

    // Someone else's calendar has it too, behind a door that is still closed.
    const secret = await add(admin, foreign, day(2), { brand: 'Aass', color: 'Rød' })
    const elsewhere = async (who: typeof admin) =>
      JSON.stringify((await who.state()).tests.find((t) => t.id === foreign))
    const [adminSaw, memberSaw] = [await elsewhere(admin), await elsewhere(member)]
    assert.equal((await correct(leader, door, { brand: 'AASS' })).status, 409)
    const split = await correct(leader, door, { color: 'Brun', photo: pixel2 })
    assert.deepEqual(split.value.tests.sort(), [mine, second].sort())
    assert.ok(!JSON.stringify(split.value).includes(foreign))
    assert.deepEqual([await elsewhere(admin), await elsewhere(member)], [adminSaw, memberSaw])
    const own = await entry(mine, door)
    assert.notEqual(own.productId, before.productId)
    assert.notEqual(own.photoId, before.photoId)
    assert.equal((await entry(second, other)).productId, own.productId)
    // The new product keeps the earlier photo as well.
    const product = (id?: string) => admin.state().then((s) => s.products.find((p) => p.id === id)!)
    assert.deepEqual((await product(own.productId)).photos!.map((p) => p.id).sort(), [own.photoId, before.photoId].sort())
    assert.deepEqual((await product(before.productId)).photos!.map((p) => p.id), [before.photoId])

    // Corrected back into the shared product: the calendars meet again and the leftover is gone.
    await leader.ok('/tests/' + mine + '/correct', { id: door, color: 'Rød' })
    assert.equal((await entry(mine, door)).productId, before.productId)
    assert.equal((await entry(mine, door)).photoId, own.photoId)
    assert.equal((await admin.state()).products.length, 1)
    assert.deepEqual([await elsewhere(admin), await elsewhere(member)], [adminSaw, memberSaw])

    // An administrator corrects it everywhere, from any door.
    const all = await admin.ok('/tests/' + mine + '/correct', { id: door, productName: 'Juleøl', photo: null })
    assert.equal(all.tests.length, 3)
    assert.equal((await entry(foreign, secret)).name, 'Aass Juleøl')
    assert.equal((await entry(mine, door)).photoId, undefined)
  } finally {
    await stop()
  }
})

test('nytt navn på en farge, sukkerverdi eller emballasje følger med på brusene', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-navn-'))
  const { base, stop } = await start(join(dir, 'p.sqlite'))
  try {
    const { admin, leader } = await family(base)
    const { id } = await leader.ok('/tests', { name: 'Advent', startDate: day(0), endDate: day(4) })
    const values = [
      ['Rød', 'Ja', 'Aluboks'],
      ['brun', 'Nei', 'Glassflaske'],
      ['Turkis', 'Ja', 'Glassflaske'],
      ['Burgunder', 'Ja', 'Aluboks'],
    ]
    for (const [i, [color, sugar, container]] of values.entries())
      await leader.ok('/tests/' + id + '/entries', {
        brand: 'Aass',
        productName: 'Julebrus',
        date: day(i),
        color,
        sugar,
        container,
      })
    const lists = (await admin.state()).options
    const rename = (names: Record<string, string>) => {
      const rows = <T extends { name: string }>(list: T[]) =>
        list.map((row) => (names[row.name] ? { ...row, name: names[row.name], from: row.name } : row))
      return { colors: rows(lists.colors), sugars: rows(lists.sugars), containers: rows(lists.containers) }
    }
    const now = async () =>
      (await leader.state()).tests[0].entries.map((e) => [e.color, e.sugar, e.container])
    const twice = rename({})
    twice.colors = twice.colors.map((row) => ({ ...row, from: 'Rød' }))
    assert.equal((await admin.send('/admin/options', twice)).status, 400)
    assert.deepEqual((await admin.state()).options, lists)
    assert.deepEqual(await now(), values)

    // Two colours trade names, whatever the case on the soda; values that are not renamed stay.
    await admin.ok('/admin/options', rename({ Rød: 'Brun', Brun: 'Rød', Ja: 'Med sukker', Aluboks: 'Boks' }))
    assert.deepEqual(await now(), [
      ['Brun', 'Med sukker', 'Boks'],
      ['Rød', 'Nei', 'Glassflaske'],
      ['Turkis', 'Med sukker', 'Glassflaske'],
      ['Burgunder', 'Med sukker', 'Boks'],
    ])
    const state = await admin.state()
    assert.equal(state.products.length, 4)
    assert.ok(!JSON.stringify(state.options).includes('from'))

    // Sodas that become alike share one product.
    const colors = state.options.colors.map((row) =>
      row.name === 'Brun' ? { ...row, name: 'Burgunder', from: 'Brun' } : row,
    )
    await admin.ok('/admin/options', { ...state.options, colors })
    const { entries } = (await leader.state()).tests[0]
    assert.equal(entries[0].productId, entries[3].productId)
    assert.equal((await admin.state()).products.length, 3)
  } finally {
    await stop()
  }
})

test('retting av en brus bak en lukket luke røper den ikke for deltakerne', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-retting-'))
  const { base, stop } = await start(join(dir, 'p.sqlite'))
  try {
    const { leader, member, memberId } = await family(base)
    const { id } = await leader.ok('/tests', { name: 'Luker', startDate: day(0), endDate: day(3) })
    const path = '/tests/' + id
    await leader.ok(path + '/participants', { userId: memberId })
    const open = { brand: 'Åpen', productName: 'Brus', date: day(0) }
    await leader.ok(path + '/entries', open)
    const { id: door } = await leader.ok(path + '/entries', {
      brand: 'Gammelthemmelig',
      productName: 'Brus',
      date: day(2),
      photo: pixel,
    })
    const before = await member.state()
    const { token } = await member.ok('/tokens', { name: 'Dashboard' })
    const check = async () => {
      const state = await member.state()
      assert.deepEqual({ ...state, tokens: [] }, { ...before, tokens: [] })
      const api = await fetch(base + '/api/v1' + path, { headers: { authorization: 'Bearer ' + token } })
      assert.ok(!/hemmelig/i.test(JSON.stringify(state) + (await api.text())))
      const { entries } = (await leader.state()).tests[0]
      const { productId, photoId } = entries.find((e) => e.id === door)!
      if (photoId)
        assert.equal((await member.send(`/products/${productId}/photos/${photoId}`)).status, 404)
    }
    await leader.ok(path + '/correct', { id: door, brand: 'Nytthemmelig', photo: pixel2 })
    await check()
    // The same product as an open door: its photo from the closed door stays secret.
    await leader.ok(path + '/correct', { id: door, brand: 'Åpen' })
    await check()
    assert.equal((await member.send(path + '/correct', { id: door, brand: 'X' })).status, 403)
  } finally {
    await stop()
  }
})

test('deltakere ser bare produktene bak bruser de kan se', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-produkter-'))
  const { base, stop } = await start(join(dir, 'p.sqlite'))
  try {
    const { leader, member, memberId } = await family(base)
    const { id } = await leader.ok('/tests', { name: 'Luker', startDate: day(-1), endDate: day(2) })
    const path = '/tests/' + id
    await leader.ok(path + '/participants', { userId: memberId })
    const add = (date: string, brand: string, extra = {}) =>
      leader.ok(path + '/entries', { brand, productName: 'Julebrus', date, ...glass, ...extra })
    await add(day(-1), 'Ringnes')
    await add(day(1), 'Ringnes')
    await add(day(2), 'Hemmelig', { color: 'Rød' })
    const all = await leader.state()
    assert.equal(all.products.length, 2)
    const seen = await member.state()
    assert.deepEqual(
      seen.products.map((p) => p.brand),
      ['Ringnes'],
    )
    const hidden = seen.tests[0].entries.filter((e) => e.hidden)
    assert.equal(hidden.length, 2)
    for (const entry of hidden)
      assert.deepEqual(Object.keys(entry).sort(), [
        'bonus',
        'color',
        'container',
        'date',
        'hidden',
        'id',
        'name',
        'sugar',
      ])
    assert.ok(!JSON.stringify(seen).includes('Hemmelig'))
    assert.deepEqual((await client(base).state()).products, [])

    // Anyone may start a calendar, and leading that one says nothing about the doors of another.
    const own = await member.ok('/tests', { name: 'Egen', startDate: day(0), endDate: day(3) })
    const brands = async () => (await member.state()).products.map((p) => p.brand).sort()
    assert.deepEqual(await brands(), ['Ringnes'])
    await member.ok(`/tests/${own.id}/entries`, { brand: 'Egen', productName: 'Brus', date: day(3), ...glass })
    assert.deepEqual(await brands(), ['Egen', 'Ringnes'])
    // Their own soda may be the secret one: then they see it as theirs, like any other they typed.
    await member.ok(`/tests/${own.id}/entries`, {
      brand: 'Hemmelig', productName: 'Julebrus', date: day(2), ...glass, color: 'Rød',
    })
    assert.deepEqual(await brands(), ['Egen', 'Hemmelig', 'Ringnes'])
    // It works the other way round too.
    assert.equal((await leader.state()).products.length, 2)
  } finally {
    await stop()
  }
})

// Sodas from before products existed: the first and the third are the same.
const oldSodas: Omit<Entry, 'id'>[] = [
  ['Fjellbrus - Julebrus', 'Rød'],
  ['Granli; nissebrus', 'Lilla'],
  ['Fjellbrus julebrus (reprise)', 'Rød'],
  ['Fjellbrus julebrus', 'Brun'],
].map(([name, color], i) => ({
  name,
  date: `2025-12-0${i + 1}`,
  bonus: false,
  color,
  sugar: 'Ja',
  container: 'Glassflaske',
}))

// A test document as the app stored it before products existed.
function oldTest(ownerId: string, name: string, entries: Omit<Entry, 'id'>[]): TasteTest {
  return {
    id: randomUUID(),
    name,
    startDate: entries[0].date,
    endDate: entries.at(-1)!.date,
    reveal: 'hidden',
    ownerId,
    participants: [],
    entries: entries.map((entry) => ({ ...entry, id: randomUUID() })),
    scores: [],
    activity: [],
  }
}

test('en database fra før produktene kobles én gang, også en kalender med kilde', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-migrering-'))
  const database = join(dir, 'gammel.sqlite')
  let app = await start(database)
  await family(app.base)
  await app.stop()

  const db = openStore(database)
  const adminId = String(db.prepare("SELECT id FROM users WHERE role='admin'").get()!.id)
  // As the database was before this version: no products and no flag.
  db.exec("DELETE FROM products; DELETE FROM settings WHERE key='productsLinked'")
  const workbook = oldTest(adminId, 'Gammel smaking', oldSodas)
  const planned = oldTest(adminId, 'Neste år', [
    {
      name: 'Fjellbrus julebrus',
      date: '2026-12-01',
      bonus: false,
      ...glass,
      color: 'Brun',
      container: 'Glassflaske',
    },
    {
      name: 'Hansa - Fersk julebrus (glass)',
      date: '2026-12-02',
      bonus: false,
      color: '',
      sugar: '',
      container: '',
    },
    {
      name: 'Fjellbrus Super Julebrus',
      date: '2026-12-03',
      bonus: false,
      color: 'Rød',
      sugar: 'Nei',
      container: 'Aluboks',
    },
  ])
  const insert = db.prepare('INSERT INTO tests (id, source, document) VALUES (?,?,?)')
  insert.run(planned.id, null, JSON.stringify(planned))
  insert.run(workbook.id, 'workbook-2025', JSON.stringify(workbook))
  db.close()

  app = await start(database)
  try {
    const admin = client(app.base)
    await admin.ok('/login', { username: 'admin', password: 'lokalt testpassord' })
    const state = await admin.state()
    const linked = state.tests.find((t) => t.id === workbook.id)!.entries
    assert.ok(linked.every((e) => e.productId))
    assert.deepEqual(
      linked.map((e) => [e.name, e.brand, e.productName]),
      [
        ['Fjellbrus Julebrus', 'Fjellbrus', 'Julebrus'],
        ['Granli Nissebrus', 'Granli', 'Nissebrus'],
        ['Fjellbrus Julebrus', 'Fjellbrus', 'Julebrus'],
        ['Fjellbrus Julebrus', 'Fjellbrus', 'Julebrus'],
      ],
    )
    assert.equal(linked[0].productId, linked[2].productId)
    assert.notEqual(linked[0].productId, linked[3].productId)

    const next = state.tests.find((t) => t.id === planned.id)!.entries
    assert.deepEqual(
      next.map((e) => [e.brand, e.productName]),
      [
        ['Fjellbrus', 'Julebrus'],
        ['Hansa', 'Fersk julebrus'],
        ['Fjellbrus', 'Super Julebrus'],
      ],
    )
    // A brand seen before is recognised in a longer name, and the same variant in two calendars is the same product.
    assert.equal(next[0].productId, linked[3].productId)
    assert.equal(state.products.length, 5)
    // Scores and other data are untouched.
    assert.deepEqual(
      state.tests.find((t) => t.id === workbook.id)!.entries.map((e) => [e.id, e.date, e.color]),
      workbook.entries.map((e) => [e.id, e.date, e.color]),
    )
  } finally {
    await app.stop()
  }

  const snapshot = () => {
    const db = openStore(database)
    try {
      return {
        tests: db.prepare('SELECT id, document FROM tests ORDER BY id').all(),
        products: db.prepare('SELECT * FROM products ORDER BY id').all(),
      }
    } finally {
      db.close()
    }
  }
  const before = snapshot()
  app = await start(database)
  await app.stop()
  assert.deepEqual(snapshot(), before)
  // Even without the flag a second run finds nothing to link.
  const again = openStore(database)
  again.exec("DELETE FROM settings WHERE key='productsLinked'")
  again.close()
  app = await start(database)
  await app.stop()
  assert.deepEqual(snapshot(), before)
})

test('eksport tar med produktene, og import kobler både nye og gamle filer', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brus-eksport-'))
  const { base, stop } = await start(join(dir, 'kilde.sqlite'))
  let backup: ReturnType<typeof exportDatabase>
  try {
    const { admin, leader } = await family(base)
    await admin.ok('/admin/import', {
      format: 'brusklubben',
      version: 1,
      exportedAt: new Date().toISOString(),
      users: [],
      tests: [{ source: 'workbook-2025', test: { ...oldTest('', 'Gammel smaking', oldSodas), ownerId: null } }],
    })
    const { id } = await leader.ok('/tests', { name: 'Advent', startDate: day(1), endDate: day(3) })
    const path = '/tests/' + id
    await leader.ok(path + '/entries', {
      brand: 'Nidar',
      productName: 'Julebrus',
      date: day(1),
      ...glass,
    })
    await leader.ok(path + '/entries', { name: 'Hansa julebrus', date: day(2) })
    await admin.ok('/admin/brands', { from: 'Nidar', to: 'Nidar Bryggeri' })
    backup = await admin.ok('/admin/export')
  } finally {
    await stop()
  }
  const products = backup.products!
  const used = new Set(backup.tests.flatMap(({ test }) => test.entries.map((e) => e.productId)))
  assert.deepEqual(new Set(products.map((p) => p.id)), new Set([...used].filter(Boolean)))
  const advent = backup.tests.find(({ source }) => source === null)!.test
  assert.equal(advent.entries[0].name, 'Nidar Bryggeri Julebrus')
  assert.equal(advent.entries[1].brand, 'Hansa')

  const actor = { id: 'lokal', name: 'Lokal', firstName: 'Lokal', lastName: '', username: 'lokal', role: 'admin' as const }
  const addAdmin = (db: ReturnType<typeof openStore>) =>
    db
      .prepare('INSERT INTO users (id,name,username,role,passwordHash) VALUES (?,?,?,?,?)')
      .run(actor.id, actor.name, actor.username, 'admin', 'hash')

  // A file with products: the same products come back, under the file's ids.
  const db = openStore(':memory:')
  try {
    addAdmin(db)
    assert.deepEqual(importDatabase(db, structuredClone(backup), actor), {
      importedTests: 2,
      skippedTests: 0,
    })
    const restored = exportDatabase(db)
    assert.deepEqual(restored.products, products)
    assert.deepEqual(
      restored.tests.map(({ test }) => test.entries),
      backup.tests.map(({ test }) => test.entries),
    )
    assert.deepEqual(importDatabase(db, structuredClone(backup), actor), {
      importedTests: 0,
      skippedTests: 2,
    })

    // A file from before products is the same calendar, and is skipped.
    const old = structuredClone(backup)
    delete old.products
    for (const { test } of old.tests)
      for (const entry of test.entries) {
        delete entry.productId
        delete entry.brand
        delete entry.productName
      }
    old.tests
      .find(({ source }) => source === 'workbook-2025')!
      .test.entries.forEach((entry, i) => {
        entry.name = oldSodas[i].name
      })
    assert.deepEqual(importDatabase(db, old, actor), { importedTests: 0, skippedTests: 2 })
    const changed = structuredClone(old)
    changed.tests.find(({ source }) => source)!.test.entries[0].bonus = true
    assert.throws(
      () => importDatabase(db, changed, actor),
      (error) => error instanceof HttpError && error.status === 409,
    )

    // Imported into an empty database, the old file is linked like the stored tests were.
    const fresh = openStore(':memory:')
    try {
      addAdmin(fresh)
      importDatabase(fresh, old, actor)
      const tests = exportDatabase(fresh).tests
      const workbook = tests.find(({ source }) => source === 'workbook-2025')!.test.entries
      assert.ok(workbook.every((e) => e.productId))
      assert.equal(workbook[0].productId, workbook[2].productId)
      assert.equal(workbook[1].name, 'Granli Nissebrus')
      const plain = tests.find(({ source }) => source === null)!.test.entries
      assert.deepEqual(
        plain.map((e) => [e.brand, e.productName]),
        [
          ['Nidar Bryggeri', 'Julebrus'],
          ['Hansa', 'Julebrus'],
        ],
      )
    } finally {
      fresh.close()
    }

    // An unknown product id is linked by the name instead.
    const unknown = structuredClone(backup)
    unknown.tests = unknown.tests.filter(({ source }) => source === null)
    unknown.tests[0].test.id = 'kopi'
    unknown.tests[0].test.entries[0].productId = 'finnes-ikke'
    importDatabase(db, unknown, actor)
    const copy = exportDatabase(db).tests.find(({ test }) => test.id === 'kopi')!.test
    const nidar = products.find((p: Product) => p.brand === 'Nidar Bryggeri')!
    assert.equal(copy.entries[0].productId, nidar.id)
    assert.equal(copy.entries[1].brand, 'Hansa')
  } finally {
    db.close()
  }
})

test('similar brands catch other spellings of a known brand', () => {
  const brands = ['Aass', 'Hansa', 'Klokk & Co', 'Ringnes']
  assert.deepEqual(similarBrands('klokk', brands), ['Klokk & Co'])
  assert.deepEqual(similarBrands('Klokk og Co', brands), ['Klokk & Co'])
  assert.deepEqual(similarBrands('Ringes', brands), ['Ringnes'])
  assert.deepEqual(similarBrands('Ringnes Julebrus', brands), ['Ringnes'])
  assert.deepEqual(similarBrands('hansa', brands), ['Hansa'])
  assert.deepEqual(similarBrands('Hansa', brands), [])
  assert.deepEqual(similarBrands('Mack', brands), [])
  assert.deepEqual(similarBrands('a', brands), [])
})
