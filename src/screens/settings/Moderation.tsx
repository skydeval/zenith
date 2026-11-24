import {Client as LexClient} from '@atproto/lex'
import {removeLabeler, setAdultContentEnabled, setContentLabelPref, setVerificationPrefs} from '@bsky/sdk'
import {A} from '@solidjs/router'
import {createResource, For, Show} from 'solid-js'

import {isNonConfigurableModerationAuthority} from '#/state/session/additional-moderation-authorities'

import {Avatar} from '../../components/Avatar'
import {Choice, Group, LinkRows, type LinkRowDef, PrefsStatus, SettingsPage, Toggle} from '../../components/settings'
import {bskyModerationLockFor, bskyModerationOn} from '../../horizon/bsky-moderation'
import {app} from '../../lexicons'
import {profilePath} from '../../lib/paths'
import {accountPrefs, accountPrefsError, changeAccountPrefs} from '../../state/account-prefs'
import {useApp} from '../../state/api-context'
import {setSettings, settings} from '../../state/settings'
import type {ProfileBasic} from '../../types'

/*
 * Moderation: the tools, content filters (adult
 * content and the global labels), "Use Bluesky's moderation", and the
 * account's moderation services. Filters and services are the account's;
 * the Bluesky switch is this client's, per account.
 */

/** the shared global label strings (useGlobalLabelStrings) for the four adult labels. */
const ADULT_LABELS: Array<{id: string; name: string; description: string}> = [
  {id: 'porn', name: 'Adult Content', description: 'Explicit sexual images.'},
  {id: 'sexual', name: 'Sexually Suggestive', description: 'Does not include nudity.'},
  {id: 'graphic-media', name: 'Graphic Media', description: 'Explicit or potentially disturbing media.'},
  {id: 'nudity', name: 'Non-sexual Nudity', description: 'E.g. artistic nudes.'},
]

type Visibility = 'ignore' | 'warn' | 'hide'

/** The moderation tools that exist in this client so far. */
export const MODERATION_TOOLS: LinkRowDef[] = [
  {href: '/moderation/interaction-settings', label: 'Interaction settings'},
  {href: '/moderation/muted-words', label: 'Muted words & tags'},
  {href: '/moderation/modlists', label: 'Moderation lists'},
  {href: '/moderation/muted-accounts', label: 'Muted accounts'},
  {href: '/moderation/blocked-accounts', label: 'Blocked accounts'},
  {href: '/moderation/verification-settings', label: 'Verification settings'},
]

function ContentFilters() {
  const mod = () => accountPrefs()?.moderationPrefs
  const adult = () => !!mod()?.adultContentEnabled
  const setAdult = (enabled: boolean) =>
    void changeAccountPrefs(
      (p) => ({...p, moderationPrefs: {...p.moderationPrefs, adultContentEnabled: enabled}}),
      (pds) => pds.call(setAdultContentEnabled, enabled),
    ).catch(() => {})
  const setLabel = (key: string, value: Visibility) =>
    void changeAccountPrefs(
      (p) => ({...p, moderationPrefs: {...p.moderationPrefs, labels: {...p.moderationPrefs.labels, [key]: value}}}),
      (pds) => pds.call(setContentLabelPref, {key, value}),
    ).catch(() => {})
  return (
    <Group title="Content filters">
      <Toggle id="adult-content" label="Enable adult content" checked={adult()} onChange={setAdult} />
      <Show when={adult()}>
        <For each={ADULT_LABELS}>
          {(l) => (
            <Choice
              legend={l.name}
              description={l.description}
              name={`label-${l.id}`}
              value={(mod()?.labels[l.id] as Visibility | undefined) ?? 'warn'}
              options={[
                {value: 'hide', label: 'Hide'},
                {value: 'warn', label: 'Warn'},
                {value: 'ignore', label: 'Show'},
              ]}
              onChange={(v) => setLabel(l.id, v)}
            />
          )}
        </For>
      </Show>
    </Group>
  )
}

function BskyModerationSwitch() {
  const lock = () => bskyModerationLockFor(accountPrefs())
  const on = () => bskyModerationOn(accountPrefs())
  return (
    <div class="bsky-moderation">
      <Toggle
        id="bsky-moderation"
        label="Use Bluesky’s moderation"
        checked={on()}
        disabled={lock() !== null}
        onChange={(v) => setSettings('bskyModerationOff', !v)}
        description="Bluesky’s moderation service labels and hides posts and accounts across the network. Turning it off stops its labels in Horizon for this account on this device. Posts Bluesky has taken down, and legal blocks where you live, still apply."
      />
      <Show when={lock() === 'underAge' || lock() === 'ageCheck'}>
        <p class="muted setting-desc">Only adults can turn it off.</p>
      </Show>
      <Show when={lock() === 'noAge'}>
        <p class="muted setting-desc">Only adults can turn it off. Add your birthdate in account settings to change it.</p>
      </Show>
    </div>
  )
}

export type LabelerView = {creator: ProfileBasic & {description?: string}}

function Labelers() {
  const {bridge} = useApp()
  const dids = () => accountPrefs()?.moderationPrefs?.labelers?.map((l) => l.did)
  const [labelers] = createResource(
    () => dids()?.join(' '),
    async () => {
      const list = dids() ?? []
      if (!list.length) return [] as LabelerView[]
      const res = await bridge.clients.appviewClient.call(app.bsky.labeler.getServices, {dids: list as never, detailed: false})
      return res.views as unknown as LabelerView[]
    },
  )
  const unavailable = () => {
    const found = new Set((labelers() ?? []).map((l) => l.creator.did))
    return (dids() ?? []).filter((d) => !found.has(d) && !LexClient.appLabelers.includes(d as never) && !isNonConfigurableModerationAuthority(d))
  }
  const cleanup = () => {
    const gone = unavailable()
    void (async () => {
      for (const did of gone) {
        await changeAccountPrefs(
          (p) => ({...p, moderationPrefs: {...p.moderationPrefs, labelers: p.moderationPrefs.labelers.filter((l) => l.did !== did)}}),
          (pds) => pds.call(removeLabeler, did as never),
        )
      }
    })().catch(() => {})
  }
  return (
    <>
      <Show when={!labelers.loading && unavailable().length > 0}>
        <div class="setting-tip setting-tip-row">
          <span>Some moderation services in your list are no longer available.</span>
          <button type="button" class="btn" onClick={cleanup}>
            Remove
          </button>
        </div>
      </Show>
      <Show when={!labelers.error} fallback={<p class="muted">We were unable to load your configured labelers at this time.</p>}>
        <Show when={!labelers.loading} fallback={<p class="muted" role="status">Loading…</p>}>
          <ul class="labelers">
            <For each={labelers()}>
              {(l) => (
                <li>
                  <A href={profilePath(l.creator.handle || l.creator.did)} class="labeler">
                    <Avatar profile={l.creator} size={40} />
                    <span class="labeler-text">
                      <b>{l.creator.displayName || l.creator.handle}</b>
                      <span class="muted">{l.creator.description || `@${l.creator.handle}`}</span>
                      <Show when={isNonConfigurableModerationAuthority(l.creator.did)}>
                        <span class="muted">Required in your region</span>
                      </Show>
                    </span>
                  </A>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </>
  )
}

export function ModerationSettings() {
  return (
    <SettingsPage title="Moderation">
      <PrefsStatus loading={!accountPrefs()} error={accountPrefsError()} />
      <Group title="Moderation tools">
        <LinkRows label="Moderation tools" rows={MODERATION_TOOLS} />
      </Group>
      <Show when={accountPrefs()}>
        <ContentFilters />
        <Group title="Advanced">
          <BskyModerationSwitch />
          <Labelers />
        </Group>
      </Show>
    </SettingsPage>
  )
}

export function VerificationSettings() {
  const hide = () => !!accountPrefs()?.verificationPrefs?.hideBadges
  const setHide = (hideBadges: boolean) =>
    void changeAccountPrefs(
      (p) => ({...p, verificationPrefs: {...p.verificationPrefs, hideBadges}}),
      (pds) => pds.call(setVerificationPrefs, {...(accountPrefs()?.verificationPrefs ?? {}), hideBadges} as never),
    ).catch(() => {})
  return (
    <SettingsPage title="Verification settings" back={{href: '/moderation', label: 'Moderation'}}>
      <p class="setting-tip">Verifications on Bluesky work differently than on other platforms.</p>
      <PrefsStatus loading={!accountPrefs()} error={accountPrefsError()} />
      <Show when={accountPrefs()}>
        <Group title="Badges">
          <Toggle id="hide-badges" label="Hide verification badges" checked={hide()} onChange={setHide} />
        </Group>
      </Show>
    </SettingsPage>
  )
}
