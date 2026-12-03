import {createSignal, createUniqueId, Show} from 'solid-js'

import {count} from '../lib/time'

/**
 * How often your own post was seen, on its opened view. Bluesky's AppView
 * sends `viewCount` only to the post's author, only when they may see it, and
 * only from 100 views; this shows it when it's there (and Settings › Zenith
 * has it on), with a button that says what the number is.
 */
export function ViewCount(props: {views: unknown; mine: boolean}) {
  const n = () => (props.mine && typeof props.views === 'number' && Number.isSafeInteger(props.views) && props.views >= 100 ? props.views : undefined)
  const [open, setOpen] = createSignal(false)
  const id = createUniqueId()
  return (
    <Show when={n()}>
      {(v) => (
        <>
          <button type="button" class="linklike view-count" aria-expanded={open()} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            <b>{count(v())}</b> {v() === 1 ? 'view' : 'views'}
          </button>
          <span id={id} class="view-count-about" hidden={!open()}>
            Roughly how often your post was seen in Bluesky’s apps. Only you can see this number.
          </span>
        </>
      )}
    </Show>
  )
}
