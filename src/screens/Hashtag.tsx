import {useParams, useSearchParams} from '@solidjs/router'
import {createEffect, createMemo, For, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {searchPosts} from '../horizon/extras'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'
import {setScreenTitle} from '../state/titles'

/*
 * A hashtag, as the shared Hashtag screen: its Top and Latest posts, or one
 * author's (`?author=`). Tags in posts link here.
 */
type Sort = 'top' | 'latest'

export function Hashtag() {
  const params = useParams<{tag: string}>()
  const [search, setSearch] = useSearchParams<{author?: string; sort?: Sort}>()
  const {bridge} = useApp()
  const tag = () => decodeURIComponent(params.tag).replace(/^#/, '')
  const sort = (): Sort => (search.sort === 'latest' ? 'latest' : 'top')
  const query = () => `#${tag()}${search.author ? ` from:${search.author}` : ''}`
  createEffect(() => {
    setScreenTitle(`#${tag()}`)
  })
  const feed = createMemo(() => {
    const q = query()
    const s = sort()
    return createFeed((cursor) => searchPosts(bridge, q, s, cursor))
  })
  const tabs: Array<{key: Sort; label: string}> = [
    {key: 'top', label: 'Top'},
    {key: 'latest', label: 'Latest'},
  ]
  return (
    <section aria-labelledby="hashtag-title">
      <div class="screen-head">
        <h1 id="hashtag-title">
          #{tag()}
          <Show when={search.author}>
            <span class="muted"> from @{search.author}</span>
          </Show>
        </h1>
      </div>
      <div class="feed-tabs" role="tablist" aria-label="Sort">
        <For each={tabs}>
          {(t) => (
            <button type="button" role="tab" class="feed-tab" classList={{active: sort() === t.key}} aria-selected={sort() === t.key} onClick={() => setSearch({sort: t.key})}>
              {t.label}
            </button>
          )}
        </For>
      </div>
      <div role="tabpanel">
        <Show when={feed()} keyed>
          {(f) => <FeedList feed={f} label={`Posts tagged #${tag()}`} empty="No posts with this tag yet." />}
        </Show>
      </div>
    </section>
  )
}
