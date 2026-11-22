import {createMemo, createSignal, For, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {savedKryphocron, savedPublic} from '../horizon/extras'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'
import {setScreenTitle} from '../state/titles'

/* Saved posts: public ones from the AppView, kryphocron ones from prism. */
/** `inColumn`: shown as a column of the deck, which has its own title. */
export function Saved(props: {inColumn?: boolean}) {
  const {bridge} = useApp()
  const [mode, setMode] = createSignal<'public' | 'kryphocron'>('public')
  const modes = () => (bridge.source() ? (['public', 'kryphocron'] as const) : (['public'] as const))
  onMount(() => {
    setScreenTitle('Saved posts')
  })
  const feed = createMemo(() => {
    const m = mode()
    return createFeed((cursor) => (m === 'kryphocron' ? savedKryphocron(bridge, cursor) : savedPublic(bridge, cursor)))
  })
  return (
    <section aria-labelledby={props.inColumn ? undefined : 'saved-title'} aria-label={props.inColumn ? 'Saved posts' : undefined}>
      <Show when={!props.inColumn}>
        <div class="screen-head">
          <h1 id="saved-title">Saved posts</h1>
        </div>
      </Show>
      <Show when={modes().length > 1}>
        <nav class="feed-tabs" aria-label="Saved post kinds">
          <For each={modes()}>
            {(m) => (
              <button type="button" class="feed-tab" classList={{active: mode() === m}} aria-pressed={mode() === m} onClick={() => setMode(m)}>
                {m === 'public' ? 'Public' : 'Kryphocron'}
              </button>
            )}
          </For>
        </nav>
      </Show>
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label="Saved posts" empty="Posts you save show up here." />}
      </Show>
    </section>
  )
}
