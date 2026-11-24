import {useParams, useSearchParams} from '@solidjs/router'
import {createEffect, createMemo, createUniqueId, For, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {searchPosts} from '../horizon/extras'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'
import {shortTopic} from '../lib/topic'
import {setScreenTitle} from '../state/titles'

/*
 * A topic, as the shared Topic screen: the posts a search for it finds, Top
 * and Latest. Trending topics link here.
 */
type Sort = 'top' | 'latest'

export function Topic() {
  const params = useParams<{topic: string}>()
  const [search, setSearch] = useSearchParams<{sort?: Sort}>()
  const {bridge} = useApp()
  const topic = () => decodeURIComponent(params.topic)
  const sort = (): Sort => (search.sort === 'latest' ? 'latest' : 'top')
  createEffect(() => {
    setScreenTitle(shortTopic(topic()))
  })
  const feed = createMemo(() => {
    const q = topic()
    const s = sort()
    return createFeed((cursor) => searchPosts(bridge, q, s, cursor))
  })
  const tabs: Array<{key: Sort; label: string}> = [
    {key: 'top', label: 'Top'},
    {key: 'latest', label: 'Latest'},
  ]
  /* The column above has the title as its heading; this one sits under it. */
  const titleId = createUniqueId()
  return (
    <section aria-labelledby={titleId}>
      <div class="screen-head">
        <h3 id={titleId} title={topic()}>
          {shortTopic(topic())}
        </h3>
      </div>
      <div class="feed-tabs" role="group" aria-label="Sort">
        <For each={tabs}>
          {(t) => (
            <button type="button" class="feed-tab" classList={{active: sort() === t.key}} aria-pressed={sort() === t.key} onClick={() => setSearch({sort: t.key})}>
              {t.label}
            </button>
          )}
        </For>
      </div>
      <div>
        <Show when={feed()} keyed>
          {(f) => <FeedList feed={f} announce label={`Posts about ${topic()}`} empty="No results found" />}
        </Show>
      </div>
    </section>
  )
}
