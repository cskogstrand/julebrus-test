import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
const image = process.argv[2] ?? docker('build', '--quiet', '.')
const volume = docker('volume', 'create')
let container

async function start() {
  container = docker('run', '--detach', '--rm', '--init', '--mount',
    `type=volume,src=${volume},dst=/data`, '--publish', '127.0.0.1::3000', image)
  const base = 'http://' + docker('port', container, '3000/tcp')
  for (let attempt = 0; attempt < 100; attempt++) {
    const state = await fetch(base + '/api/state').catch(() => undefined)
    if (state?.ok) return { base, state: await state.json() }
    await setTimeout(100)
  }
  throw new Error('The container did not start serving /api/state')
}

function stop() {
  docker('stop', container)
  container = undefined
}

try {
  const { base, state } = await start()
  assert.equal(state.setupRequired, true)
  const page = await fetch(base)
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /<title>Brusklubben/)
  const assets = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(match => match[1])
  assert.ok(assets.some(asset => asset.endsWith('.js')))
  assert.ok(assets.some(asset => asset.endsWith('.css')))
  for (const asset of assets) assert.equal((await fetch(base + asset)).status, 200)

  const setupKey = docker('logs', container).match(/Oppsettsnøkkel for første administrator: (\S+)/)?.[1]
  assert.ok(setupKey, 'First installation must print a setup key in the app log')
  const admin = { name: 'Smoke test', username: 'tester', password: 'lokalt testpassord' }
  const post = (url, body) => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  assert.equal((await post(base + '/api/setup', { ...admin, setupKey })).status, 200)
  docker('exec', container, 'test', '-s', '/data/julebrus.sqlite')
  stop()
  const restored = await start()
  assert.equal(restored.state.setupRequired, false)
  assert.equal((await post(restored.base + '/api/login', admin)).status, 200)

  // The app's option in Home Assistant, still set at the start after.
  docker('exec', container, 'sh', '-c', `echo '{"reset_password_for":"tester"}' > /data/options.json`)
  stop()
  const reset = await start()
  const password = docker('logs', container).match(/Nytt passord for «tester»: (\S+)/)?.[1]
  assert.ok(password, 'The reset option must print a new password in the app log')
  assert.equal((await post(reset.base + '/api/login', admin)).status, 401)
  assert.equal((await post(reset.base + '/api/login', { ...admin, password })).status, 200)
  stop()
  const again = await start()
  assert.doesNotMatch(docker('logs', container), /Nytt passord/)
  assert.equal((await post(again.base + '/api/login', { ...admin, password })).status, 200)
  console.log('Container served the app and retained its administrator across replacement, and reset a password once.')
} finally {
  try {
    if (container) docker('rm', '--force', container)
  } finally {
    docker('volume', 'rm', volume)
  }
}
