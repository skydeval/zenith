import {A, useLocation, useNavigate} from '@solidjs/router'
import {createEffect, createResource, createSignal, lazy, onCleanup, Show, Suspense, type JSX} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {FeedbackDialog} from '../components/FeedbackDialog'
import {LinkWarningDialog} from '../components/LinkWarning'
import {RightRail} from '../components/RightRail'
import {Backdrop} from '../components/Backdrop'
import {Lightbox} from '../components/Lightbox'
/* Its own chunk (the posting path): the feed paints without waiting for it. */
const Composer = lazy(() => import('../components/Composer').then((m) => ({default: m.Composer})))
import {Menu} from '../components/Menu'
import {composer, draftKey, openComposer} from '../state/reply'
import {BackIcon, BellIcon, BookmarkIcon, GearIcon, SearchIcon} from '../components/Icons'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {clearInteractionError, interactionError} from '../state/interactions'
import {startUnreadPolling, unreadCount} from '../state/unread'
import {chatUnread, startChatUnreadPolling} from '../horizon/chat'

export function Shell(props: {children?: JSX.Element}) {
  const {api, bridge} = useApp()
  onCleanup(startUnreadPolling(bridge))
  onCleanup(startChatUnreadPolling(bridge))
  const [me] = createResource(() => api.profile(api.did))
  const [feedback, setFeedback] = createSignal(false)
  const location = useLocation()
  const navigate = useNavigate()
  /* Feed pages are top level: no Back button there. */
  const atHome = () => /^\/($|feeds$|feed\/|list\/|lists$|messages$|notifications$|search|saved$|settings$)/.test(location.pathname)

  /*
   * the shared compose intent: /intent/compose?text=… opens the composer
   * with that text, from the Home feed.
   */
  createEffect(() => {
    if (location.pathname !== '/intent/compose') return
    const text = new URLSearchParams(location.search).get('text') ?? ''
    composer.drafts.set(draftKey({}), text)
    navigate('/', {replace: true})
    openComposer({})
  })

  /* Hotkeys, as the shared web app: n for a new post, / for search. Not while typing. */
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    const t = e.target as HTMLElement | null
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    if (document.querySelector('dialog[open]')) return
    if (e.key === 'n') {
      e.preventDefault()
      openComposer({})
    } else if (e.key === '/') {
      e.preventDefault()
      navigate('/search')
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[type="search"]')?.focus())
    }
  }
  document.addEventListener('keydown', onKey)
  onCleanup(() => document.removeEventListener('keydown', onKey))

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
          <A href="/messages" class="navlink" activeClass="active">
            <span aria-hidden="true" class="nav-glyph">💬</span>
            <span class="sr">Chats</span>
            <Show when={chatUnread() > 0}>
              <span class="badge" aria-hidden="true">
                {chatUnread() > 99 ? '99+' : chatUnread()}
              </span>
              <span class="sr">, {chatUnread()} unread</span>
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
          <Menu
            label="More"
            items={[
              {label: 'Home', onSelect: () => navigate('/')},
              {label: 'Feeds', onSelect: () => navigate('/feeds')},
              {label: 'Lists', onSelect: () => navigate('/lists')},
              {label: 'Saved posts', onSelect: () => navigate('/saved')},
              'divider',
              {label: 'Moderation', onSelect: () => navigate('/moderation')},
              {label: 'Settings', onSelect: () => navigate('/settings')},
              {label: 'Feedback', onSelect: () => setFeedback(true)},
              {label: 'Help', onSelect: () => navigate('/about/support')},
            ]}
          />
          <Show when={feedback()}>
            <FeedbackDialog onClose={() => setFeedback(false)} />
          </Show>
        </nav>
      </header>
      <RightRail />
      <LinkWarningDialog />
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
