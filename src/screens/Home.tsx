import {onMount} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {homeFeed} from '../state/home'
import {useApp} from '../state/api-context'

export function Home() {
  const {api} = useApp()
  const feed = homeFeed(api)
  onMount(() => {
    document.title = 'Home · Horizon'
  })
  return (
    <section aria-labelledby="home-title">
      <div class="screen-head">
        <h1 id="home-title">Following</h1>
        <button
          type="button"
          class="btn"
          onClick={() => {
            window.scrollTo(0, 0)
            void feed.refresh()
          }}
        >
          Refresh
        </button>
      </div>
      <FeedList feed={feed} label="Following feed" empty="Follow some accounts to fill your feed." />
    </section>
  )
}
