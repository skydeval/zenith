import {A} from '@solidjs/router'
import {accountLabel} from '../state/handles'
import {createResource, For, onMount, Show} from 'solid-js'

import {knownAccounts, rememberAccount, signUp, switchAccount} from '../auth'

import {Avatar} from '../components/Avatar'
import {ChevronDownIcon} from '../components/Icons'
import {Menu} from '../components/Menu'
import {profilePath} from '../lib/paths'
import {isGuest, setSignInOpen} from '../state/guest'
import {useApp} from '../state/api-context'
import {setScreenTitle} from '../state/titles'
import {UMBRAE_BUILD} from '#/horizon/umbrae/switch'
import {umbraePrism} from '../horizon/umbrae'

/*
 * The settings hub: the main Settings page. Rows appear as their pages are
 * built.
 */
/** `device`: kept on this device, so shown signed out too. `shown`: only while it says so. */
type Row = {href: string; label: string; detail?: string; device?: boolean; shown?: () => boolean}

/* Alphabetical, with Help and About last. */
const ROWS: Row[] = [
  {href: '/settings/accessibility', label: 'Accessibility', detail: 'Alt text, motion, text size, contrast', device: true},
  {href: '/settings/account', label: 'Account', detail: 'Email, password, handle, birthday, your data'},
  {href: '/settings/appearance', label: 'Appearance', detail: 'Theme, text, backdrops', device: true},
  {href: '/settings/appviews', label: 'AppViews', detail: 'Where posts, feeds and profiles come from'},
  {href: '/messages/settings', label: 'Chat', detail: 'Who can message you, chat notifications'},
  {href: '/settings/content-and-media', label: 'Content and media', detail: 'Feeds, threads, external media, interests'},
  /* Umbrae: where the build carries it and prism serves it to the account. */
  {href: '/settings/hidden-posts', label: 'Umbrae', detail: 'Groups, and posts only their members see', shown: () => UMBRAE_BUILD && umbraePrism()},
  {href: '/moderation/interaction-settings', label: 'Interaction settings', detail: 'Who can reply and quote, kryphocron defaults'},
  {href: '/settings/language', label: 'Languages', detail: 'App, translation, posts, feeds', device: true},
  {href: '/moderation', label: 'Moderation tools', detail: 'Content filters, muted words, blocks, moderation services'},
  {href: '/settings/notifications', label: 'Notifications', detail: 'Which activity notifies you, and from whom'},
  {href: '/settings/privacy-and-security', label: 'Privacy and security', detail: 'Two-factor, app passwords, visibility'},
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
  /* Only for the picture: a failed read (the network dropping) leaves it out, never the page. */
  const [me] = createResource(!guest, async () => {
    try {
      const p = await api.profile(api.did)
      rememberAccount({did: p.did, handle: p.handle, avatar: p.avatar})
      return p
    } catch {
      return undefined
    }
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
      {/* Your account, and beside it the menu of your other accounts (switch to one, or add another). */}
      <div class="settings-profile-row">
        <A href={profilePath(bridge.clients.handle)} class="settings-profile">
          <Avatar profile={{did: api.did, handle: bridge.clients.handle, avatar: me()?.avatar}} size={48} noCard />
          <span>
            <b>@{bridge.clients.handle}</b>
          </span>
        </A>
        <Menu
          label={`Accounts, signed in as @${bridge.clients.handle}`}
          class="settings-accounts"
          items={[
            ...others().map((a) => ({label: `Switch to ${accountLabel(a.did, a.handle)}`, onSelect: () => switchAccount(a.did)})),
            ...(others().length ? (['divider'] as const) : []),
            {label: 'Add another account', onSelect: () => setSignInOpen(true)},
          ]}
          button={<ChevronDownIcon />}
        />
      </div>
      </Show>
      <nav aria-label="Settings sections">
        <ul class="settings-rows">
          <For each={(guest ? ROWS.filter((r) => r.device) : ROWS).filter((r) => !r.shown || r.shown())}>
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
