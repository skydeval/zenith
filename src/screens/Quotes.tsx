import {useParams} from '@solidjs/router'
import {createMemo, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {app} from '../lexicons'
import {postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'
import type {FeedItem, PostView} from '../types'

/** A post's quotes, as the shared PostQuotes screen (getQuotes). */
export function Quotes() {
  const params = useParams<{actor: string; rkey: string}>()
  const {bridge} = useApp()
  const uri = () => postUri(decodeURIComponent(params.actor), decodeURIComponent(params.rkey))
  onMount(() => {
    document.title = 'Quotes · Horizon'
  })
  const feed = createMemo(() => {
    const u = uri()
    return createFeed(async (cursor) => {
      const r = (await bridge.clients.appviewClient.call(app.bsky.feed.getQuotes, {uri: u as never, limit: 30, cursor} as never)) as unknown as {
        posts: PostView[]
        cursor?: string
      }
      return {feed: r.posts.map((post) => ({post}) as FeedItem), cursor: r.cursor}
    })
  })
  return (
    <section aria-labelledby="quotes-title">
      <div class="screen-head">
        <h1 id="quotes-title">Quotes</h1>
      </div>
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label="Quotes of this post" empty="No quotes yet. Maybe be the first!" />}
      </Show>
    </section>
  )
}
