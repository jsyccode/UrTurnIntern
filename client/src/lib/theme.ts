export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'theme'

/**
 * Returns the theme currently applied to the document, derived from the
 * `dark` class on `<html>` (set synchronously by the inline script in
 * index.html before first paint).
 */
export function getTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

/**
 * Applies a theme: updates the `<html>` class and persists the choice so it
 * survives reloads (read back by the pre-paint script in index.html).
 */
export function setTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // localStorage unavailable (e.g. private browsing) - theme still applies
    // for this page load, it just won't persist.
  }
}

export function toggleTheme(): Theme {
  const next: Theme = getTheme() === 'dark' ? 'light' : 'dark'
  setTheme(next)
  return next
}
