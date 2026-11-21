import {A, useLocation} from '@solidjs/router'
import {createEffect, For} from 'solid-js'

import {useApp} from '../state/api-context'
import {savedFeeds} from '../state/saved-feeds'

/*
 * Pinned feeds as a row of links, not an ARIA tablist: each one is its own
 * page with its own URL, so links with aria-current are the honest pattern.
 * The active one scrolls into view when it changes.
 */
export function FeedTabs() {
  const {api} = useApp()
  const feeds = savedFeeds(api)
  const location = useLocation()
  const pinned = () => feeds().filter((f) => f.pinned)
  let row: HTMLElement | undefined

  createEffect(() => {
    void location.pathname
    void pinned()
    requestAnimationFrame(() => row?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({block: 'nearest', inline: 'nearest'}))
  })

  return (
    <nav class="feed-tabs" aria-label="Pinned feeds" ref={row}>
      <For each={pinned()}>
        {(f) => (
          <A href={f.path} end class="feed-tab" activeClass="active">
            {f.name}
          </A>
        )}
      </For>
      <A href="/feeds" end class="feed-tab more" activeClass="active">
        All feeds
      </A>
    </nav>
  )
}
