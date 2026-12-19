// Applies the saved theme and language before React starts, so the page
// does not flash the wrong colours. Kept in its own file (not inline in
// index.html) so the Content-Security-Policy can forbid inline scripts.
try {
  if (localStorage.getItem('immolens.theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark'
    document.querySelector('meta[name="color-scheme"]').setAttribute('content', 'dark')
  }
  if (localStorage.getItem('immolens.lang') === 'en') document.documentElement.lang = 'en'
} catch {}
