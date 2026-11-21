import {A} from '@solidjs/router'
import {createResource, createSignal, For, onMount, Show} from 'solid-js'

import {knownAccounts, rememberAccount, signIn, switchAccount} from '../auth'
import {Dialog} from '../components/Dialog'

import {Avatar} from '../components/Avatar'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'

/*
 * The settings hub, laid out as the shared main Settings page. Rows appear as
 * their pages arrive in Zenith (the inventory.md, batch A).
 */
type Row = {href: string; label: string; detail?: string}

/* the shared order (screens/Settings/Settings.tsx), with its Horizon rows. */
const ROWS: Row[] = [
  {href: '/settings/account', label: 'Account', detail: 'Email, password, handle, birthday, your data'},
  {href: '/settings/privacy-and-security', label: 'Privacy and security', detail: 'Two-factor, app passwords, visibility'},
  {href: '/moderation', label: 'Moderation tools', detail: 'Content filters, muted words, blocks, moderation services'},
  {href: '/moderation/interaction-settings', label: 'Interaction settings', detail: 'Who can reply and quote, kryphocron defaults'},
  {href: '/settings/notifications', label: 'Notifications', detail: 'Which activity notifies you, and from whom'},
  {href: '/messages/settings', label: 'Chat', detail: 'Who can message you, chat notifications'},
  {href: '/settings/content-and-media', label: 'Content and media', detail: 'Feeds, threads, external media, interests'},
  {href: '/settings/appearance', label: 'Appearance', detail: 'Theme, text, backdrops'},
  {href: '/settings/accessibility', label: 'Accessibility', detail: 'Alt text'},
  {href: '/settings/language', label: 'Languages', detail: 'App, translation, posts, feeds'},
  {href: '/settings/appviews', label: 'AppViews', detail: 'Where posts, feeds and profiles come from'},
  {href: '/about/support', label: 'Help'},
  {href: '/settings/about', label: 'About', detail: 'Terms, privacy, version'},
]

export function Settings() {
  const {api, bridge, signOut} = useApp()
  onMount(() => {
    document.title = 'Settings · Horizon'
  })
  /* Keep this account's handle and picture for the switcher. */
  const [me] = createResource(async () => {
    const p = await api.profile(api.did)
    rememberAccount({did: p.did, handle: p.handle, avatar: p.avatar})
    return p
  })
  const others = () => (me(), knownAccounts().filter((a) => a.did !== api.did))
  const [adding, setAdding] = createSignal(false)
  const [handle, setHandle] = createSignal('')
  const [addError, setAddError] = createSignal<string>()
  return (
    <section aria-labelledby="settings-title" class="settings">
      <div class="screen-head">
        <h1 id="settings-title">Settings</h1>
      </div>
      <A href={profilePath(bridge.clients.handle)} class="settings-profile">
        <Avatar profile={{did: api.did, handle: bridge.clients.handle}} size={48} />
        <span>
          <b>@{bridge.clients.handle}</b>
          <Show when={bridge.source()}>
            <span class="muted"> · Kryphocron on</span>
          </Show>
        </span>
      </A>
      <section class="settings-group" aria-labelledby="accounts-title">
        <h2 id="accounts-title">Accounts</h2>
        <Show when={others().length}>
          <ul class="account-rows">
            <For each={others()}>
              {(a) => (
                <li class="account-row">
                  <span class="member">
                    <Avatar profile={{did: a.did, handle: a.handle ?? a.did, avatar: a.avatar}} size={32} />
                    <b>{a.handle ? `@${a.handle}` : a.did}</b>
                  </span>
                  <button type="button" class="btn" onClick={() => switchAccount(a.did)}>
                    Switch<span class="sr"> to {a.handle ?? a.did}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <button type="button" class="btn" onClick={() => setAdding(true)}>
          Add another account
        </button>
      </section>
      <Dialog open={adding()} onClose={() => setAdding(false)} title="Add another account" description="You’ll sign in on your account’s own server, then come back here. This account stays signed in.">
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
            <button type="button" class="btn" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="submit" class="btn primary">
              Sign in
            </button>
          </div>
        </form>
      </Dialog>
      <nav aria-label="Settings sections">
        <ul class="settings-rows">
          <For each={ROWS}>
            {(r) => (
              <li>
                <A href={r.href} class="settings-row">
                  <span class="settings-row-label">{r.label}</span>
                  <Show when={r.detail}>
                    <span class="settings-row-detail">{r.detail}</span>
                  </Show>
                </A>
              </li>
            )}
          </For>
        </ul>
      </nav>
      <div class="settings-group">
        <p class="muted setting-desc">
          Content filters, labelers, feeds and mutes are your account’s and apply everywhere.
        </p>
      </div>
      <div class="settings-group">
        <button type="button" class="btn" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </section>
  )
}
