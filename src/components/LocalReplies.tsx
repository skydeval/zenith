import {For, Show} from 'solid-js'

import {localRepliesTo} from '../state/reply'

/*
 * Replies written in this session, shown at once under the post they answer.
 * A sent one stays until the thread is read again with it in.
 */
export function LocalReplies(props: {parentUri: string}) {
  return (
    <For each={localRepliesTo(props.parentUri)}>
      {(r) => (
        <div class="post post-local" aria-busy={r.status === 'sending'}>
          <div class="post-meta">
            <b>You</b>
            <Show when={r.kryphocron}>
              <span class="kryph-badge">Kryphocron</span>
            </Show>
            <span class="dot" aria-hidden="true">
              ·
            </span>
            <span class="muted" role="status">
              {r.status === 'sending' ? 'Sending…' : r.kryphocron ? 'Sent to the outbox' : 'Sent'}
            </span>
          </div>
          <p class="post-text">{r.text}</p>
        </div>
      )}
    </For>
  )
}
