import { spawn } from 'node:child_process'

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
