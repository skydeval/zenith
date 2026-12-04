import {createEffect, createResource, createSignal, createUniqueId, For, onCleanup, onMount, Show} from 'solid-js'

import {knownAccounts, signIn, signUp, switchAccount, type KnownAccount} from '../auth'
import {ZenithLogo} from '../components/Icons'

/*
 * Signing in, as a card: the page you see signed out (SignIn), and the box
 * over the app for adding another account (SignInDialog). When adding, your
 * other signed-in accounts are listed above the form to switch to.
 *
 * As you type a full handle, the account it names is shown (its picture and
 * name, from the public directory), so you can see who you're signing in as
 * before leaving for its server.
 */
type Preview = {did: string; handle: string; displayName?: string; avatar?: string}

const PUBLIC = 'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor='
const looksLikeHandle = (h: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(h) && !/^\d+(\.\d+)*$/.test(h)
const clean = (h: string) => h.trim().replace(/^@/, '')

/** The page: signed out, or at /sign-in. */
export function SignIn(props: {error?: string; adding?: boolean}) {
  return (
    <main class="signin-page">
      <SignInCard error={props.error} adding={props.adding} />
      <p class="signin-note muted">
          You sign in on your account’s own server.
          <br />
          Zenith Social never sees your password.
        </p>
    </main>
  )
}

/** The same card in a box over the app: signing in when signed out, or adding another account. `current`: the open account, left out of the list. */
export function SignInDialog(props: {open: boolean; onClose: () => void; current?: string}) {
  let el: HTMLDialogElement | undefined
  createEffect(() => {
    if (!el) return
    if (props.open && !el.open && el.isConnected) {
      el.showModal()
      /* Straight to the handle, not the first account in the list. */
      el.querySelector('input')?.focus()
    }
    if (!props.open && el.open) el.close()
  })
  onCleanup(() => el?.open && el.close())
  return (
    <dialog
      ref={el}
      class="signin-dialog"
      aria-labelledby="signin-dialog-title"
      onClose={() => props.onClose()}
      onClick={(e) => {
        /* A click on the backdrop (the dialog element itself) closes it. */
        if (e.target === el) props.onClose()
      }}
    >
      {/* Fresh each time it opens: an empty field, the current list of accounts. */}
      <Show when={props.open}>
        <SignInCard adding={!!props.current} current={props.current} onCancel={props.onClose} titleId="signin-dialog-title" />
        <p class="signin-note muted">
          You sign in on your account’s own server.
          <br />
          Zenith Social never sees your password.
        </p>
      </Show>
    </dialog>
  )
}

function SignInCard(props: {error?: string; adding?: boolean; current?: string; onCancel?: () => void; titleId?: string}) {
  const ids = createUniqueId()
  const [handle, setHandle] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal(props.error)
  const accounts = knownAccounts().filter((a) => a.did !== props.current)
  let field: HTMLInputElement | undefined
  onMount(() => field?.focus())

  /* Who the handle names, a moment after typing stops. */
  const [asked, setAsked] = createSignal<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))
  const onInput = (v: string) => {
    setHandle(v)
    /* A changed handle isn't the one that failed: the error (and aria-invalid) go. */
    if (error()) setError(undefined)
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
      <div class="signin-card">
        <header class="signin-head">
          <span class="signin-logo">
            <ZenithLogo />
          </span>
          <h1 id={props.titleId}>{props.adding ? 'Add an account' : 'Sign in to Zenith Social'}</h1>
          <p class="muted">{props.adding ? 'Your accounts stay signed in. Switch between them from your handle in the top bar.' : 'Use your Bluesky account, or any account on the AT Protocol.'}</p>
        </header>

        <Show when={props.adding && accounts.length}>
          <section class="signin-accounts" aria-labelledby={`${ids}-accounts`}>
            <h2 id={`${ids}-accounts`} class="signin-sub">
              {props.current ? 'Your other accounts' : 'Signed in'}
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
          <label for={`${ids}-handle`}>Handle</label>
          <input
            id={`${ids}-handle`}
            name="handle"
            type="text"
            autocomplete="username"
            autocapitalize="none"
            spellcheck={false}
            placeholder="you.bsky.social"
            value={handle()}
            onInput={(e) => onInput(e.currentTarget.value)}
            aria-describedby={error() ? `${ids}-hint ${ids}-error` : `${ids}-hint`}
            aria-invalid={!!error()}
            required
            ref={field}
          />
          <p id={`${ids}-hint`} class="signin-hint muted">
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
            <p id={`${ids}-error`} class="error" role="alert">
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
            <Show
              when={props.onCancel}
              fallback={
                <a class="signin-link" href="/">
                  <span aria-hidden="true">‹</span> Back to Zenith Social
                </a>
              }
            >
              <button type="button" class="btn-plain signin-link" onClick={() => props.onCancel?.()}>
                Cancel
              </button>
            </Show>
          </Show>
        </div>
      </div>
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
