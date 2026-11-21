import {createMemo, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {FeedTabs} from '../components/FeedTabs'
import {useApp} from '../state/api-context'
import {homeFeed} from '../state/home'

export function Home() {
  const {bridge} = useApp()
  /* Swaps to the merged feed when kryphocron membership is confirmed. */
  const feed = createMemo(() => homeFeed(bridge))
  onMount(() => {
    document.title = 'Following · Horizon'
  })
  return (
    <section aria-label="Following">
      <FeedTabs />
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label="Following feed" empty="Follow some accounts to fill your feed." />}
      </Show>
    </section>
  )
}
