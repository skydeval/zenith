import {createResource, createSignal, For, onCleanup, onMount, Show} from 'solid-js'

import {knownAccounts, signIn, signUp, switchAccount, type KnownAccount} from '../auth'
import {HorizonLogo} from '../components/Icons'

/*
 * The sign-in page, a page of its own rather than a box over the app. It's
 * what you see signed out, and at /sign-in when adding another account
 * (`adding`): then your signed-in accounts are listed above the form, to
 * switch to, with a way back.
 *
 * As you type a full handle, the account it names is shown (its picture and
 * name, from the public directory), so you can see who you're signing in as
 * before leaving for its server.
 */
type Preview = {did: string; handle: string; displayName?: string; avatar?: string}

const PUBLIC = 'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor='
const looksLikeHandle = (h: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(h) && !/^\d+(\.\d+)*$/.test(h)
const clean = (h: string) => h.trim().replace(/^@/, '')

export function SignIn(props: {error?: string; adding?: boolean}) {
  const [handle, setHandle] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal(props.error)
  const accounts = knownAccounts()
  let field: HTMLInputElement | undefined
  onMount(() => field?.focus())

  /* Who the handle names, a moment after typing stops. */
  const [asked, setAsked] = createSignal<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))
  const onInput = (v: string) => {
    setHandle(v)
    clearTimeout(timer)
    const h = clean(v).toLowerCase()
    if (!looksLikeHandle(h)) return setAsked(undefined)
    timer = setTimeout(() => setAsked(h), 350)
  }
  const [preview] = createResource(asked, async (h): Promise<Preview | undefined> => {
    try {
      const res = await fetch(PUBLIC + encodeURIComponent(h))
      if (!res.ok) return undefined
      const p = (await res.json()) as Preview
      return p?.did ? p : undefined
    } catch {
      return undefined
    }
  })
  const shown = () => {
    const p = preview.latest
    return p && asked() === clean(handle()).toLowerCase() ? p : undefined
  }

  const submit = async (e: SubmitEvent) => {
    e.preventDefault()
    const h = clean(handle())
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
    <main class="signin-page">
      <div class="signin-card">
        <header class="signin-head">
          <span class="signin-logo">
            <HorizonLogo />
          </span>
          <h1>{props.adding ? 'Add an account' : 'Sign in to Horizon'}</h1>
          <p class="muted">{props.adding ? 'Your other accounts stay signed in. Switch between them from your handle in the top bar.' : 'Use your Bluesky account, or any account on the AT Protocol.'}</p>
        </header>

        <Show when={props.adding && accounts.length}>
          <section class="signin-accounts" aria-labelledby="signin-accounts-title">
            <h2 id="signin-accounts-title" class="signin-sub">
              Signed in
            </h2>
            <ul>
              <For each={accounts}>
                {(a) => (
                  <li>
                    <button type="button" class="signin-account" onClick={() => switchAccount(a.did)}>
                      <AccountPic account={a} />
                      <span class="signin-account-name">{a.handle ? `@${a.handle}` : a.did}</span>
                      <span class="signin-account-go" aria-hidden="true">
                        Open ›
                      </span>
                      <span class="sr">, open this account</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </section>
        </Show>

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
            onInput={(e) => onInput(e.currentTarget.value)}
            aria-describedby={error() ? 'signin-hint signin-error' : 'signin-hint'}
            aria-invalid={!!error()}
            required
            ref={field}
          />
          <p id="signin-hint" class="signin-hint muted">
            Or your server’s address, to choose an account there.
          </p>
          {/* Who you're about to sign in as. */}
          <div class="signin-who" aria-live="polite">
            <Show when={shown()}>
              {(p) => (
                <div class="signin-preview">
                  <AccountPic account={p()} size={40} />
                  <span>
                    <Show when={p().displayName}>
                      <b>{p().displayName}</b>
                    </Show>
                    <span class="muted">@{p().handle}</span>
                  </span>
                </div>
              )}
            </Show>
          </div>
          <button type="submit" class="btn primary signin-go" disabled={busy() || !handle().trim()}>
            {busy() ? 'Opening sign-in…' : shown() ? `Continue as @${shown()!.handle}` : 'Continue'}
          </button>
          <Show when={error()}>
            <p id="signin-error" class="error" role="alert">
              {error()}
            </p>
          </Show>
        </form>

        <div class="signin-foot">
          <Show
            when={props.adding}
            fallback={
              <>
                <span class="muted">New here?</span>
                <button
                  type="button"
                  class="btn-plain signin-link"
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
              </>
            }
          >
            <a class="signin-link" href="/">
              ‹ Back to Horizon
            </a>
          </Show>
        </div>
      </div>
      <p class="signin-note muted">You sign in on your account’s own server; Horizon never sees your password.</p>
    </main>
  )
}

function AccountPic(props: {account: KnownAccount | Preview; size?: number}) {
  const size = () => props.size ?? 32
  const name = () => props.account.handle ?? props.account.did
  return (
    <span class="avatar" aria-hidden="true" style={{width: `${size()}px`, height: `${size()}px`}}>
      <Show when={props.account.avatar} fallback={<span class="avatar-initial">{name().replace(/^did:\w+:/, '').charAt(0).toUpperCase()}</span>}>
        <img src={props.account.avatar} alt="" width={size()} height={size()} />
      </Show>
    </span>
  )
}
