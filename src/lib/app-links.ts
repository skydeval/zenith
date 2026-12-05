import {settings} from '../state/settings'

/*
 * Links to other sites, where Zenith Social runs inside a web view whose
 * host offers a browser of its own (window.Capacitor's Browser): they open
 * there (over the page, with the browser's sign-ins), or in the device's
 * browser, by Settings › Zenith › Links. Never in the web view itself, which
 * would replace Zenith Social and reload it on Back.
 *
 * Anywhere else (a browser), nothing changes.
 */
type Plugins = {
  Browser?: {open(o: {url: string; toolbarColor?: string}): Promise<void>}
  AppLauncher?: {openUrl(o: {url: string}): Promise<{completed: boolean}>}
}
type Cap = {isNativePlatform?: () => boolean; Plugins?: Plugins}

const cap = () => (window as {Capacitor?: Cap}).Capacitor
/** Whether this page runs inside a host's web view. */
export const inApp = () => !!cap()?.isNativePlatform?.()

/** Whether the host can open links outside its web view (an older one can't). */
export const canOpenOutside = () => !!cap()?.Plugins?.Browser

/** Another site's address (http or https, not this one). */
function elsewhere(raw: string | URL | undefined | null): URL | undefined {
  if (!raw) return undefined
  try {
    const u = new URL(String(raw), location.href)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined
    return u.origin === location.origin ? undefined : u
  } catch {
    return undefined
  }
}

/* The page's surface as #rrggbb, for the host browser's bar. */
function surfaceHex(): string | undefined {
  const probe = document.createElement('i')
  probe.style.color = 'var(--surface)'
  probe.style.display = 'none'
  document.body.append(probe)
  const rgb = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g)
  probe.remove()
  if (!rgb || rgb.length < 3) return undefined
  return '#' + rgb.slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('')
}

/** Open another site the host's way. Returns false when it can't (then the caller does what a browser would). */
export function openOutside(url: string): boolean {
  const p = cap()?.Plugins
  if (!p?.Browser) return false
  if (settings.openLinksIn === 'browser' && p.AppLauncher) {
    void p.AppLauncher.openUrl({url}).catch(() => void p.Browser!.open({url}))
  } else {
    void p.Browser.open({url, toolbarColor: surfaceHex()}).catch(() => {})
  }
  return true
}

let started = false
/** In a host's web view: every way out to another site goes through openOutside. */
export function startAppLinks() {
  if (started || !inApp() || !canOpenOutside()) return
  started = true
  /*
   * Links: on the document, as it bubbles. Solid's own handlers sit there
   * too and were added first, so a link's handler (the warning for a link
   * that isn't where its text says) goes first and can stop it; and a link
   * that stops the click going further (a post's links and link cards, so
   * the post doesn't open too) still reaches this, which window wouldn't.
   */
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0) return
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a || a.hasAttribute('download')) return
    const u = elsewhere(a.href)
    if (!u) return
    e.preventDefault()
    openOutside(u.href)
  })
  /* Menus and buttons that open a site with window.open. */
  const open = window.open.bind(window)
  window.open = (url?: string | URL, target?: string, features?: string) => {
    const u = elsewhere(url)
    if (u && openOutside(u.href)) return null
    return open(url, target, features)
  }
}
