import {A} from '@solidjs/router'
import {createResource, For, onMount, Show} from 'solid-js'

import {knownAccounts, rememberAccount, signUp, switchAccount} from '../auth'

import {Avatar} from '../components/Avatar'
import {profilePath} from '../lib/paths'
import {isGuest, setSignInOpen} from '../state/guest'
import {useApp} from '../state/api-context'
import {setScreenTitle} from '../state/titles'

/*
 * The settings hub, laid out as the shared main Settings page. Rows appear as
 * their pages arrive in Zenith (the inventory.md, batch A).
 */
/** `device`: kept on this device, so shown signed out too. */
type Row = {href: string; label: string; detail?: string; device?: boolean}

/* the shared order (screens/Settings/Settings.tsx), with its Horizon rows. */
const ROWS: Row[] = [
  {href: '/settings/account', label: 'Account', detail: 'Email, password, handle, birthday, your data'},
  {href: '/settings/privacy-and-security', label: 'Privacy and security', detail: 'Two-factor, app passwords, visibility'},
  {href: '/moderation', label: 'Moderation tools', detail: 'Content filters, muted words, blocks, moderation services'},
  {href: '/moderation/interaction-settings', label: 'Interaction settings', detail: 'Who can reply and quote, kryphocron defaults'},
  {href: '/settings/notifications', label: 'Notifications', detail: 'Which activity notifies you, and from whom'},
  {href: '/messages/settings', label: 'Chat', detail: 'Who can message you, chat notifications'},
  {href: '/settings/content-and-media', label: 'Content and media', detail: 'Feeds, threads, external media, interests'},
  {href: '/settings/appearance', label: 'Appearance', detail: 'Theme, text, backdrops', device: true},
  {href: '/settings/accessibility', label: 'Accessibility', detail: 'Alt text, motion, text size, contrast', device: true},
  {href: '/settings/language', label: 'Languages', detail: 'App, translation, posts, feeds', device: true},
  {href: '/settings/appviews', label: 'AppViews', detail: 'Where posts, feeds and profiles come from'},
  {href: '/about/support', label: 'Help', device: true},
  {href: '/settings/about', label: 'About', detail: 'Terms, privacy, version', device: true},
]

export function Settings() {
  const {api, bridge, signOut} = useApp()
  onMount(() => {
    setScreenTitle('Settings')
  })
  /* Keep this account's handle and picture for the switcher. */
  const guest = isGuest()
  const [me] = createResource(!guest, async () => {
    const p = await api.profile(api.did)
    rememberAccount({did: p.did, handle: p.handle, avatar: p.avatar})
    return p
  })
  const others = () => (me(), knownAccounts().filter((a) => a.did !== api.did))
  return (
    <section aria-labelledby="settings-title" class="settings">
      <div class="screen-head">
        <h1 id="settings-title">Settings</h1>
      </div>
      <Show
        when={!guest}
        fallback={
          <section class="settings-group" aria-labelledby="guest-title">
            <h2 id="guest-title">Not signed in</h2>
            <p class="muted setting-desc">Sign in to post, like, follow, and keep your feeds and settings with your account.</p>
            <div class="settings-guest-actions">
              <button type="button" class="btn primary" onClick={() => setSignInOpen(true)}>
                Sign in
              </button>
              <button type="button" class="btn" onClick={() => void signUp()}>
                Create account
              </button>
            </div>
          </section>
        }
      >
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
        <button type="button" class="btn" onClick={() => setSignInOpen(true)}>
          Add another account
        </button>
      </section>
      </Show>
      <nav aria-label="Settings sections">
        <ul class="settings-rows">
          <For each={guest ? ROWS.filter((r) => r.device) : ROWS}>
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
      <Show when={!guest}>
      <div class="settings-group">
        <button type="button" class="btn" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
      </Show>
    </section>
  )
}
