import {createMemo, createSignal, createUniqueId, For, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {savedHidden, savedKryphocron, savedPublic} from '../horizon/extras'
import {umbraeAvailable} from '../horizon/umbrae'
import {useApp} from '../state/api-context'
import {createFeed} from '../state/feed'
import {setScreenTitle} from '../state/titles'

/* Saved posts: public ones from the AppView, kryphocron ones from prism. */
/** `inColumn`: shown as a column of the deck, which has its own title. */
export function Saved(props: {inColumn?: boolean}) {
  const {bridge} = useApp()
  type Mode = 'public' | 'kryphocron' | 'umbrae'
  const [mode, setMode] = createSignal<Mode>('public')
  const modes = (): Mode[] => ['public', ...(bridge.source() ? (['kryphocron'] as const) : []), ...(umbraeAvailable() ? (['umbrae'] as const) : [])]
  onMount(() => {
    setScreenTitle('Saved posts')
  })
  const feed = createMemo(() => {
    const m = mode()
    return createFeed((cursor) => (m === 'umbrae' ? savedHidden(bridge, cursor) : m === 'kryphocron' ? savedKryphocron(bridge, cursor) : savedPublic(bridge, cursor)))
  })
  /* Under the column's own title heading. */
  const titleId = createUniqueId()
  return (
    <section aria-labelledby={props.inColumn ? undefined : titleId} aria-label={props.inColumn ? 'Saved posts' : undefined}>
      <Show when={!props.inColumn}>
        <div class="screen-head">
          <h3 id={titleId}>Saved posts</h3>
        </div>
      </Show>
      <Show when={modes().length > 1}>
        <nav class="feed-tabs" aria-label="Saved post kinds">
          <For each={modes()}>
            {(m) => (
              <button type="button" class="feed-tab" classList={{active: mode() === m}} aria-pressed={mode() === m} onClick={() => setMode(m)}>
                {m === 'public' ? 'Public' : m === 'kryphocron' ? 'Kryphocron' : 'Umbrae'}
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
