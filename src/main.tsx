/* First, before anything reads what this device keeps. */
import './lib/storage-keys'
import {Router} from '@solidjs/router'
import {createResource, ErrorBoundary, Match, onCleanup, Show, Switch} from 'solid-js'
import {render} from 'solid-js/web'

import {makeApi} from './api'
import {initSession, knownAccounts, PopupDone, signOut, type OAuthSession} from './auth'
import {type Bridge, startBridge, startGuestBridge} from './horizon/bridge'
import {AppRoutes} from './routes'
import {Shell} from './screens/Shell'
import {SignIn} from './screens/SignIn'
import {ApiContext} from './state/api-context'
import {setGuest} from './state/guest'
import {loadSettings} from './state/settings'
import {startSynced} from './state/synced'
import {watchForUpdates} from './lib/stale'
import {bootStage, setBootStage} from './lib/boot-stage'
import './styles.css'
/* Level AA colour fixes, on top of styles.css (remove to undo them all). */
import './a11y-colours.css'
/* The phone layout (up to 720px wide). */
import './phone.css'

async function boot(): Promise<{session?: OAuthSession; bridge: Bridge}> {
  setBootStage('restoring sign-in')
  const session = await initSession()
  if (!session) {
    /* Signed out: reading still works, from the public AppView. */
    setGuest(true)
    loadSettings(GUEST)
    void startSynced(undefined)
    return {bridge: await startGuestBridge()}
  }
  /* Zenith's own settings for this account, before anything renders. */
  setBootStage('loading settings')
  loadSettings(session.did)
  /* This account's synced touches: the device's copy now; prism's merged in once prism serves it. */
  void startSynced(session.did)
  setBootStage('starting the bridge')
  const bridge = await startBridge(session)
  setBootStage('done')
  return {session, bridge}
}

/* Where a signed-out visitor's settings and columns are kept on this device. */
/* A page opened before an update reloads when it reaches for the old version's pieces. */
watchForUpdates()

const GUEST = 'guest'

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

function SignedIn(props: {session?: OAuthSession; bridge: Bridge}) {
  onCleanup(() => props.bridge.dispose())
  return (
    <ApiContext.Provider
      value={{
        api: makeApi(props.bridge),
        session: props.session,
        bridge: props.bridge,
        signOut: async () => {
          props.bridge.dispose()
          if (props.session) await signOut(props.session)
          location.replace('/')
        },
      }}
    >
      {/* A crash while drawing shows what broke and where, with Reload, never a blank page. */}
      <ErrorBoundary fallback={(err) => <CrashNote error={err} />}>
        <Router root={Shell}>
          <AppRoutes />
        </Router>
      </ErrorBoundary>
    </ApiContext.Provider>
  )
}

/*
 * Where it broke: the first few places in the stack. Chrome's stack starts
 * with the message itself, Firefox's with the first place, so only a line
 * that isn't a place is skipped.
 */
function stackWhere(e: unknown) {
  if (!(e instanceof Error)) return ''
  const lines = (e.stack ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
  const places = /^at |@\S+:\d+:\d+$/.test(lines[0] ?? '') ? lines : lines.slice(1)
  return places.slice(0, 3).join(' / ')
}

function CrashNote(props: {error: unknown}) {
  const e = props.error
  const message = e instanceof Error ? e.message : String(e)
  console.error('[crash]', e)
  return (
    <div class="notice pad" role="alert">
      <p>Something went wrong drawing Zenith Social: {message}</p>
      <p class="muted">{stackWhere(e)}</p>
      {/* Never stuck: the sign-in page doesn't start the app, and lists the signed-in accounts to open. */}
      <div class="crash-actions">
        <button type="button" class="btn" onClick={() => location.reload()}>
          Reload
        </button>
        <Show when={knownAccounts().length > 1}>
          <a class="btn" href="/sign-in">
            Switch account
          </a>
        </Show>
      </div>
    </div>
  )
}

/* /sign-in is its own page, for adding another account: the app doesn't start behind it. */
const SIGN_IN_PAGE = location.pathname === '/sign-in'

function App() {
  if (SIGN_IN_PAGE) return <SignIn adding={knownAccounts().length > 0} />
  /*
   * Start-up that hangs (a saved sign-in that can't be restored, say after the
   * permissions asked for changed) ends after 20 s with the sign-in page,
   * rather than Loading forever.
   */
  const [booted] = createResource(() =>
    Promise.race([
      boot(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Starting took too long${import.meta.env.DEV ? ` (stuck at: ${bootStage()})` : ''}. Please sign in again.`)), 20_000),
      ),
    ]),
  )

  return (
    <Switch fallback={<SignIn />}>
      <Match when={booted.loading}>
        <p class="muted pad boot" role="status">
          {/* Which start-up step it's on shows in development builds only. */}
          Loading…
          <Show when={import.meta.env.DEV}>
            {' '}
            <span class="boot-stage">({bootStage()})</span>
          </Show>
        </p>
      </Match>
      {/* A sign-in popup (adding a system account): the window that opened it has the result; this one closes. */}
      <Match when={booted.error instanceof PopupDone}>
        <p class="muted pad boot" role="status">
          Signed in. You can close this window.
        </p>
      </Match>
      <Match when={booted.error}>
        <SignIn error={`Sign-in didn't finish: ${errorText(booted.error)}`} />
      </Match>
      <Match when={booted()}>{(b) => <SignedIn session={b().session} bridge={b().bridge} />}</Match>
    </Switch>
  )
}

/*
 * In development, any error the page doesn't catch shows as a notice at the
 * top, so a crash is never just a blank page (it says what broke, and where).
 */
function showUncaught(what: string, e: unknown) {
  const message = e instanceof Error ? e.message : String(e)
  const where = e instanceof Error ? (e.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim()).join(' / ') : ''
  const box = document.getElementById('uncaught') ?? Object.assign(document.createElement('div'), {id: 'uncaught'})
  box.setAttribute('role', 'alert')
  box.setAttribute('style', 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#7a1f1f;color:#fff;padding:10px 14px;font:14px/1.4 system-ui,sans-serif;white-space:pre-wrap')
  box.textContent = `${box.textContent ? box.textContent + '\n' : ''}${what}: ${message}${where ? `\n  at ${where}` : ''}`
  document.body.prepend(box)
}
/* Development builds only: published ones would show harmless errors too. */
if (import.meta.env.DEV) {
  window.addEventListener('error', (ev) => showUncaught('Error', ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => showUncaught('Unhandled', ev.reason))
}

render(
  () => (
    <ErrorBoundary fallback={(err) => <CrashNote error={err} />}>
      <App />
    </ErrorBoundary>
  ),
  document.getElementById('app')!,
)
