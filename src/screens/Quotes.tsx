import {useParams} from '@solidjs/router'
import {createMemo, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {quotes} from '../horizon/extras'
import {postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'

/** A post's quotes, as the shared PostQuotes screen (getQuotes). */
export function Quotes(props: {kryphocron?: boolean}) {
  const params = useParams<{actor: string; rkey: string}>()
  const {bridge} = useApp()
  const uri = () => postUri(decodeURIComponent(params.actor), decodeURIComponent(params.rkey), props.kryphocron)
  onMount(() => {
    document.title = 'Quotes · Horizon'
  })
  const feed = createMemo(() => {
    const u = uri()
    return createFeed((cursor) => quotes(bridge, u, cursor))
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
