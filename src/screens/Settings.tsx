import {onMount, Show} from 'solid-js'

import {useApp} from '../state/api-context'

/*
 * The preview's settings: the account, where the look comes from, and sign
 * out. Everything else is changed in other apps, which this client
 * reads (appearance, moderation, posting defaults).
 */
export function Settings() {
  const {bridge, signOut} = useApp()
  onMount(() => {
    document.title = 'Settings · Horizon'
  })
  return (
    <section aria-labelledby="settings-title" class="settings">
      <div class="screen-head">
        <h1 id="settings-title">Settings</h1>
      </div>
      <div class="settings-group">
        <h2>Account</h2>
        <p>
          Signed in as <b>@{bridge.clients.handle}</b>
        </p>
        <Show when={bridge.source()}>
          <p class="muted">Kryphocron is on for this account.</p>
        </Show>
      </div>
      <div class="settings-group">
        <h2>Look and moderation</h2>
        <p class="muted">
          Your theme, backdrop, content filters, labelers and kryphocron posting defaults come from your Horizon account.
          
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
