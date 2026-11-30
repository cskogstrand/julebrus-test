// Runs before first paint: applies the saved theme so the page never flashes the wrong one.
try {
  var theme = localStorage.getItem('brusklubben.theme')
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
  else theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  if (theme === 'dark') document.querySelector('meta[name="theme-color"]').content = '#252230'
} catch (e) {
  /* No storage: the system theme applies. */
}
