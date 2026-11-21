import {createSignal, For, Show} from 'solid-js'

import {type FeedbackKind, sendFeedback} from '../horizon/feedback'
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
  const kinds: Array<{key: FeedbackKind; label: string}> = [
    {key: 'bug', label: 'Bug'},
    {key: 'idea', label: 'Idea'},
    {key: 'other', label: 'Other'},
  ]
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
      description="Tell us what went wrong, or what would make Horizon better. It goes to Horizon’s team with your account name, so we can reply."
    >
      <form onSubmit={send}>
        <fieldset class="segmented">
          <legend>What kind of feedback</legend>
          <For each={kinds}>
            {(k) => (
              <label>
                <input type="radio" name="feedback-kind" value={k.key} checked={kind() === k.key} onChange={() => setKind(k.key)} />
                {k.label}
              </label>
            )}
          </For>
        </fieldset>
        <label class="field">
          <span>{prompt()}</span>
          <textarea rows={6} maxLength={FEEDBACK_TEXT_MAX} value={text()} onInput={(e) => setText(e.currentTarget.value)} />
        </label>
        <label class="check">
          <input type="checkbox" checked={details()} onChange={(e) => setDetails(e.currentTarget.checked)} />
          <span>
            Include technical details
            <span class="muted setting-desc"> Horizon’s version, and your device or browser and its system version. Never your posts or messages.</span>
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
    </Dialog>
  )
}
