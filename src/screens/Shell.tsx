import {A, useLocation, useNavigate} from '@solidjs/router'
import {createResource, lazy, onCleanup, Show, Suspense, type JSX} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {Backdrop} from '../components/Backdrop'
import {Lightbox} from '../components/Lightbox'
/* Its own chunk (the posting path): the feed paints without waiting for it. */
const Composer = lazy(() => import('../components/Composer').then((m) => ({default: m.Composer})))
import {openComposer} from '../state/reply'
import {BackIcon, BellIcon, BookmarkIcon, GearIcon, SearchIcon} from '../components/Icons'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {clearInteractionError, interactionError} from '../state/interactions'
import {startUnreadPolling, unreadCount} from '../state/unread'

export function Shell(props: {children?: JSX.Element}) {
  const {api, bridge} = useApp()
  onCleanup(startUnreadPolling(bridge))
  const [me] = createResource(() => api.profile(api.did))
  const location = useLocation()
  const navigate = useNavigate()
  /* Feed pages are top level: no Back button there. */
  const atHome = () => /^\/($|feeds$|feed\/|list\/|notifications$|search|saved$|settings$)/.test(location.pathname)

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
            <A href="/" class="brand" end>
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
        <nav class="topnav" aria-label="Main">
          <A href="/notifications" class="navlink" activeClass="active">
            <BellIcon />
            <span class="sr">Notifications</span>
            <Show when={unreadCount() > 0}>
              <span class="badge" aria-hidden="true">
                {unreadCount() > 99 ? '99+' : unreadCount()}
              </span>
              <span class="sr">, {unreadCount()} unread</span>
            </Show>
          </A>
          <A href="/search" class="navlink" activeClass="active">
            <SearchIcon />
            <span class="sr">Search</span>
          </A>
          <A href="/saved" class="navlink" activeClass="active">
            <BookmarkIcon />
            <span class="sr">Saved posts</span>
          </A>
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
          <A href="/settings" class="navlink" activeClass="active">
            <GearIcon />
            <span class="sr">Settings</span>
          </A>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {props.children}
      </main>
      <Suspense>
        <Composer />
      </Suspense>
      <Lightbox />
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
