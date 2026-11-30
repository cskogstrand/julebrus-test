import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    fs: { allow: ['index.html', 'src', 'shared', 'public', 'node_modules'] },
    // Object form keeps the browser's Host header, which the API compares with Origin on POST.
    proxy: { '/api': { target: 'http://127.0.0.1:' + (process.env.PORT || '3000') } },
  },
})
