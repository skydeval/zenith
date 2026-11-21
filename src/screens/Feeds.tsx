import {A} from '@solidjs/router'
import {For, onMount, Show} from 'solid-js'

import {FeedTabs} from '../components/FeedTabs'
import {useApp} from '../state/api-context'
import {savedFeeds, type ResolvedFeed} from '../state/saved-feeds'

function Row(props: {feed: ResolvedFeed}) {
  return (
    <li>
      <A href={props.feed.path} class="feed-row">
        <span class="feed-avatar" aria-hidden="true">
          <Show when={props.feed.avatar} fallback={<span>{props.feed.name.slice(0, 1).toUpperCase()}</span>}>
            {(src) => <img src={src()} alt="" loading="lazy" />}
          </Show>
        </span>
        <span class="feed-row-body">
          <span class="feed-row-name">
            {props.feed.name}
            <Show when={props.feed.type === 'list'}>
              <span class="pill">List</span>
            </Show>
          </span>
          <Show when={props.feed.detail}>
            <span class="feed-row-detail">{props.feed.detail}</span>
          </Show>
        </span>
      </A>
    </li>
  )
}

export function Feeds() {
  const {api} = useApp()
  const feeds = savedFeeds(api)
  const pinned = () => feeds().filter((f) => f.pinned)
  const other = () => feeds().filter((f) => !f.pinned)
  onMount(() => {
    document.title = 'Feeds · Horizon'
  })

  return (
    <section aria-labelledby="feeds-title">
      <FeedTabs />
      <h1 id="feeds-title" class="sr">
        Your feeds
      </h1>
      <Show when={feeds.error}>
        <div class="notice" role="alert">
          <span>Couldn't load your saved feeds.</span>
        </div>
      </Show>
      <h2 class="group-title">Pinned</h2>
      <ul class="feed-rows">
        <For each={pinned()}>{(f) => <Row feed={f} />}</For>
      </ul>
      <Show when={other().length}>
        <h2 class="group-title">Saved</h2>
        <ul class="feed-rows">
          <For each={other()}>{(f) => <Row feed={f} />}</For>
        </ul>
      </Show>
      <Show when={feeds.loading}>
        <p class="muted pad">Loading…</p>
      </Show>
    </section>
  )
}
