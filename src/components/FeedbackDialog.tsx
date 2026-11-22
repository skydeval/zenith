import {createSignal, createUniqueId, For, Show} from 'solid-js'

import {type FeedbackKind, sendFeedback} from '../horizon/feedback'
import {isGuest, setSignInOpen} from '../state/guest'
import {showMessage} from '../state/interactions'
import {Dialog} from './Dialog'

/*
 * the shared feedback form: what kind (Bug, Idea, Other), the message, and
 * whether to include technical details, sent to Horizon's team with the
 * account's name.
 */
export const FEEDBACK_TEXT_MAX = 5000

export function FeedbackDialog(props: {onClose: () => void}) {
  const [kind, setKind] = createSignal<FeedbackKind>('bug')
  const [text, setText] = createSignal('')
  const [details, setDetails] = createSignal(true)
  const [sending, setSending] = createSignal(false)
  const textId = createUniqueId()
  const kinds: Array<{key: FeedbackKind; label: string; glyph: string}> = [
    {key: 'bug', label: 'Bug', glyph: '🐞'},
    {key: 'idea', label: 'Idea', glyph: '💡'},
    {key: 'other', label: 'Other', glyph: '💬'},
  ]
  const placeholder = () =>
    kind() === 'bug' ? 'What you did, what you expected, and what happened instead.' : kind() === 'idea' ? 'What would make Horizon better for you?' : 'Anything at all.'
  const prompt = () => (kind() === 'bug' ? 'What happened?' : kind() === 'idea' ? 'What’s your idea?' : 'What would you like to tell us?')
  const send = async (e: Event) => {
    e.preventDefault()
    if (!text().trim() || sending()) return
    setSending(true)
    try {
      await sendFeedback({kind: kind(), text: text(), includeDetails: details()})
      showMessage('Thanks, your feedback was sent')
      props.onClose()
    } catch (err) {
      const reason = (err as {reason?: string}).reason
      showMessage(
        reason === 'rate-limited'
          ? 'You’ve sent a lot of feedback today. Please try again tomorrow.'
          : reason === 'signed-out'
            ? 'Sign in to send feedback.'
            : 'Your feedback couldn’t be sent. Please try again.',
      )
      setSending(false)
    }
  }
  return (
    <Dialog
      open
      onClose={props.onClose}
      title="Send feedback"
      wide
      description="Tell us what went wrong, or what would make Horizon better. It goes to Horizon’s team with your account name, so we can reply."
    >
      <Show
        when={!isGuest()}
        fallback={
          <div class="fb-guest">
            <p class="muted">Sign in first, so we know who to reply to.</p>
            <div class="dialog-actions">
              <button type="button" class="btn" onClick={props.onClose}>
                Cancel
              </button>
              <button
                type="button"
                class="btn primary"
                onClick={() => {
                  props.onClose()
                  setSignInOpen(true)
                }}
              >
                Sign in
              </button>
            </div>
          </div>
        }
      >
        <form onSubmit={send} class="fb-form">
          <fieldset class="fb-kinds">
            <legend class="fb-label">What kind of feedback?</legend>
            <div class="fb-kind-row">
              <For each={kinds}>
                {(k) => (
                  <label class="fb-kind" classList={{on: kind() === k.key}}>
                    <input class="sr-input" type="radio" name="feedback-kind" value={k.key} checked={kind() === k.key} onChange={() => setKind(k.key)} />
                    <span class="fb-kind-glyph" aria-hidden="true">
                      {k.glyph}
                    </span>
                    {k.label}
                  </label>
                )}
              </For>
            </div>
          </fieldset>
          <div class="fb-field">
            <div class="fb-field-head">
              <label class="fb-label" for={textId}>
                {prompt()}
              </label>
              <span class="fb-count muted" aria-hidden="true">
                {text().length} / {FEEDBACK_TEXT_MAX}
              </span>
            </div>
            <textarea id={textId} class="fb-text" rows={7} maxLength={FEEDBACK_TEXT_MAX} placeholder={placeholder()} value={text()} onInput={(e) => setText(e.currentTarget.value)} />
          </div>
          <label class="fb-details">
            <input type="checkbox" checked={details()} onChange={(e) => setDetails(e.currentTarget.checked)} aria-describedby={`${textId}-details`} />
            <span>
              <span class="fb-details-title">Include technical details</span>
              <span id={`${textId}-details`} class="muted fb-details-desc">
                Horizon’s version, and your device or browser and its system version. Never your posts or messages.
              </span>
            </span>
          </label>
          <div class="dialog-actions">
            <button type="button" class="btn" onClick={props.onClose}>
              Cancel
            </button>
            <button type="submit" class="btn primary" disabled={!text().trim() || sending()}>
              <Show when={sending()} fallback="Send">
                Sending…
              </Show>
            </button>
          </div>
        </form>
      </Show>
    </Dialog>
  )
}
