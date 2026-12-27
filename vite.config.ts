import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  // The licenses of everything bundled, fonts included, collected anew in every build.
  build: { license: { fileName: 'licenses.txt' } },
  server: {
    host: '127.0.0.1',
    fs: { allow: ['index.html', 'VERSION', 'src', 'shared', 'public', 'node_modules'] },
    // Object form keeps the browser's Host header, which the API compares with Origin on POST.
    proxy: { '/api': { target: 'http://127.0.0.1:' + (process.env.PORT || '3000') } },
  },
  plugins: [
    {
      // Open screens compare this with the version they were built with.
      name: 'app-version',
      apply: 'build',
      generateBundle() {
        const version = readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim()
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) })
      },
    },
  ],
})
