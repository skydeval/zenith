import {A, useNavigate} from '@solidjs/router'
import {createEffect, createMemo, createResource, createSignal, For, type JSX, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch} from 'solid-js'

import {getTrends, trendHref} from '../horizon/trends'
import {type BoxContent, COL, MENU, type Slot} from '../lib/deck'
import {isKryphocron, postUri} from '../lib/paths'
import {Welcome} from '../screens/Home'
import {Thread} from '../screens/Thread'
import {useApp} from '../state/api-context'
import {accountPrefs} from '../state/account-prefs'
import {
  clearDeckFocus,
  closeInDeck,
  consumeDragClick,
  deckAnnouncement,
  deckFocusId,
  deckSlots,
  drawerOpen,
  dragHeld,
  dragOver,
  menuWidth,
  moveInDeck,
  nameOf,
  openInDeck,
  openPostNext,
  sameContent,
  setBoxLive,
  setBoxWidth,
  setDrawerOpen,
  setMenuWidth,
  startDrag,
} from '../state/deck'
import {FeedFeedbackContext, takesFeedback} from '../state/feed-feedback'
import {generatorFeed, homeFeed, listFeed} from '../state/home'
import {type ResolvedFeed, savedFeeds} from '../state/saved-feeds'
import {PostOpener, postUriFromHref} from '../state/open-post'
import {ScrollRoot} from '../state/scroll-root'
import {settings} from '../state/settings'
import {Avatar} from './Avatar'
import {FeedbackDialog} from './FeedbackDialog'
import {FeedHeader, type Generator} from './FeedHeader'
import {FeedList} from './FeedList'
import {BackIcon} from './Icons'

const KryphocronThread = lazy(() => import('../screens/KryphocronThread').then((m) => ({default: m.KryphocronThread})))
const Notifications = lazy(() => import('../screens/Notifications').then((m) => ({default: m.Notifications})))

/*
 * The column layout. On the far left, a menu column that never moves: your
 * feeds, trending topics and the footer links. After it, columns without
 * end. A feed picked in the menu opens in the first empty column; a feed's
 * name can also be dragged from the menu onto any column. Each column is
 * moved by dragging its title bar onto another column (the two swap), or
 * with its Move left and Move right buttons. Away from Home, the page the
 * address shows (a thread, a profile, settings) has a column of its own.
 */

export function contentOf(f: ResolvedFeed): BoxContent {
  return f.type === 'timeline' ? {kind: 'following'} : {kind: f.type as 'feed' | 'list', uri: f.uri, name: f.name}
}

export function MenuColumn() {
  const {api, bridge} = useApp()
  const feeds = savedFeeds(api)
  const [feedback, setFeedback] = createSignal(false)
  /* Pinned first, then the rest you've saved, each in your order. */
  const ordered = () => [...feeds().filter((f) => f.pinned), ...feeds().filter((f) => !f.pinned)]
  const [trends] = createResource(
    () => (settings.trendingDisabled || !accountPrefs() ? undefined : accountPrefs()),
    (prefs) =>
      getTrends(bridge, {
        interests: (prefs.interests?.tags ?? []) as string[],
        contentLanguages: settings.languages.contentLanguages,
        mutedWords: (prefs.moderationPrefs?.mutedWords ?? []) as unknown[],
        limit: 10,
      }),
  )
  const where = (c: BoxContent) => deckSlots().findIndex((s) => sameContent(c, s))

  return (
    <div class="menu-wrap" style={{'--w': `${menuWidth()}px`}}>
      <nav class="menu-col" aria-label="Menu">
        <Drawer name="feeds" title="Feeds">
          <p id="menu-feeds-tip" class="sr">
            Opens in the first empty column. You can also drag a feed onto a column.
          </p>
          <ul class="menu-feeds">
            <For each={ordered()}>
              {(f) => {
                const c = () => contentOf(f)
                const at = () => where(c())
                return (
                  <li>
                    <button
                      type="button"
                      class="menu-feed"
                      classList={{open: at() >= 0}}
                      data-drag
                      aria-describedby="menu-feeds-tip"
                      onPointerDown={(e) => startDrag(e, {content: c()}, f.name)}
                      onClick={() => {
                        if (consumeDragClick()) return
                        openInDeck(c())
                      }}
                    >
                      <Show when={f.type !== 'timeline'} fallback={<span class="menu-feed-glyph" aria-hidden="true" />}>
                        <Avatar profile={{did: f.uri, handle: f.name, avatar: f.avatar}} size={22} />
                      </Show>
                      <span class="menu-feed-name">{f.name}</span>
                      <Show when={at() >= 0}>
                        <span class="menu-feed-at" aria-hidden="true">
                          {at() + 2}
                        </span>
                        <span class="sr">, open in column {at() + 2}</span>
                      </Show>
                    </button>
                  </li>
                )
              }}
            </For>
            <li>
              <A href="/feeds" class="menu-more">
                All feeds
              </A>
            </li>
          </ul>
        </Drawer>
        <Show when={!settings.trendingDisabled && !trends.error && trends()?.length}>
          <Drawer name="trending" title="Trending">
            <ol class="menu-trends">
              <For each={trends()}>
                {(t) => (
                  <li>
                    <A href={trendHref(t.link)} aria-label={`Browse topic ${t.displayName}`}>
                      {t.displayName}
                    </A>
                  </li>
                )}
              </For>
            </ol>
          </Drawer>
        </Show>
        <Drawer name="about" title="About">
          <div class="menu-footer">
            <button type="button" class="linklike" onClick={() => setFeedback(true)}>
              Feedback
            </button>
            <A href="/about/support/privacy-policy">Privacy</A>
            <A href="/about/support/tos">Terms</A>
            <A href="/about/support">Help</A>
          </div>
        </Drawer>
        <Show when={feedback()}>
          <FeedbackDialog onClose={() => setFeedback(false)} />
        </Show>
      </nav>
      <Resizer label="Resize the menu" range={MENU} width={menuWidth} onWidth={setMenuWidth} />
    </div>
  )
}

/*
 * One of the menu's sections, as a drawer that opens and shuts (a native
 * disclosure, so keyboards and screen readers know it). Remembered.
 */
function Drawer(props: {name: string; title: string; children: JSX.Element}) {
  return (
    <details class="menu-drawer" open={drawerOpen(props.name)} onToggle={(e) => setDrawerOpen(props.name, e.currentTarget.open)}>
      <summary class="menu-summary">
        <h2 class="menu-head">{props.title}</h2>
      </summary>
      <div class="menu-drawer-body">{props.children}</div>
    </details>
  )
}

/*
 * A column's right edge, to drag wider or narrower. With the keyboard it's
 * a focusable separator: arrow keys step it, Home and End go to the
 * narrowest and widest.
 */
function Resizer(props: {label: string; range: {min: number; max: number}; width: () => number; onWidth: (w: number) => void}) {
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    const sx = e.clientX
    const start = props.width()
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      /* Pointer already gone. */
    }
    document.documentElement.classList.add('resizing')
    const move = (ev: PointerEvent) => props.onWidth(start + ev.clientX - sx)
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      document.documentElement.classList.remove('resizing')
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 80 : 20
    const next =
      e.key === 'ArrowRight' ? props.width() + step : e.key === 'ArrowLeft' ? props.width() - step : e.key === 'Home' ? props.range.min : e.key === 'End' ? props.range.max : undefined
    if (next === undefined) return
    e.preventDefault()
    props.onWidth(next)
  }
  return (
    <div
      class="resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={props.label}
      aria-valuemin={props.range.min}
      aria-valuemax={props.range.max}
      aria-valuenow={props.width()}
      aria-valuetext={`${props.width()} pixels wide`}
      tabIndex={0}
      onPointerDown={down}
      onKeyDown={key}
    />
  )
}

/** The page's own title, as the screens set it ("Thread · Horizon" → "Thread"). */
function usePageTitle() {
  const read = () => document.title.replace(/\s*·\s*Horizon$/, '') || 'Page'
  const [title, setTitle] = createSignal(read())
  const mo = new MutationObserver(() => setTitle(read()))
  mo.observe(document.head, {subtree: true, childList: true, characterData: true})
  onCleanup(() => mo.disconnect())
  return title
}

export function Columns(props: {page: () => JSX.Element}) {
  const pageTitle = usePageTitle()

  /* After an open, move or drop: bring the column into view and put focus in it. */
  createEffect(() => {
    const f = deckFocusId()
    if (!f) return
    requestAnimationFrame(() => {
      clearDeckFocus()
      const col = document.querySelector<HTMLElement>(`[data-box-id="${f.id}"]`)
      if (!col) return
      col.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'})
      const target = (f.sel && col.querySelector<HTMLElement>(`${f.sel}:not(:disabled)`)) || col.querySelector<HTMLElement>('.col-title')
      target?.focus({preventScroll: true})
    })
  })

  return (
    <>
      <For each={deckSlots()}>
        {(slot, index) => (
          <Show when={slot.kind !== 'empty'} fallback={<EmptyColumn index={index()} />}>
            <Column slot={slot as Exclude<Slot, {kind: 'empty'}>} index={index} page={props.page} pageTitle={pageTitle} />
          </Show>
        )}
      </For>
      <p class="sr" role="status" aria-live="polite">
        {deckAnnouncement()}
      </p>
      <Show when={dragHeld()}>
        {(h) => (
          <div class="drag-ghost" aria-hidden="true" style={{transform: `translate(${h().x + 12}px, ${h().y + 12}px)`}}>
            {h().label}
          </div>
        )}
      </Show>
    </>
  )
}

function EmptyColumn(props: {index: number}) {
  return (
    <section class="column empty-col" data-slot={props.index} classList={{over: dragOver() === props.index}} aria-label={`Column ${props.index + 2}, empty`} />
  )
}

function Column(props: {slot: Exclude<Slot, {kind: 'empty'}>; index: () => number; page: () => JSX.Element; pageTitle: () => string}) {
  const navigate = useNavigate()
  let body: HTMLDivElement | undefined
  const [info, setInfo] = createSignal(false)
  const [width, setWidth] = createSignal(props.slot.width ?? COL.initial)
  const [live, setLive] = createSignal(!!props.slot.live)
  /* Notifications and posts open the posts in them in the next column, not in place. */
  const opensBeside = props.slot.kind === 'notifications' || props.slot.kind === 'post'
  const openPost = (uri: string) => openPostNext(props.slot.id, uri)
  const onBodyClick = (e: MouseEvent) => {
    if (!opensBeside || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
    if (!a || a.target === '_blank') return
    const uri = postUriFromHref(a.getAttribute('href')!, (k) => postUri('x', 'x', k).split('/')[3]!)
    if (!uri) return
    e.preventDefault()
    e.stopPropagation()
    openPost(uri)
  }
  /* Caught on the way down, before the router's own link handling sees it. */
  onMount(() => {
    if (!opensBeside || !body) return
    body.addEventListener('click', onBodyClick, true)
    onCleanup(() => body?.removeEventListener('click', onBodyClick, true))
  })
  const name = () => nameOf(props.slot, props.pageTitle())
  const titleId = `col-${props.slot.id}`
  const held = () => {
    const h = dragHeld()
    return !!h && 'from' in h.what && h.what.from === props.index()
  }

  /* A moved column is taken out and put back, which loses its scroll; put it back too. */
  let top = 0
  createEffect(
    on(
      props.index,
      () =>
        requestAnimationFrame(() => {
          if (body && body.scrollTop !== top) body.scrollTop = top
        }),
      {defer: true},
    ),
  )

  const close = () => (props.slot.kind === 'page' ? navigate('/') : closeInDeck(props.index()))

  return (
    <section
      class="column"
      classList={{over: dragOver() === props.index() && !held(), held: held(), page: props.slot.kind === 'page'}}
      data-slot={props.index()}
      data-box-id={props.slot.id}
      aria-labelledby={titleId}
      style={{'--w': `${width()}px`}}
    >
      <header class="col-head" onPointerDown={(e) => startDrag(e, {from: props.index()}, name())}>
        <Show when={props.slot.kind === 'page'}>
          <button type="button" class="btn icon-btn" onClick={() => (history.length > 1 ? history.back() : navigate('/'))}>
            <BackIcon />
            <span class="sr">Back</span>
          </button>
        </Show>
        <h2 id={titleId} class="col-title" tabIndex={-1}>
          {name()}
        </h2>
        <Show when={props.slot.kind === 'feed'}>
          <button type="button" class="btn icon-btn col-btn" aria-expanded={info()} aria-label={`About ${name()}`} onClick={() => setInfo((v) => !v)}>
            <span aria-hidden="true">ⓘ</span>
          </button>
        </Show>
        <Show when={props.slot.kind === 'notifications'}>
          <label class="col-live" title="Load new notifications as they come">
            <input
              type="checkbox"
              checked={live()}
              aria-label="Live: load new notifications as they come"
              onChange={(e) => {
                setLive(e.currentTarget.checked)
                setBoxLive(props.slot, e.currentTarget.checked)
              }}
            />
            <span aria-hidden="true">Live</span>
          </label>
        </Show>
        <button
          type="button"
          class="btn icon-btn col-btn"
          data-move="left"
          aria-label={`Move ${name()} left`}
          disabled={props.index() === 0}
          onClick={() => moveInDeck(props.index(), props.index() - 1, '[data-move="left"]')}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <button
          type="button"
          class="btn icon-btn col-btn"
          data-move="right"
          aria-label={`Move ${name()} right`}
          onClick={() => moveInDeck(props.index(), props.index() + 1, '[data-move="right"]')}
        >
          <span aria-hidden="true">›</span>
        </button>
        <button type="button" class="btn icon-btn col-btn" aria-label={`Close ${name()}`} onClick={close}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div class="col-body" ref={body} onScroll={() => (top = body!.scrollTop)}>
        <ScrollRoot.Provider value={() => body}>
        <PostOpener.Provider value={opensBeside ? openPost : undefined}>
          <Switch>
            <Match when={props.slot.kind === 'page'}>{props.page()}</Match>
            <Match when={props.slot.kind === 'following'}>
              <FollowingBody />
            </Match>
            <Match when={props.slot.kind === 'notifications'}>
              <Suspense fallback={<p class="muted pad">Loading…</p>}>
                <Notifications inColumn live={live} />
              </Suspense>
            </Match>
            <Match when={props.slot.kind === 'post' && (props.slot as {uri: string}).uri}>
              {(uri) => (
                <Show when={isKryphocron(uri())} fallback={<Thread uri={uri()} />}>
                  <Suspense fallback={<p class="muted pad">Loading…</p>}>
                    <KryphocronThread uri={uri()} />
                  </Suspense>
                </Show>
              )}
            </Match>
            <Match when={props.slot.kind === 'feed' || props.slot.kind === 'list'}>
              <FeedBody c={props.slot as Extract<BoxContent, {kind: 'feed' | 'list'}>} info={info()} />
            </Match>
          </Switch>
        </PostOpener.Provider>
        </ScrollRoot.Provider>
      </div>
      <Resizer
        label={`Resize ${name()}`}
        range={COL}
        width={width}
        onWidth={(w) => {
          setBoxWidth(props.slot, w)
          setWidth(props.slot.width!)
        }}
      />
    </section>
  )
}

function FollowingBody() {
  const {bridge} = useApp()
  /* Swaps to the merged feed when kryphocron membership is confirmed. */
  const feed = createMemo(() => homeFeed(bridge))
  return (
    <>
      <Welcome />
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label="Following feed" empty="Follow some accounts to fill your feed." />}
      </Show>
    </>
  )
}

function FeedBody(props: {c: Extract<BoxContent, {kind: 'feed' | 'list'}>; info: boolean}) {
  const {api, bridge} = useApp()
  const feed = createMemo(() => (props.c.kind === 'feed' ? generatorFeed(api, bridge, props.c.uri) : listFeed(api, bridge, props.c.uri)))
  /* The header loads the feed's own view, which says whether it takes feedback; it's shown on asking. */
  const [generator, setGenerator] = createSignal<Generator>()
  const feedback = () => {
    const g = generator()
    return props.c.kind === 'feed' && g && g.uri === props.c.uri && takesFeedback(g) ? {uri: g.uri, proxyDid: g.did!} : undefined
  }
  return (
    <>
      <Show when={props.c.kind === 'feed'}>
        <div hidden={!props.info}>
          <FeedHeader uri={props.c.uri} onView={setGenerator} />
        </div>
      </Show>
      <FeedFeedbackContext.Provider value={feedback}>
        <Show when={feed()} keyed>
          {(f) => <FeedList feed={f} label={`${props.c.name} feed`} />}
        </Show>
      </FeedFeedbackContext.Provider>
    </>
  )
}
