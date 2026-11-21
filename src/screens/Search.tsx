import {useSearchParams} from '@solidjs/router'
import {createMemo, createSignal, For, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {PeopleList} from '../components/PeopleList'
import {searchKryphocron, searchPeople, searchPosts} from '../horizon/extras'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'

type Tab = 'top' | 'latest' | 'people' | 'kryphocron'
const LABEL: Record<Tab, string> = {top: 'Top', latest: 'Latest', people: 'People', kryphocron: 'Kryphocron'}

/*
 * Search: posts (Top, Latest), people, and for a member kryphocron posts
 * through the shared kryphocron search. The query lives in the URL (?q=).
 */
export function Search() {
  const {bridge} = useApp()
  const [params, setParams] = useSearchParams<{q?: string; tab?: Tab}>()
  const [draft, setDraft] = createSignal(params.q ?? '')
  const q = () => (params.q ?? '').trim()
  const tabs = (): Tab[] => (bridge.source() ? ['top', 'latest', 'people', 'kryphocron'] : ['top', 'latest', 'people'])
  const tab = (): Tab => (params.tab && tabs().includes(params.tab) ? params.tab : 'top')

  onMount(() => {
    document.title = 'Search · Horizon'
  })

  const feed = createMemo(() => {
    const query = q()
    const t = tab()
    if (!query || t === 'people') return undefined
    return createFeed((cursor) =>
      t === 'kryphocron' ? searchKryphocron(bridge, query, cursor) : searchPosts(bridge, query, t === 'top' ? 'top' : 'latest', cursor),
    )
  })

  return (
    <section aria-labelledby="search-title">
      <div class="screen-head">
        <h1 id="search-title">Search</h1>
      </div>
      <form
        role="search"
        class="search-form"
        onSubmit={(e) => {
          e.preventDefault()
          setParams({q: draft().trim() || undefined})
        }}
      >
        <label for="search-q" class="sr">
          Search posts and people
        </label>
        <input
          id="search-q"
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
    </section>
  )
}
