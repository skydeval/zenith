import {For, onCleanup, onMount, Show} from 'solid-js'

import type {Feed} from '../state/feed'
import {isPostView, type FeedItem} from '../types'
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

export function FeedList(props: {feed: Feed; label: string; empty?: string}) {
  let sentinel: HTMLDivElement | undefined

  onMount(() => {
    props.feed.start()
    const y = props.feed.savedScroll()
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y))
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void props.feed.more()
      },
      {rootMargin: `0px 0px ${PREFETCH_MARGIN} 0px`},
    )
    if (sentinel) io.observe(sentinel)
    onCleanup(() => {
      io.disconnect()
      props.feed.saveScroll(window.scrollY)
    })
  })

  return (
    <>
      <div class="feed" role="feed" aria-label={props.label} aria-busy={props.feed.loading()}>
        <For each={props.feed.items()}>
          {(item) => (
            <PostCard
              post={item.post}
              repostedBy={item.reason?.$type === 'app.bsky.feed.defs#reasonRepost' ? item.reason.by : undefined}
              replyTo={parentAuthor(item)}
              feedContext={(item as {feedContext?: string}).feedContext}
              reqId={(item as {reqId?: string}).reqId}
            />
          )}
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
