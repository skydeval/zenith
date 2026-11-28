import {useNavigate, useParams} from '@solidjs/router'
import {createEffect, createMemo, createSignal, Show} from 'solid-js'

import {FeedHeader, type Generator} from '../components/FeedHeader'
import {FeedList} from '../components/FeedList'
import {useApp} from '../state/api-context'
import {openInDeck} from '../state/deck'
import {FeedFeedbackContext, takesFeedback} from '../state/feed-feedback'
import {generatorFeed, listFeed} from '../state/home'
import {generatorUri, listUri, savedFeeds} from '../state/saved-feeds'
import {setScreenTitle} from '../state/titles'

/** A custom feed (with its header) or a list feed, by its URL. Works for unsaved ones too. */
export function FeedScreen(props: {kind: 'feed' | 'list'}) {
  const params = useParams<{did: string; rkey: string}>()
  const {api, bridge} = useApp()
  /* A link with a handle (trending feeds, links from elsewhere) is opened by its DID, as every post path is. */
  const navigate = useNavigate()
  createEffect(() => {
    const actor = decodeURIComponent(params.did)
    if (actor.startsWith('did:')) return
    void api.profile(actor).then(
      (p) => navigate(`/${props.kind}/${encodeURIComponent((p as {did: string}).did)}/${params.rkey}`, {replace: true}),
      () => {},
    )
  })
  const uri = () => {
    const did = decodeURIComponent(params.did)
    const rkey = decodeURIComponent(params.rkey)
    return props.kind === 'feed' ? generatorUri(did, rkey) : listUri(did, rkey)
  }
  const ready = () => decodeURIComponent(params.did).startsWith('did:')
  const feed = createMemo(() => (!ready() ? undefined : props.kind === 'feed' ? generatorFeed(api, bridge, uri()) : listFeed(api, bridge, uri())))
  const saved = savedFeeds(api)
  /* The header's name for a feed you haven't saved. */
  const [loadedName, setLoadedName] = createSignal<string>()
  /* Feed feedback, once the feed's own view says it takes it. */
  const [generator, setGenerator] = createSignal<Generator>()
  const feedback = () => {
    const g = generator()
    return props.kind === 'feed' && g && g.uri === uri() && takesFeedback(g) ? {uri: g.uri, proxyDid: g.did!} : undefined
  }
  const name = () => saved().find((f) => f.uri === uri())?.name ?? loadedName() ?? (props.kind === 'list' ? 'List' : 'Feed')

  createEffect(() => {
    setScreenTitle(name())
  })

  return (
    <section aria-label={name()}>
      <div class="row-actions pad-x">
        <button
          type="button"
          class="btn"
          disabled={!ready()}
          onClick={() => {
            const c = {kind: props.kind, uri: uri(), name: name()}
            /* Home first, so the page's column is gone and the feed takes the first free place. */
            navigate('/')
            setTimeout(() => openInDeck(c), 0)
          }}
        >
          Open as a column
        </button>
      </div>
      <Show when={props.kind === 'feed' && ready()}>
        <FeedHeader uri={uri()} onName={setLoadedName} onView={setGenerator} />
      </Show>
      <FeedFeedbackContext.Provider value={feedback}>
        <Show when={feed()} keyed>
          {(f) => <FeedList feed={f} label={`${name()} feed`} />}
        </Show>
      </FeedFeedbackContext.Provider>
    </section>
  )
}
