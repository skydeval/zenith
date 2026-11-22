import {createSignal, Show} from 'solid-js'

import {signIn} from '../auth'
import {Dialog} from './Dialog'

/* Signing in a second account, from Settings or the account menu in the top bar. This account stays signed in. */
export function AddAccountDialog(props: {open: boolean; onClose: () => void}) {
  const [handle, setHandle] = createSignal('')
  const [addError, setAddError] = createSignal<string>()
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Add another account" description="You’ll sign in on your account’s own server, then come back here. This account stays signed in.">
      <form
        class="dialog-form"
        onSubmit={(e) => {
          e.preventDefault()
          const h = handle().trim().replace(/^@/, '')
          if (!h) return setAddError('Enter the handle of the account to add.')
          setAddError(undefined)
          void signIn(h).catch((err) => setAddError(err instanceof Error ? err.message : String(err)))
        }}
      >
        <label for="add-handle" class="field-label">
          Handle
        </label>
        <input id="add-handle" class="input" autocomplete="username" placeholder="alice.bsky.social" value={handle()} onInput={(e) => setHandle(e.currentTarget.value)} />
        <Show when={addError()}>
          <p class="setting-error-inline" role="alert">
            {addError()}
          </p>
        </Show>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" class="btn primary">
            Sign in
          </button>
        </div>
      </form>
    </Dialog>
  )
}
