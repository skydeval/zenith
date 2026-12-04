import {setPostInteractionSettings} from '@bsky/sdk'
import {createEffect, createResource, createSignal, For, on, Show} from 'solid-js'

import {threadgateAllowUISettingToAllowRecordValue, threadgateRecordToAllowUISetting} from '#/state/queries/threadgate/util'

import {InteractionForm} from '../../components/InteractionForm'
import {Choice, Group, LinkRows, PrefsStatus, SettingsPage} from '../../components/settings'
import {canPostKryphocron} from '../../horizon/posting'
import {type AllowSetting, allowFrom, QUOTES_DISABLED, type ReplyChoice, replyChoice} from '../../lib/settings-edits'
import {accountPrefs, accountPrefsError, changeAccountPrefs} from '../../state/account-prefs'
import {useApp} from '../../state/api-context'
import {announceDeck} from '../../state/deck'
import {setSettings, settings} from '../../state/settings'

/*
 * Post interaction settings: the defaults new posts start
 * with (who can reply, quotes), saved to the account with Save. For
 * members, a Kryphocron section follows: what new posts start as and the
 * default audience, kept in this client's settings and applied at once.
 */
type Interaction = {threadgateAllowRules?: unknown[]; postgateEmbeddingRules?: Array<{$type: string}>}

function readDefaults(p: Interaction | undefined): {reply: ReplyChoice; quotes: boolean} {
  const allow = threadgateRecordToAllowUISetting({
    $type: 'app.bsky.feed.threadgate',
    post: '',
    createdAt: new Date().toISOString(),
    allow: p?.threadgateAllowRules,
  }) as AllowSetting[]
  return {reply: replyChoice(allow), quotes: !(p?.postgateEmbeddingRules ?? []).some((r) => r.$type === QUOTES_DISABLED)}
}

const STANDING: Array<{mode: string; label: string}> = [
  {mode: 'everyone', label: 'Zenith Social members – everyone who can see kryphocron posts'},
  {mode: 'followers', label: 'Followers'},
  {mode: 'following', label: 'People you follow'},
]

function KryphocronDefaults() {
  const {bridge} = useApp()
  const [audiences] = createResource(async () => {
    const {listAudiences} = await import('../../horizon/compose')
    /* Named list audiences only, as the composer offers them. */
    return (await listAudiences(bridge)).filter((a) => a.mode === 'list' && a.name)
  })
  const audience = () => settings.postingDefaults.audience as {kind: 'mode'; mode: string} | {kind: 'list'; uri: string} | undefined
  const value = () => {
    const a = audience()
    return a ? (a.kind === 'list' ? `list:${a.uri}` : a.mode) : undefined
  }
  /* Reading a failed resource throws, so check for the error first. */
  const lists = () => (audiences.error ? [] : (audiences() ?? []))
  const missingList = () => {
    const a = audience()
    return a?.kind === 'list' && !audiences.loading && !audiences.error && !lists().some((l) => l.uri === a.uri)
  }
  const choose = (v: string) =>
    setSettings('postingDefaults', 'audience', (v.startsWith('list:') ? {kind: 'list', uri: v.slice(5)} : {kind: 'mode', mode: v}) as never)
  return (
    <Group title="Kryphocron posts">
      <Choice
        legend="New posts start as"
        name="start-as"
        value={settings.postingDefaults.startAs}
        options={[
          {value: 'public', label: 'Public'},
          {value: 'private', label: 'Kryphocron'},
        ]}
        onChange={(v) => setSettings('postingDefaults', 'startAs', v)}
        description="Replies and quotes start as the post they reply to or quote. Replies to kryphocron posts are always kryphocron."
      />
      <fieldset class="setting-choice">
        <legend>Default audience</legend>
        <div class="seg seg-stacked">
          <For each={STANDING}>
            {(s) => (
              <label class="seg-opt">
                <input type="radio" name="default-audience" value={s.mode} checked={value() === s.mode} onChange={() => choose(s.mode)} />
                <span>{s.label}</span>
              </label>
            )}
          </For>
          <For each={lists()}>
            {(l) => (
              <label class="seg-opt">
                <input type="radio" name="default-audience" value={`list:${l.uri}`} checked={value() === `list:${l.uri}`} onChange={() => choose(`list:${l.uri}`)} />
                <span>List: {l.name ?? 'Unnamed list'}</span>
              </label>
            )}
          </For>
          <Show when={missingList()}>
            <label class="seg-opt">
              <input type="radio" name="default-audience" checked disabled />
              <span>A list you no longer have</span>
            </label>
          </Show>
          <label class="seg-opt">
            <input type="radio" name="default-audience" value="nobody" checked={value() === 'nobody'} onChange={() => choose('nobody')} />
            <span>Only me</span>
          </label>
        </div>
        <Show when={!audience()}>
          <p class="muted setting-desc">Until you choose, kryphocron posts and quotes of kryphocron posts go to Zenith Social members.</p>
        </Show>
        <Show when={audiences.error}>
          <p class="muted setting-desc">Your lists could not be loaded.</p>
        </Show>
      </fieldset>
      <p class="muted setting-desc">
        Kryphocron posts start with the same reply and quote settings as public posts, set above. You can change them for each post in the composer.
      </p>
      <LinkRows
        label="Kryphocron posts"
        rows={[
          {href: '/settings/audiences', label: 'Audiences', detail: 'The people your kryphocron posts can be shown to'},
          {href: '/settings/unsent', label: 'Unsent', detail: 'Kryphocron posts that weren’t posted, kept on this device'},
        ]}
      />
    </Group>
  )
}

export function InteractionSettings() {
  const {bridge} = useApp()
  const saved = () => readDefaults(accountPrefs()?.postInteractionSettings as Interaction | undefined)
  const [reply, setReply] = createSignal<ReplyChoice>(saved().reply)
  const [quotes, setQuotes] = createSignal(saved().quotes)
  const [status, setStatus] = createSignal<string>()
  /* Start from what's saved once it loads. */
  createEffect(
    on(accountPrefs, (p, prev) => {
      if (p && !prev) {
        setReply(saved().reply)
        setQuotes(saved().quotes)
      }
    }),
  )
  const edited = () => JSON.stringify([reply(), quotes()]) !== JSON.stringify([saved().reply, saved().quotes])
  const say = (text: string) => {
    setStatus(text)
    /* Through the always-there live region: one made with its text isn't always read. */
    announceDeck(text)
  }
  const save = () => {
    if (!edited()) return
    const next = {
      threadgateAllowRules: threadgateAllowUISettingToAllowRecordValue(allowFrom(reply())) as never,
      postgateEmbeddingRules: (quotes() ? [] : [{$type: QUOTES_DISABLED}]) as never,
    }
    setStatus(undefined)
    void changeAccountPrefs(
      (p) => ({...p, postInteractionSettings: next}),
      (pds) => pds.call(setPostInteractionSettings, next),
    ).then(
      () => say('Settings saved'),
      () => say('Failed to save settings. Please try again.'),
    )
  }
  return (
    <SettingsPage title="Post interaction settings" back={{href: '/moderation', label: 'Moderation'}}>
      <p class="setting-tip">
        The following settings will be used as your defaults when creating new posts. You can edit these for a specific post from the composer.
      </p>
      <PrefsStatus loading={!accountPrefs()} error={accountPrefsError()} />
      <Show when={accountPrefs()}>
        <Group title={canPostKryphocron(bridge) ? 'Public posts' : 'New posts'}>
          <InteractionForm reply={reply()} onReply={setReply} quotes={quotes()} onQuotes={setQuotes} />
          <div class="form-actions">
            {/* aria-disabled, not disabled: pressing Save makes it unchanged, and focus stays on it. */}
            <button type="button" class="btn primary" aria-disabled={edited() ? undefined : 'true'} onClick={save}>
              Save
            </button>
            <Show when={status()}>
              <span class="muted">{status()}</span>
            </Show>
          </div>
        </Group>
      </Show>
      <Show when={canPostKryphocron(bridge)}>
        <KryphocronDefaults />
      </Show>
    </SettingsPage>
  )
}
