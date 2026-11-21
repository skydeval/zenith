import {createSignal, Show} from 'solid-js'

import {signIn, signUp} from '../auth'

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
      <p class="muted">Sign in with your account to see your feeds.</p>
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
      <div class="signin-form signup">
        <p class="muted">New here? Create an account on Bluesky’s server, then you’ll come back here signed in.</p>
        <button
          type="button"
          class="btn"
          disabled={busy()}
          onClick={() => {
            setBusy(true)
            setError(undefined)
            void signUp().catch((err) => {
              setBusy(false)
              setError(err instanceof Error ? err.message : String(err))
            })
          }}
        >
          Create an account
        </button>
      </div>
    </main>
  )
}
