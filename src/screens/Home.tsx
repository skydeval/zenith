import {onMount} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {FeedTabs} from '../components/FeedTabs'
import {useApp} from '../state/api-context'
import {homeFeed} from '../state/home'

export function Home() {
  const {api} = useApp()
  const feed = homeFeed(api)
  onMount(() => {
    document.title = 'Following · Horizon'
  })
  return (
    <section aria-label="Following">
      <FeedTabs />
      <FeedList feed={feed} label="Following feed" empty="Follow some accounts to fill your feed." />
    </section>
  )
}
