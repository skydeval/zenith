import {createResource, createSignal, For, Show} from 'solid-js'

import {Choice, Group, SettingsPage} from '../../components/settings'
import {ageFrom} from '../../horizon/bsky-moderation'
import {app, chat, com} from '../../lexicons'
import {accountPrefs} from '../../state/account-prefs'
import {useApp} from '../../state/api-context'
import {announceDeck} from '../../state/deck'
import {type Pref, PrefControls} from './Notifications'

/*
 * Chat settings: who can message you and invite you to
 * groups (the chat.bsky.actor.declaration record), new message
 * notifications (on the chat service), and exporting your chat data.
 * Group invites are locked to No one for accounts under 18
 * age rule does.
 */
type Allow = 'all' | 'following' | 'none'

/** the shared resolveAllowGroupInvites: group invites follow messages until set. */
export function resolveGroupInvites(c: {allowIncoming?: string; allowGroupInvites?: string} | undefined): Allow {
  return (c?.allowGroupInvites ?? c?.allowIncoming ?? 'following') as Allow
}

const OPTIONS: Array<{value: Allow; label: string}> = [
  {value: 'all', label: 'Everyone'},
  {value: 'following', label: 'People I follow'},
  {value: 'none', label: 'No one'},
]

export function ChatSettings() {
  const {bridge} = useApp()
  const c = bridge.clients
  const [declared, setDeclared] = createSignal<{allowIncoming?: Allow; allowGroupInvites?: Allow}>()
  const [error, setError] = createSignal<string>()
  const [profile] = createResource(async () => {
    const p = (await c.appviewClient.call(app.bsky.actor.getProfile, {actor: c.did as never})) as unknown as {
      associated?: {chat?: {allowIncoming?: Allow; allowGroupInvites?: Allow}}
    }
    return p.associated?.chat ?? {}
  })
  const current = () => declared() ?? (profile.error ? undefined : profile())
  const minor = () => {
    const b = accountPrefs()?.birthDate
    return b ? ageFrom(new Date(b)) < 18 : false
  }
  const update = (patch: {allowIncoming?: Allow; allowGroupInvites?: Allow}) => {
    const before = current()
    const allowIncoming = patch.allowIncoming ?? before?.allowIncoming ?? 'following'
    /* The same concrete value the shared code writes, so the record and what's shown agree. */
    const allowGroupInvites = resolveGroupInvites({allowIncoming, allowGroupInvites: patch.allowGroupInvites ?? before?.allowGroupInvites})
    setDeclared({allowIncoming, allowGroupInvites})
    setError(undefined)
    void c.pdsClient
      .call(com.atproto.repo.putRecord, {
        repo: c.did as never,
        collection: 'chat.bsky.actor.declaration' as never,
        rkey: 'self',
        record: {$type: 'chat.bsky.actor.declaration', allowIncoming, allowGroupInvites} as never,
      })
      .catch(() => {
        setDeclared(before)
        setError('Failed to update settings')
      })
  }

  const [notif, {mutate: setNotif}] = createResource(
    async () => ((await bridge.chatClient.call(chat.bsky.notification.getPreferences)) as unknown as {preferences: Record<string, Pref>}).preferences,
  )
  const saveNotif = (name: 'chat' | 'chatRequest', next: Pref) => {
    const before = notif()
    if (before) setNotif({...before, [name]: next})
    void bridge.chatClient.call(chat.bsky.notification.putPreferences, {[name]: next} as never).catch(() => {
      if (before) setNotif(before)
      setError('Could not update notification settings')
    })
  }

  const [exporting, setExporting] = createSignal<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const exportChat = () => {
    if (exporting() === 'busy') return
    setExporting('busy')
    void (bridge.chatClient.call(chat.bsky.actor.exportAccountData) as Promise<unknown>).then(
      (data) => {
        const url = URL.createObjectURL(new Blob([data as BlobPart], {type: 'application/jsonl'}))
        const a = document.createElement('a')
        a.href = url
        a.download = 'chat.jsonl'
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
        setExporting('done')
        announceDeck('Chat data saved')
      },
      () => {
        setExporting('failed')
        announceDeck('Couldn’t save your chat data. Try again.')
      },
    )
  }

  return (
    <SettingsPage title="Chat settings">
      <Show when={error()}>
        <p class="setting-error" role="alert">
          {error()}
        </p>
      </Show>
      <Show when={current()} fallback={<p class="muted pad">{profile.error ? 'Couldn’t load your chat settings.' : 'Loading…'}</p>}>
        {(cur) => (
          <>
            <Group title="Allow direct messages from" titleId="chat-allow-dm-title" description="You can continue ongoing conversations regardless of which setting you choose.">
              <Choice
                labelledBy="chat-allow-dm-title"
                legend="Allow direct messages from"
                name="allow-incoming"
                stacked
                value={cur().allowIncoming ?? 'following'}
                options={OPTIONS}
                onChange={(v) => update({allowIncoming: v})}
              />
            </Group>
            <Group
              title="Allow group chat invites from"
              description={minor() ? 'Group chats are only available to users 18 and over.' : 'You can continue ongoing conversations regardless of which setting you choose.'}
              descriptionId="chat-group-invites-desc"
              titleId="chat-group-invites-title"
            >
              <Choice
                describedBy="chat-group-invites-desc"
                labelledBy="chat-group-invites-title"
                legend="Allow group chat invites from"
                name="allow-group-invites"
                stacked
                disabled={minor()}
                value={minor() ? 'none' : resolveGroupInvites(cur())}
                options={OPTIONS}
                onChange={(v) => update({allowGroupInvites: v})}
              />
            </Group>
          </>
        )}
      </Show>
      <Group title="Notifications">
        <Show when={!notif.error} fallback={<p class="muted">Failed to load notification settings.</p>}>
          <For
            each={[
              {name: 'chat' as const, title: 'New messages'},
              {name: 'chatRequest' as const, title: 'New message requests'},
            ]}
          >
            {(k) => (
              <fieldset class="setting-choice">
                <legend>{k.title}</legend>
                <Show when={notif()?.[k.name]} fallback={<p class="muted">Loading…</p>}>
                  {(p) => <PrefControls id={`chat-${k.name}`} pref={p()} inAppFixed onChange={(n) => saveNotif(k.name, n)} />}
                </Show>
              </fieldset>
            )}
          </For>
        </Show>
      </Group>
      <Group title="Your chat data">
        <button type="button" class="btn" aria-disabled={exporting() === 'busy' ? 'true' : undefined} onClick={exportChat}>
          {exporting() === 'busy' ? 'Preparing…' : exporting() === 'done' ? 'Saved' : exporting() === 'failed' ? 'Couldn’t save – try again' : 'Export my chat data'}
        </button>
      </Group>
    </SettingsPage>
  )
}
