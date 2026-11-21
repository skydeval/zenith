import {createEffect, createSignal, Show} from 'solid-js'

import {displayName} from '../lib/paths'
import {useApp} from '../state/api-context'
import {closeReply, composer, MAX_GRAPHEMES, submitReply} from '../state/reply'

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : undefined
function graphemes(s: string) {
  return segmenter ? [...segmenter.segment(s)].length : [...s].length
}

/*
 * One reply composer for the whole app, in a native modal <dialog>: it traps
 * focus, closes on Escape and returns focus to the Reply button by itself.
 * The draft is kept per parent until it's sent.
 */
export function ReplyComposer() {
  const {bridge} = useApp()
  let dialog: HTMLDialogElement | undefined
  let field: HTMLTextAreaElement | undefined
  const [text, setText] = createSignal('')
  const left = () => MAX_GRAPHEMES - graphemes(text())

  createEffect(() => {
    const parent = composer.target()
    if (!dialog) return
    if (parent) {
      setText(composer.drafts.get(parent.uri) ?? '')
      if (!dialog.open) dialog.showModal()
      requestAnimationFrame(() => field?.focus())
    } else if (dialog.open) {
      dialog.close()
    }
  })

  const keepDraft = () => {
    const parent = composer.target()
    if (parent && text().trim()) composer.drafts.set(parent.uri, text())
  }

  const send = (e: SubmitEvent) => {
    e.preventDefault()
    const parent = composer.target()
    if (!parent || !text().trim() || left() < 0) return
    const c = bridge.clients
    void submitReply({did: c.did, pdsClient: c.pdsClient, appviewClient: c.appviewClient}, parent, text())
  }

  return (
    <dialog
      ref={dialog}
      class="composer-dialog"
      aria-labelledby="reply-title"
      onClose={() => {
        keepDraft()
        closeReply()
      }}
    >
      <Show when={composer.target()}>
        {(parent) => (
          <form onSubmit={send} class="composer-form">
            <h2 id="reply-title" class="composer-title">
              Reply to {displayName(parent().author)}
            </h2>
            <blockquote class="composer-parent">
              <span class="composer-parent-name">@{parent().author.handle}</span>
              <span class="composer-parent-text">{parent().record.text}</span>
            </blockquote>
            <label for="reply-text" class="sr">
              Your reply
            </label>
            <textarea
              ref={field}
              id="reply-text"
              rows={5}
              placeholder="Write your reply"
              value={text()}
              onInput={(e) => setText(e.currentTarget.value)}
              aria-describedby={composer.error() ? 'reply-error reply-count' : 'reply-count'}
              aria-invalid={left() < 0}
            />
            <Show when={composer.error()}>
              <p id="reply-error" class="error" role="alert">
                {composer.error()}
              </p>
            </Show>
            <div class="composer-row">
              <span id="reply-count" class="chars" classList={{over: left() < 0}}>
                {left()}
                <span class="sr"> characters left</span>
              </span>
              <button type="button" class="btn" onClick={() => dialog?.close()}>
                Cancel
              </button>
              <button type="submit" class="btn primary" disabled={!text().trim() || left() < 0}>
                Reply
              </button>
            </div>
          </form>
        )}
      </Show>
    </dialog>
  )
}
