import {A, useLocation, useNavigate} from '@solidjs/router'
import {createEffect, createResource, lazy, onCleanup, onMount, Show, Suspense, type JSX} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {Menu, type MenuItem} from '../components/Menu'
import {knownAccounts, lostSession, rememberAccount, signIn, switchAccount} from '../auth'
import {SignInDialog} from './SignIn'
import {signUp} from '../auth'
import {DISCOVER_FEED, isGuest, setSignInOpen, signInOpen} from '../state/guest'
import {ContextMenuHost} from '../components/ContextMenuHost'
import {LinkWarningDialog} from '../components/LinkWarning'
import {activeColumnEl, Columns, isActiveColumn, MenuColumn} from '../components/Deck'
import {stepPost} from '../components/FeedList'
import {inSettings} from '../lib/route-name'

import {Backdrop} from '../components/Backdrop'
import {keepFocusClearOfFloating} from '../components/PopOut'
import {Lightbox} from '../components/Lightbox'
import {LabelInfoHost} from '../components/LabelInfo'
/* Its own chunk (the posting path): the feed paints without waiting for it. */
import {composer, draftKey, openComposer} from '../state/reply'
import {BellIcon, ChatIcon, GearIcon, HomeIcon, HorizonLogo, MenuIcon, PenIcon, SearchIcon} from '../components/Icons'
import {phone} from '../lib/phone'
import {phonePage, showPhonePage, startPhonePager} from '../lib/phone-pager'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {deckSlots, loadDeck, openInDeck, openRoute} from '../state/deck'
import type {Box} from '../lib/deck'
import {MusicDropHints, MusicStage, MusicStrip, MusicWindow, musicPlace} from '../components/MusicPlayer'
import {clearInteractionError, holdToast, interactionError} from '../state/interactions'
import {settings} from '../state/settings'
import {askNotificationsRefresh, startUnreadPolling, unreadCount} from '../state/unread'
import {tabPage, tabTitle} from '../state/titles'
import {chatUnread, startChatUnreadPolling} from '../horizon/chat'
import {SystemAccountsAnnouncer} from '../components/SystemAccountsAnnouncer'
import {ActAsRoot} from '../components/ActAsRoot'

/*
 * Grab the deck itself (an empty column, or the space around and between
 * columns) with the mouse and drag it sideways to scroll the columns, like
 * dragging a canvas. Touch screens already scroll it with a swipe; the
 * keyboard and the scrollbar scroll it as before.
 */
function panDeck(e: PointerEvent) {
  const deck = e.currentTarget as HTMLElement
  const t = e.target as HTMLElement
  if (e.pointerType !== 'mouse' || e.button !== 0) return
  if (t !== deck && !t.classList.contains('empty-col')) return
  if (deck.scrollWidth <= deck.clientWidth) return
  /* A press on the deck's own scrollbar is the scrollbar's: dragging it scrolls as usual, never pans. */
  if (t === deck && e.clientY >= deck.getBoundingClientRect().top + deck.clientTop + deck.clientHeight) return
  e.preventDefault()
  const sx = e.clientX
  const start = deck.scrollLeft
  deck.classList.add('panning')
  const move = (ev: PointerEvent) => {
    deck.scrollLeft = start - (ev.clientX - sx)
  }
  const up = () => {
    deck.classList.remove('panning')
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

/* Settings is current while the column in use shows a Settings page (the app's address itself always goes back to Home). */
const settingsCurrent = () => isActiveColumn((s) => s.kind === 'route' && inSettings(s.path.split('?')[0]!))

export function Shell(props: {children?: JSX.Element}) {
  const {api, bridge} = useApp()
  const guest = isGuest()
  if (!guest) {
    onCleanup(startUnreadPolling(bridge))
    onCleanup(startChatUnreadPolling(bridge))
  }
  /* This account's columns, before the first one renders. Signed out, they start with Discover. */
  if (guest) loadDeck('guest', {v: 1, slots: [{kind: 'feed', uri: DISCOVER_FEED, name: 'Discover'}]})
  else loadDeck(api.did)
  /* Kept for the account menu, with its handle and picture. */
  const [me] = createResource(!guest, async () => {
    const p = await api.profile(api.did)
    rememberAccount({did: p.did, handle: p.handle, avatar: p.avatar})
    return p
  })
  /* The account menu: the other signed-in accounts to switch to, then adding one. */
  const accountItems = (): MenuItem[] => {
    const others = (me(), knownAccounts().filter((a) => a.did !== api.did))
    return [
      ...others.map((a) => ({label: `Switch to ${a.handle ? `@${a.handle}` : a.did}`, onSelect: () => switchAccount(a.did)})),
      ...(others.length ? (['divider'] as const) : []),
      {label: 'Add another account', onSelect: () => setSignInOpen(true)},
    ]
  }
  /* The tab: the column in use, and unread notifications. */
  createEffect(() => {
    document.title = tabTitle(tabPage(), unreadCount())
  })
  const location = useLocation()
  const navigate = useNavigate()
  /*
   * Home is the columns alone. Any other address (a link from the menu or
   * the top bar, a typed or shared address) opens its page in a column of
   * its own, at the left with the other system columns, and the address goes
   * back to Home. Opening the same page again shows the column it's in.
   */
  const atHome = () => location.pathname === '/' || location.pathname === '/intent/compose'
  createEffect(() => {
    if (atHome()) return
    openRoute(location.pathname + location.search)
    navigate('/', {replace: true, scroll: false})
  })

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

  /* Hotkeys, as the shared web app: n for a new post, / for search, j and k for the next and previous post. Not while typing. */
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    /* Accessibility: single-key shortcuts can be turned off (WCAG 2.1.4). */
    if (!settings.shortcuts) return
    /* Where the key really went: inside a component's own shadow DOM (the emoji picker's search box) the target is only the component. */
    const t = (e.composedPath()[0] ?? e.target) as HTMLElement | null
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    if (document.querySelector('dialog[open]')) return
    if (e.key === 'n') {
      e.preventDefault()
      openComposer({})
    } else if (e.key === '/') {
      e.preventDefault()
      openInDeck({kind: 'search'}, 'input[type="search"]')
    } else if (e.key === 'j' || e.key === 'k') {
      /* The next or previous post in the column in use (the one focus is in, else the last one used). */
      const active = document.activeElement
      const col = active?.closest<HTMLElement>('[data-box-id]') ?? activeColumnEl()
      const layers = col?.querySelectorAll<HTMLElement>('.col-layer:not(.under)')
      const feed = layers?.[layers.length - 1]?.querySelector<HTMLElement>('[role="feed"]')
      if (!feed) return
      if (stepPost(feed, active && feed.contains(active) ? active : null, e.key === 'j' ? 1 : -1)) e.preventDefault()
    }
  }
  document.addEventListener('keydown', onKey)
  /* The phone layout's pages and their Back steps, while it's on. */
  createEffect(() => {
    if (!phone()) return
    let stop: (() => void) | undefined
    const raf = requestAnimationFrame(() => (stop = startPhonePager()))
    onCleanup(() => (cancelAnimationFrame(raf), stop?.()))
  })
  /* Focus never hides under a floating player window (WCAG 2.4.11). */
  onCleanup(keepFocusClearOfFloating())
  onCleanup(() => document.removeEventListener('keydown', onKey))

  return (
    <div class="shell">
      <Backdrop />
      <a class="skip" href="#main">
        Skip to content
      </a>
      {/* The page's one top heading; each column's title is a heading under it. */}
      <h1 class="sr">Horizon</h1>
      <Show when={!phone()}>
      <header class="topbar">
        <Show when={!guest} fallback={<GuestNav />}>
        <nav class="topnav" aria-label="Main">
            <Show when={!me.error && me()}>
              {(p) => (
                <span class="me-wrap">
                  <A href={profilePath(p().handle)} class="me">
                    <Avatar profile={p()} size={28} noCard />
                    <span class="sr">Your profile</span>
                  </A>
                  {/* The handle opens the account menu: switch account, add one. */}
                  <Menu
                    label={`Accounts, signed in as @${p().handle}`}
                    class="me-menu menu-start"
                    items={accountItems()}
                    button={
                      <>
                        <span class="me-handle">@{p().handle}</span>
                        <span class="me-caret" aria-hidden="true">▾</span>
                      </>
                    }
                  />
                </span>
              )}
            </Show>
            {/* Chats and Search open (or come into view) as columns of their own. */}
            <button type="button" class="navlink btn-plain" onClick={() => openInDeck({kind: 'messages'})}>
              <span aria-hidden="true" class="nav-glyph">💬</span>
              <span class="sr">Chats</span>
              <Show when={chatUnread() > 0}>
                <span class="badge" aria-hidden="true">
                  {chatUnread() > 99 ? '99+' : chatUnread()}
                </span>
                <span class="sr">, {chatUnread()} unread</span>
              </Show>
            </button>
            <button type="button" class="navlink btn-plain" onClick={() => openInDeck({kind: 'search'}, 'input[type="search"]')}>
              <SearchIcon />
              <span class="sr">Search</span>
            </button>
            <a href="/settings" class="navlink" classList={{active: settingsCurrent()}} aria-current={settingsCurrent() ? 'page' : undefined}>
              <GearIcon />
              <span class="sr">Settings</span>
            </a>
            {/* Opens (or brings into view) the Notifications column, and brings in what's new. */}
            <button
              type="button"
              class="navlink btn-plain"
              onClick={() => {
                openInDeck({kind: 'notifications'})
                askNotificationsRefresh()
              }}
            >
              <BellIcon />
              <span class="sr">Notifications</span>
              <Show when={unreadCount() > 0}>
                <span class="badge" aria-hidden="true">
                  {unreadCount() > 99 ? '99+' : unreadCount()}
                </span>
                <span class="sr">, {unreadCount()} unread</span>
              </Show>
            </button>
            <button type="button" class="btn primary" onClick={() => openComposer({})}>
              New post
            </button>
          </nav>
        </Show>
        {/* The music player, where you put it along the header (unless it's floating or in the left menu). */}
        <Show when={musicPlace() === 'header'}>
          <MusicStrip />
        </Show>
        {/* The logo only: not a link, so the music strip in the header can sit over it without hiding anything focusable (WCAG 2.4.11). The page's name is the hidden h1 and the tab title. */}
        <span class="brand" aria-hidden="true">
          <HorizonLogo />
        </span>
      </header>
      </Show>
      {/* This account's sign-in ended while the app was open. */}
      <Show when={!guest && lostSession()?.did === api.did}>
        <div class="session-lost" role="alert">
          <span>Your sign-in ended, so actions like liking and posting won’t go through. Sign in again to keep going; you’ll come straight back.</span>
          <button type="button" class="btn primary" onClick={() => void signIn(bridge.clients.handle).catch(() => {})}>
            Sign in again
          </button>
        </div>
      </Show>
      {/* The playing song's window, once for the whole app, so music carries on everywhere. */}
      <MusicWindow />
      <MusicStage />
      <MusicDropHints />
      <LinkWarningDialog />
      <SignInDialog open={signInOpen()} onClose={() => setSignInOpen(false)} current={api.did || undefined} />
      <div class="deck-row">
        <MenuColumn />
        <main id="main" class="deck" tabIndex={-1} aria-label="Columns" onPointerDown={panDeck}>
          <Columns page={() => props.children} />
        </main>
      </div>
      {/* On a phone: the music player, then the tab bar, along the bottom. */}
      <Show when={phone()}>
        <PhoneDock me={me.error ? undefined : me()} accountItems={accountItems} />
      </Show>
      <Lightbox />
      <LabelInfoHost />
      <SystemAccountsAnnouncer />
      <Show when={!isGuest()}>
        <ActAsRoot />
      </Show>
      <div class="toast-region" role="status" aria-live="polite">
        <Show when={interactionError()}>
          {(msg) => (
            <div class="toast" onMouseEnter={() => holdToast(true)} onMouseLeave={() => holdToast(false)} onFocusIn={() => holdToast(true)} onFocusOut={() => holdToast(false)}>
              <span>{msg()}</span>
              <button type="button" class="btn" onClick={clearInteractionError}>
                Dismiss
              </button>
            </div>
          )}
        </Show>
      </div>
      <ContextMenuHost />
    </div>
  )
}

/* Signed out: search and settings, then signing in or making an account. */
function GuestNav() {
  return (
    <nav class="topnav" aria-label="Main">
      <button type="button" class="navlink btn-plain" onClick={() => openInDeck({kind: 'search'}, 'input[type="search"]')}>
        <SearchIcon />
        <span class="sr">Search</span>
      </button>
      <a href="/settings" class="navlink" classList={{active: settingsCurrent()}} aria-current={settingsCurrent() ? 'page' : undefined}>
        <GearIcon />
        <span class="sr">Settings</span>
      </a>
      <button type="button" class="btn primary" onClick={() => setSignInOpen(true)}>
        Sign in
      </button>
      <button type="button" class="btn" onClick={() => void signUp()}>
        Create account
      </button>
    </nav>
  )
}

/* Whether the phone's page in view shows this (the tab bar marks where you are). */
function shownIs(test: (s: Box) => boolean): boolean {
  const id = phonePage()
  const s = deckSlots().find((x) => x.id === id)
  return !!s && s.kind !== 'empty' && test(s as Box)
}

/*
 * The phone's bottom: the music player's strip, the tab bar under it, and
 * a new-post button above both. Each tab brings its page into view (or opens
 * its column); the menu is the first page, Home the first column.
 */
function PhoneDock(props: {me?: {handle: string; did: string; avatar?: string}; accountItems: () => MenuItem[]}) {
  const guest = isGuest()
  const firstId = () => deckSlots().find((x) => x.kind !== 'empty')?.id
  const Tab = (t: {label: string; icon: () => JSX.Element; here: () => boolean; onClick: () => void; count?: () => number}) => (
    <button type="button" class="tab" aria-current={t.here() ? 'page' : undefined} title={t.label} onClick={t.onClick}>
      {t.icon()}
      <span class="sr">{t.label}</span>
      <Show when={(t.count?.() ?? 0) > 0}>
        <span class="badge" aria-hidden="true">
          {t.count!() > 99 ? '99+' : t.count!()}
        </span>
        <span class="sr">, {t.count!()} unread</span>
      </Show>
    </button>
  )
  /* Its height, for what has to sit above it (messages, the new-post button's room at the end of a page). */
  let dock: HTMLDivElement | undefined
  onMount(() => {
    const root = document.documentElement
    const ro = new ResizeObserver(() => dock && root.style.setProperty('--dock-h', `${dock.offsetHeight}px`))
    if (dock) ro.observe(dock)
    onCleanup(() => (ro.disconnect(), root.style.removeProperty('--dock-h')))
  })
  /* Not over a chat's or a post's own send button: there's nothing new to start there. */
  const fab = () => !guest && !shownIs((s) => s.kind === 'messages' || s.kind === 'compose')
  return (
    <div class="phone-dock" ref={dock}>
      <Show when={fab()}>
        <button type="button" class="btn primary phone-new" onClick={() => openComposer({})}>
          <PenIcon />
          <span class="sr">New post</span>
        </button>
      </Show>
      <MusicStrip />
      <nav class="tabbar" aria-label="Main">
        <Tab label="Menu" icon={MenuIcon} here={() => phonePage() === 'menu'} onClick={() => showPhonePage('menu')} />
        <Tab label="Home" icon={HomeIcon} here={() => !!phonePage() && phonePage() === firstId()} onClick={() => showPhonePage('home')} />
        <Tab label="Search" icon={SearchIcon} here={() => shownIs((s) => s.kind === 'search')} onClick={() => openInDeck({kind: 'search'}, 'input[type="search"]')} />
        <Show
          when={!guest}
          fallback={
            <>
              <Tab label="Settings" icon={GearIcon} here={() => shownIs((s) => s.kind === 'route' && inSettings(s.path.split('?')[0]!))} onClick={() => openRoute('/settings')} />
              <button type="button" class="btn primary tab-signin" onClick={() => setSignInOpen(true)}>
                Sign in
              </button>
            </>
          }
        >
          <Tab label="Chats" icon={ChatIcon} here={() => shownIs((s) => s.kind === 'messages')} count={chatUnread} onClick={() => openInDeck({kind: 'messages'})} />
          <Tab
            label="Notifications"
            icon={BellIcon}
            here={() => shownIs((s) => s.kind === 'notifications')}
            count={unreadCount}
            onClick={() => {
              openInDeck({kind: 'notifications'})
              askNotificationsRefresh()
            }}
          />
          <Show when={props.me}>
            {(p) => (
              <Menu
                label={`Your profile and accounts, signed in as @${p().handle}`}
                class="tab-me menu-up"
                items={[{label: 'Your profile', onSelect: () => openRoute(profilePath(p().handle))}, 'divider', ...props.accountItems()]}
                button={<Avatar profile={p()} size={28} noCard />}
              />
            )}
          </Show>
        </Show>
      </nav>
    </div>
  )
}
