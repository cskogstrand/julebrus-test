import { spawn } from 'node:child_process'
import { createServer } from 'node:net'

// Vite sends /api to this port whatever answers there. An old server still holding it would serve old
// code while the new one fails to start behind --watch, so stop here instead.
const port = Number(process.env.PORT || 3000)
await new Promise((resolve) => {
  const probe = createServer()
  probe.once('error', () => {
    console.error(
      `Port ${port} er allerede i bruk, kanskje av en eldre server. Stopp den (lsof -nP -iTCP:${port} -sTCP:LISTEN viser hvem), eller start med en annen PORT.`,
    )
    process.exit(1)
  })
  probe.listen(port, '127.0.0.1', () => probe.close(resolve))
})

const children = [
  spawn(process.execPath, ['--watch', 'server/index.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)], {
    stdio: 'inherit',
  }),
]
let stopped = false
function stop(code) {
  if (stopped) return
  stopped = true
  for (const child of children) child.kill()
  process.exitCode = code
}
for (const child of children) child.once('exit', (code) => stop(code ?? 0))
process.once('SIGINT', () => stop(0))
process.once('SIGTERM', () => stop(0))
