import {A, useLocation, useNavigate} from '@solidjs/router'
import {createResource, Show, type JSX} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {Backdrop} from '../components/Backdrop'
import {Composer} from '../components/Composer'
import {openComposer} from '../state/reply'
import {BackIcon} from '../components/Icons'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {clearInteractionError, interactionError} from '../state/interactions'

export function Shell(props: {children?: JSX.Element}) {
  const {api, signOut} = useApp()
  const [me] = createResource(() => api.profile(api.did))
  const location = useLocation()
  const navigate = useNavigate()
  /* Feed pages are top level: no Back button there. */
  const atHome = () => /^\/($|feeds$|feed\/|list\/)/.test(location.pathname)

  return (
    <div class="shell">
      <Backdrop />
      <a class="skip" href="#main">
        Skip to content
      </a>
      <header class="topbar">
        <Show
          when={!atHome()}
          fallback={
            <A href="/" class="brand" aria-current="page">
              Horizon
            </A>
          }
        >
          <button type="button" class="btn icon-btn" onClick={() => (history.length > 1 ? history.back() : navigate('/'))}>
            <BackIcon />
            <span class="sr">Back</span>
          </button>
          <A href="/" class="brand">
            Horizon
          </A>
        </Show>
        <nav class="topnav" aria-label="Account">
          <button type="button" class="btn primary" onClick={() => openComposer({})}>
            New post
          </button>
          <Show when={!me.error && me()}>
            {(p) => (
              <A href={profilePath(p().handle)} class="me">
                <Avatar profile={p()} size={28} />
                <span class="sr">Your profile</span>
              </A>
            )}
          </Show>
          <button type="button" class="btn" onClick={() => void signOut()}>
            Sign out
          </button>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {props.children}
      </main>
      <Composer />
      <div class="toast-region" role="status" aria-live="polite">
        <Show when={interactionError()}>
          {(msg) => (
            <div class="toast">
              <span>{msg()}</span>
              <button type="button" class="btn" onClick={clearInteractionError}>
                Dismiss
              </button>
            </div>
          )}
        </Show>
      </div>
    </div>
  )
}
