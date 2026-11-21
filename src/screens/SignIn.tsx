import {createSignal, Show} from 'solid-js'

import {signIn} from '../auth'

export function SignIn(props: {error?: string}) {
  const [handle, setHandle] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal(props.error)

  const submit = async (e: SubmitEvent) => {
    e.preventDefault()
    const h = handle().trim().replace(/^@/, '')
    if (!h) return
    setBusy(true)
    setError(undefined)
    try {
      await signIn(h)
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <main class="signin">
      <h1>Horizon</h1>
      <p class="muted">Sign in with your account to see your home feed. This preview only reads.</p>
      <form onSubmit={submit} class="signin-form">
        <label for="handle">Handle</label>
        <input
          id="handle"
          name="handle"
          type="text"
          autocomplete="username"
          autocapitalize="none"
          spellcheck={false}
          placeholder="you.bsky.social"
          value={handle()}
          onInput={(e) => setHandle(e.currentTarget.value)}
          aria-describedby={error() ? 'signin-error' : undefined}
          aria-invalid={!!error()}
          required
        />
        <button type="submit" class="btn primary" disabled={busy() || !handle().trim()}>
          {busy() ? 'Opening sign-in…' : 'Sign in'}
        </button>
        <Show when={error()}>
          <p id="signin-error" class="error" role="alert">
            {error()}
          </p>
        </Show>
      </form>
    </main>
  )
}
