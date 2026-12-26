export type Theme = 'light' | 'dark'

const THEME_KEY = 'immolens.theme'

/**
 * Light unless the visitor chose dark before. Same logic as the inline script in
 * index.html, which sets the theme before the first paint.
 */
export function initialTheme(): Theme {
  try {
    if (localStorage.getItem(THEME_KEY) === 'dark') return 'dark'
  } catch {
    // ignore
  }
  return 'light'
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
}

/** Called when the visitor switches the theme, not on page load. */
export function persistTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // ignore
  }
}
