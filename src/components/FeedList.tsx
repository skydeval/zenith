import {createEffect, createSignal, For, on, onCleanup, onMount, Show, useContext} from 'solid-js'

import {AT_TOP_PX} from '../lib/notif-new'
import {nextShowNewColour, showNewColour} from '../state/backdrop-colours'

import type {Feed, FeedPage} from '../state/feed'
import {ColumnRefresh, useScrollRoot} from '../state/scroll-root'
import {isPostView, type FeedItem} from '../types'
import {focusAfter, focusNow} from '../lib/focus'
import {announceDeck} from '../state/deck'
import {scrollBehavior} from '../lib/motion'
import {PostCard} from './PostCard'

/*
 * The next page is requested well before the end of the list comes into view,
 * so scrolling rarely meets a spinner. Scroll position is saved on leave and
 * restored on return.
 */
const PREFETCH_MARGIN = '1600px'

function parentAuthor(item: FeedItem) {
  const p = item.reply?.parent
  return isPostView(p) ? p.author : undefined
}

const postOf = (row: Element | null | undefined) => (row ? (row.matches('.post') ? row : row.querySelector<HTMLElement>('.post')) : null) as HTMLElement | null

/**
 * Focus the next (1) or previous (-1) post in a feed list, from the post
 * `from` is in; from outside any post, the first one. True if it moved.
 * Page Down and Page Up use it, and the J and K shortcuts.
 */
export function stepPost(feed: HTMLElement, from: Element | null, dir: 1 | -1): boolean {
  let row: Element | null = from
  while (row && row.parentElement !== feed) row = row.parentElement
  let next: Element | null = row ? (dir > 0 ? row.nextElementSibling : row.previousElementSibling) : dir > 0 ? feed.firstElementChild : null
  while (next && !postOf(next)) next = dir > 0 ? next.nextElementSibling : next.previousElementSibling
  const post = postOf(next)
  if (!post) return false
  focusNow(post, {preventScroll: true})
  post.scrollIntoView({block: 'nearest'})
  return true
}

/* How often a live-capable list looks for new posts. */
const CHECK_EVERY_MS = 30_000

/**
 * `live`: the column's Live switch. Given it, the list looks for new posts
 * now and then: Live on and at the top, they slide in above; otherwise a
 * "Show N new posts" button waits at the top. Scrolling down while live
 * turns Live off (`pauseLive`), so nothing moves under you.
 */
/**
 * `announce`: say how many came when the list first loads (search results),
 * or that there are none. Every list says when you've reached its end.
 */
export function FeedList(props: {feed: Feed; label: string; empty?: string; live?: () => boolean; pauseLive?: () => void; announce?: boolean}) {
  let sentinel: HTMLDivElement | undefined
  const scroll = useScrollRoot()
  const watching = !!props.live
  const live = () => props.live?.() ?? false
  const [fresh, setFresh] = createSignal<FeedPage>()
  const pending = () => {
    const f = fresh()
    return f ? props.feed.countNew(f) : 0
  }
  createEffect(on(() => pending() > 0, (shown, was) => shown && !was && nextShowNewColour(), {defer: true}))
  const showNewStyle = () => {
    const c = showNewColour()
    return c ? {'--sn-bg': c[0], '--sn-ink': c[1], ...(c[2] ? {'--sn-edge': c[2]} : {})} : undefined
  }
  const posts = (n: number) => `${n} new ${n === 1 ? 'post' : 'posts'}`
  /* New posts in on top; said aloud (WCAG 4.1.3), since they arrive by themselves or replace the button that showed them. */
  const apply = (page: FeedPage, from?: HTMLElement) => {
    const n = props.feed.countNew(page)
    setFresh(undefined)
    if (scroll.top() > 0) scroll.scrollTo(0)
    props.feed.putOnTop(page)
    if (n) announceDeck(from ? `Showing ${posts(n)}` : `${posts(n)} in ${props.label}`)
    /* The button that was pressed is gone: focus goes to the first post. */
    if (from) focusAfter(() => feedEl?.querySelector('.post'))
  }

  /* The first load (when asked) and the end of the list, said politely without reading the list. */
  let settled = false
  let endSaid = false
  createEffect(
    on(
      () => [props.feed.loading(), props.feed.done(), props.feed.items().length] as const,
      ([loading, done, n]) => {
        if (loading) return
        if (!settled) {
          if (!n && !done) return
          settled = true
          /* A list that ends on its first page doesn't also say it's caught up. */
          endSaid = done
          if (props.announce) announceDeck(n ? `${n} ${n === 1 ? 'post' : 'posts'}${done ? '' : ', more as you scroll'}` : (props.empty ?? 'Nothing here yet.'))
          return
        }
        if (done && n && !endSaid) {
          endSaid = true
          announceDeck('You’re all caught up.')
        } else if (!done) endSaid = false
      },
      {defer: true},
    ),
  )
  let checking = false
  const check = async () => {
    if (!watching || checking || props.feed.loading() || !props.feed.items().length || document.visibilityState !== 'visible') return
    checking = true
    try {
      const page = await props.feed.peek()
      if (!props.feed.countNew(page)) return
      if (live() && scroll.top() < AT_TOP_PX) apply(page)
      else {
        setFresh(page)
        if (live()) props.pauseLive?.()
      }
    } catch {
      /* Try again at the next check. */
    } finally {
      checking = false
    }
  }
  if (watching) {
    const timer = setInterval(() => void check(), CHECK_EVERY_MS)
    onCleanup(() => clearInterval(timer))
    const onVisible = () => document.visibilityState === 'visible' && void check()
    document.addEventListener('visibilitychange', onVisible)
    onCleanup(() => document.removeEventListener('visibilitychange', onVisible))
    /* Turned on: what's waiting goes in now, or look for new ones. */
    createEffect(
      on(
        live,
        (next) => {
          if (!next) return
          const f = fresh()
          if (f) apply(f)
          else {
            if (scroll.top() > 0) scroll.scrollTo(0)
            void check()
          }
        },
        {defer: true},
      ),
    )
  }

  /* The column's refresh button: back to the top, and the newest posts. */
  const register = useContext(ColumnRefresh)
  register?.({
    run: () => {
      const el = scroll.root()
      if (el) el.scrollTo({top: 0, behavior: scrollBehavior()})
      else scroll.scrollTo(0)
      setFresh(undefined)
      void props.feed.refresh()
    },
    busy: () => props.feed.loading(),
  })
  onCleanup(() => register?.(undefined))

  /*
   * The feed pattern: each post says its place (aria-posinset; the length
   * is unknown, as the list loads more), and Page Down and Page Up move
   * from post to post.
   */
  let feedEl: HTMLDivElement | undefined
  const number = () => {
    if (!feedEl) return
    let n = 0
    for (const row of feedEl.children) {
      const post = postOf(row)
      if (!post || post.tagName !== 'ARTICLE') continue
      n++
      if (post.getAttribute('aria-posinset') !== String(n)) post.setAttribute('aria-posinset', String(n))
      if (post.getAttribute('aria-setsize') !== '-1') post.setAttribute('aria-setsize', '-1')
    }
  }
  let numbering = 0
  const renumber = () => {
    cancelAnimationFrame(numbering)
    numbering = requestAnimationFrame(number)
  }
  onCleanup(() => cancelAnimationFrame(numbering))
  const onFeedKey = (e: KeyboardEvent) => {
    if ((e.key !== 'PageDown' && e.key !== 'PageUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !feedEl) return
    const t = e.target as HTMLElement
    if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
    if (stepPost(feedEl, t, e.key === 'PageDown' ? 1 : -1)) e.preventDefault()
  }

  onMount(() => {
    if (feedEl) {
      const mo = new MutationObserver(renumber)
      mo.observe(feedEl, {childList: true, subtree: true})
      onCleanup(() => mo.disconnect())
      renumber()
    }
    props.feed.start()
    const y = props.feed.savedScroll()
    if (y > 0) requestAnimationFrame(() => scroll.scrollTo(y))
    /* In a column, the column is what scrolls, so the margin is measured from it. */
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void props.feed.more()
      },
      {root: scroll.root() ?? null, rootMargin: `0px 0px ${PREFETCH_MARGIN} 0px`},
    )
    if (sentinel) io.observe(sentinel)
    onCleanup(() => {
      io.disconnect()
      props.feed.saveScroll(scroll.top())
    })
  })

  return (
    <>
      <Show when={watching}>
        <div class="notif-new" role="status">
          <Show when={pending() > 0}>
            <button type="button" class="btn primary notif-new-btn" style={showNewStyle()} onClick={(e) => fresh() && apply(fresh()!, e.currentTarget)}>
              <span>
                Show {pending()} new {pending() === 1 ? 'post' : 'posts'}
              </span>
            </button>
          </Show>
        </div>
      </Show>
      <div class="feed" role="feed" ref={feedEl} aria-label={props.label} aria-busy={props.feed.loading()} onKeyDown={onFeedKey}>
        <For each={props.feed.items()}>
          {(item) => {
            const card = () => (
              <PostCard
                post={item.post}
                repostedBy={item.reason?.$type === 'app.bsky.feed.defs#reasonRepost' ? item.reason.by : undefined}
                replyTo={parentAuthor(item)}
                feedContext={(item as {feedContext?: string}).feedContext}
                reqId={(item as {reqId?: string}).reqId}
              />
            )
            /* Came in on top while the list was shown: it slides in. */
            return props.feed.takeArrived(item) ? (
              <div class="arrived">
                <div class="row-in">{card()}</div>
              </div>
            ) : (
              card()
            )
          }}
        </For>
      </div>
      <div ref={sentinel} class="feed-end">
        <Show when={props.feed.error()}>
          {(err) => (
            <div class="notice" role="alert">
              <span>Couldn't load more posts: {err()}</span>
              <button type="button" class="btn" onClick={() => void props.feed.more()}>
                Try again
              </button>
            </div>
          )}
        </Show>
        <Show when={props.feed.loading()}>
          <span class="muted">Loading…</span>
        </Show>
        <Show when={props.feed.done() && !props.feed.loading()}>
          <span class="muted">{props.feed.items().length ? 'You’re all caught up.' : (props.empty ?? 'Nothing here yet.')}</span>
        </Show>
      </div>
    </>
  )
}
