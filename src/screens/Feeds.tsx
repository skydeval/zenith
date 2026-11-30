import {A} from '@solidjs/router'
import {createEffect, createSignal, createUniqueId, For, on, onMount, Show} from 'solid-js'

import {app} from '../lexicons'
import {useApp} from '../state/api-context'
import {announceDeck} from '../state/deck'
import {savedFeeds, type ResolvedFeed} from '../state/saved-feeds'
import {setScreenTitle} from '../state/titles'
import {FeedResults} from './Search'
import {UmbraeFeedRows} from './UmbraeFeed'

type Found = Parameters<typeof FeedResults>[0]['load'] extends () => Promise<infer T> ? T : never

function Row(props: {feed: ResolvedFeed}) {
  return (
    <li>
      <A href={props.feed.path} class="feed-row">
        <span class="feed-avatar" aria-hidden="true">
          <Show when={props.feed.avatar} fallback={<span>{props.feed.name.slice(0, 1).toUpperCase()}</span>}>
            {(src) => <img src={src()} alt="" loading="lazy" />}
          </Show>
        </span>
        <span class="feed-row-body">
          <span class="feed-row-name">
            {props.feed.name}
            <Show when={props.feed.type === 'list'}>
              <span class="pill">List</span>
            </Show>
          </span>
          <Show when={props.feed.detail}>
            <span class="feed-row-detail">{props.feed.detail}</span>
          </Show>
        </span>
      </A>
    </li>
  )
}

export function Feeds() {
  const {api, bridge} = useApp()
  const av = bridge.clients.appviewClient
  const feeds = savedFeeds(api)
  const searchId = createUniqueId()
  const [draft, setDraft] = createSignal('')
  const [query, setQuery] = createSignal('')
  const popular = (q?: string) => async () =>
    ((await av.call(app.bsky.unspecced.getPopularFeedGenerators, {...(q ? {query: q} : {}), limit: 30} as never)) as unknown as {feeds: Found}).feeds
  /* Once loaded, how many: said politely, without reading the list (WCAG 4.1.3). */
  createEffect(
    on(
      () => feeds.loading,
      (loading, was) => {
        if (loading || !was) return
        const n = feeds.error ? -1 : feeds().length
        if (n >= 0) announceDeck(`${n} ${n === 1 ? 'feed' : 'feeds'}`)
      },
    ),
  )
  const pinned = () => feeds().filter((f) => f.pinned)
  const other = () => feeds().filter((f) => !f.pinned)
  onMount(() => {
    setScreenTitle('Feeds')
  })

  return (
    /* Named by its column's title above; no heading of its own. */
    <section aria-label="Your feeds">
      <Show when={feeds.error}>
        <div class="notice" role="alert">
          <span>Couldn't load your saved feeds.</span>
        </div>
      </Show>
      <h3 class="group-title">Pinned</h3>
      <ul class="feed-rows">
        <For each={pinned()}>{(f) => <Row feed={f} />}</For>
      </ul>
      <Show when={other().length}>
        <h3 class="group-title">Saved</h3>
        <ul class="feed-rows">
          <For each={other()}>{(f) => <Row feed={f} />}</For>
        </ul>
      </Show>
      <Show when={feeds.loading}>
        <p class="muted pad">Loading…</p>
      </Show>
      <UmbraeFeedRows />
      {/* Feeds to pick from, as a new account finds them on Bluesky: popular ones, or a search. */}
      <h3 class="group-title">Discover new feeds</h3>
      <form
        role="search"
        class="search-form"
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(draft().trim())
        }}
      >
        <label for={searchId} class="sr">
          Search feeds
        </label>
        <input id={searchId} type="search" placeholder="Search feeds" value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} autocomplete="off" />
        <button type="submit" class="btn primary">
          Search
        </button>
      </form>
      <Show when={query()} keyed fallback={<FeedResults label="Popular feeds" empty="No suggestions right now." load={popular()} />}>
        {(q) => <FeedResults announce label={`Feeds matching ${q}`} empty="No feeds found." load={popular(q)} />}
      </Show>
    </section>
  )
}
