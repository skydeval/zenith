import {A} from '@solidjs/router'
import {For, onMount, Show} from 'solid-js'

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
