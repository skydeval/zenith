import {useParams} from '@solidjs/router'
import {createEffect, createMemo, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {FeedTabs} from '../components/FeedTabs'
import {useApp} from '../state/api-context'
import {generatorFeed, listFeed} from '../state/home'
import {generatorUri, listUri, savedFeeds} from '../state/saved-feeds'

/** A custom feed or a list feed, by its URL. Works for unsaved ones too. */
export function FeedScreen(props: {kind: 'feed' | 'list'}) {
  const params = useParams<{did: string; rkey: string}>()
  const {api, bridge} = useApp()
  const uri = () => {
    const did = decodeURIComponent(params.did)
    const rkey = decodeURIComponent(params.rkey)
    return props.kind === 'feed' ? generatorUri(did, rkey) : listUri(did, rkey)
  }
  const feed = createMemo(() =>
    props.kind === 'feed' ? generatorFeed(api, bridge, uri()) : listFeed(api, bridge, uri()),
  )
  const saved = savedFeeds(api)
  const name = () => saved().find((f) => f.uri === uri())?.name ?? (props.kind === 'list' ? 'List' : 'Feed')

  createEffect(() => {
    document.title = `${name()} · Horizon`
  })

  return (
    <section aria-label={name()}>
      <FeedTabs />
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label={`${name()} feed`} />}
      </Show>
    </section>
  )
}
