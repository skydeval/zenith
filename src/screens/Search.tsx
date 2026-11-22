import {addSavedFeeds} from '@bsky/sdk'
import {A, useSearchParams} from '@solidjs/router'
import {createStore} from 'solid-js/store'
import {createMemo, createResource, createSignal, For, onMount, Show, createUniqueId} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {FeedList} from '../components/FeedList'
import {PeopleList} from '../components/PeopleList'
import {searchKryphocron, searchPeople, searchPosts} from '../horizon/extras'
import {app} from '../lexicons'
import {editSaved} from '../lib/settings-edits'
import type {SavedFeed} from '../types'
import {accountPrefs, changeAccountPrefs, loadAccountPrefs} from '../state/account-prefs'
import {useApp} from '../state/api-context'
import {showMessage} from '../state/interactions'
import {feedPath, writeSavedFeeds} from '../state/saved-feeds'
import type {ProfileDetailed} from '../types'
import {createFeed} from '../state/feed'

type Tab = 'top' | 'latest' | 'people' | 'feeds' | 'kryphocron'
const LABEL: Record<Tab, string> = {top: 'Top', latest: 'Latest', people: 'People', feeds: 'Feeds', kryphocron: 'Kryphocron'}

type FeedView = {uri: string; displayName: string; avatar?: string; description?: string; likeCount?: number; creator: {handle: string}}

/*
 * Feeds as the shared code lists them in Search and Explore: open one, or pin it to
 * your feeds (one you'd saved without pinning gets pinned in place).
 * `hidePinned`: leave out the ones already pinned, where they're listed
 * just above.
 */
export function FeedResults(props: {load: () => Promise<FeedView[]>; label: string; empty: string; hidePinned?: boolean}) {
  const {bridge} = useApp()
  const pdsClient = bridge.clients.pdsClient
  const [feeds] = createResource(props.load)
  const saved = () => (accountPrefs()?.savedFeeds ?? []) as SavedFeed[]
  const [justSaved, setJustSaved] = createSignal(new Set<string>(), {equals: false})
  const isPinned = (uri: string) => justSaved().has(uri) || saved().some((s) => s.value === uri && s.pinned)
  const shown = () => (props.hidePinned ? (feeds() ?? []).filter((f) => !isPinned(f.uri)) : (feeds() ?? []))
  const save = (f: FeedView) => {
    /* Saved already, just not pinned: pin that one. */
    const had = saved().find((s) => s.value === f.uri)
    if (had) {
      setJustSaved((s) => (s.add(f.uri), s))
      return void writeSavedFeeds(editSaved(saved(), had.id, 'pin')).catch(() => showMessage('Couldn’t pin this feed.'))
    }
    void changeAccountPrefs(
      (p) => p,
      (pds) => pds.call(addSavedFeeds, [{type: 'feed', value: f.uri as never, pinned: true}]),
    ).then(
      () => {
        setJustSaved((s) => (s.add(f.uri), s))
        /* Read the preferences back, so the feed tabs pick up the new feed. */
        if (pdsClient) void loadAccountPrefs(pdsClient).catch(() => {})
      },
      () => showMessage('Couldn’t pin this feed.'),
    )
  }
  return (
    <Show when={!feeds.loading} fallback={<p class="muted pad">Loading…</p>}>
      <Show when={!feeds.error && shown().length} fallback={<p class="muted pad">{feeds.error ? 'Couldn’t load feeds.' : props.empty}</p>}>
        <ul class="people" aria-label={props.label}>
          <For each={shown()}>
            {(f) => (
              <li class="person">
                <A href={feedPath('feed', f.uri)} class="person-link">
                  <Avatar profile={{did: f.uri, handle: f.displayName, avatar: f.avatar}} size={40} />
                  <span class="person-names">
                    <b>{f.displayName}</b>
                    <span class="handle">
                      Feed by @{f.creator.handle}
                      {f.likeCount ? ` · Liked by ${f.likeCount}` : ''}
                    </span>
                    <Show when={f.description}>{(d) => <span class="person-bio">{d()}</span>}</Show>
                  </span>
                </A>
                <Show when={!isPinned(f.uri)} fallback={<span class="muted pill">Pinned</span>}>
                  <button type="button" class="btn follow-btn" onClick={() => save(f)}>
                    Pin<span class="sr"> {f.displayName}</span>
                  </button>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Show>
  )
}

/* The query and tab kept by the column itself, shaped like the address's. */
function ownParams() {
  const [own, setOwn] = createStore<{q?: string; tab?: Tab}>({})
  return [own, (next: {q?: string; tab?: Tab}) => setOwn(next)] as const
}

/*
 * Search: posts (Top, Latest), people, and for a member kryphocron posts
 * through the shared kryphocron search. The query lives in the URL (?q=).
 */
/** `inColumn`: shown as a column of the deck: the query stays in the column, not the address. */
export function Search(props: {inColumn?: boolean}) {
  const {bridge} = useApp()
  const [params, setParams] = props.inColumn ? ownParams() : useSearchParams<{q?: string; tab?: Tab}>()
  const inputId = createUniqueId()
  const [draft, setDraft] = createSignal(params.q ?? '')
  const q = () => (params.q ?? '').trim()
  const tabs = (): Tab[] => (bridge.source() ? ['top', 'latest', 'people', 'feeds', 'kryphocron'] : ['top', 'latest', 'people', 'feeds'])
  const av = bridge.clients.appviewClient
  const tab = (): Tab => (params.tab && tabs().includes(params.tab) ? params.tab : 'top')

  onMount(() => {
    if (!props.inColumn) document.title = 'Search · Horizon'
  })

  const feed = createMemo(() => {
    const query = q()
    const t = tab()
    if (!query || t === 'people' || t === 'feeds') return undefined
    return createFeed((cursor) =>
      t === 'kryphocron' ? searchKryphocron(bridge, query, cursor) : searchPosts(bridge, query, t === 'top' ? 'top' : 'latest', cursor),
    )
  })

  return (
    <section aria-labelledby={props.inColumn ? undefined : 'search-title'} aria-label={props.inColumn ? 'Search' : undefined}>
      <Show when={!props.inColumn}>
        <div class="screen-head">
          <h1 id="search-title">Search</h1>
        </div>
      </Show>
      <form
        role="search"
        class="search-form"
        onSubmit={(e) => {
          e.preventDefault()
          setParams({q: draft().trim() || undefined})
        }}
      >
        <label for={inputId} class="sr">
          Search posts and people
        </label>
        <input
          id={inputId}
          type="search"
          placeholder="Search posts and people"
          value={draft()}
          onInput={(e) => setDraft(e.currentTarget.value)}
          autocomplete="off"
        />
        <button type="submit" class="btn primary">
          Search
        </button>
      </form>
      <Show when={q()}>
        <nav class="feed-tabs" aria-label="Result kinds">
          <For each={tabs()}>
            {(t) => (
              <button
                type="button"
                class="feed-tab"
                classList={{active: tab() === t}}
                aria-pressed={tab() === t}
                onClick={() => setParams({tab: t === 'top' ? undefined : t})}
              >
                {LABEL[t]}
              </button>
            )}
          </For>
        </nav>
        <Show when={tab() === 'feeds'}>
          <Show when={q()} keyed>
            {(query) => (
              <FeedResults
                label={`Feeds matching ${query}`}
                empty="No feeds found."
                load={async () =>
                  ((await av.call(app.bsky.unspecced.getPopularFeedGenerators, {query, limit: 30} as never)) as unknown as {feeds: FeedView[]}).feeds
                }
              />
            )}
          </Show>
        </Show>
        <Show
          when={tab() !== 'people'}
          fallback={
            <Show when={q()} keyed>
              {(query) => <PeopleList label={`People matching ${query}`} load={(c) => searchPeople(bridge, query, c)} empty="No one found." />}
            </Show>
          }
        >
          <Show when={feed()} keyed>
            {(f) => <FeedList feed={f} label={`${LABEL[tab()]} results for ${q()}`} empty="No posts found." />}
          </Show>
        </Show>
      </Show>
      <Show when={!q()}>
        <h2 class="explore-head">Suggested accounts</h2>
        <PeopleList
          label="Suggested accounts"
          empty="No suggestions right now."
          load={async (cursor) => {
            const r = (await av.call(app.bsky.actor.getSuggestions, {limit: 10, cursor} as never)) as unknown as {actors: ProfileDetailed[]; cursor?: string}
            return {items: r.actors, cursor: undefined}
          }}
        />
        <h2 class="explore-head">Discover new feeds</h2>
        <FeedResults
          label="Suggested feeds"
          empty="No suggestions right now."
          load={async () => ((await av.call(app.bsky.feed.getSuggestedFeeds, {limit: 10} as never)) as unknown as {feeds: FeedView[]}).feeds}
        />
      </Show>
    </section>
  )
}
