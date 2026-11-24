/*
 * After a new version of Horizon goes up, a page opened before it can ask
 * for a piece of the old one that's gone ("error loading dynamically
 * imported module"). Loading the page again gets the new version.
 */
const STALE = /dynamically imported module|Importing a module script failed|Unable to preload CSS/i

export const isStaleBuild = (e: unknown) => STALE.test(e instanceof Error ? e.message : String(e))

const KEY = 'horizon-solid:stale-reload'

/*
 * Reload once for it, by itself, unless something unsent is being written
 * (then the person chooses when) or it already reloaded for this a moment
 * ago (no loop). True when it's reloading.
 */
export function reloadForUpdate(): boolean {
  if (document.querySelector('form.cmp[data-has-content], .message-form textarea:not(:placeholder-shown)')) return false
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    return false
  }
  location.reload()
  return true
}

/** Catch the old pieces failing anywhere in the app. */
export function watchForUpdates() {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForUpdate()) e.preventDefault()
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (isStaleBuild(e.reason)) reloadForUpdate()
  })
}
