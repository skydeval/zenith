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
import {type LabelLook, type LabelStyle, setSettings, settings} from '../../state/settings'
import {LabelPill} from '../../components/LabelPill'
import {BSKY_MODERATION} from '../../state/labeler-subscription'
import {touchSynced} from '../../state/synced'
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

type LabelerView = {creator: ProfileBasic & {description?: string}}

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

/* Swatches offered for label colours (custom colours too). */
const LABEL_COLORS = [
  {value: '#E5484D', name: 'Red'},
  {value: '#F76B15', name: 'Orange'},
  {value: '#FFC53D', name: 'Yellow'},
  {value: '#30A46C', name: 'Green'},
  {value: '#12A594', name: 'Teal'},
  {value: '#0090FF', name: 'Blue'},
  {value: '#8E4EC6', name: 'Purple'},
  {value: '#D6409F', name: 'Pink'},
  {value: '#8B8D98', name: 'Grey'},
]
const LOOKS: Array<{value: LabelLook; label: string}> = [
  {value: 'outline', label: 'Outline'},
  {value: 'soft', label: 'Soft'},
  {value: 'solid', label: 'Filled'},
]

/*
 * Label colours: each labeler's labels on posts in a colour and look of
 * your choosing (Bluesky's own and the ones you subscribe to), with a
 * preview. Kept with this account's settings on this device.
 */
function LabelColours() {
  const {bridge} = useApp()
  /* Bluesky's own moderation service always, then the app's and the ones you subscribe to. */
  const dids = () => [...new Set([BSKY_MODERATION, ...(LexClient.appLabelers as readonly string[]), ...(accountPrefs()?.moderationPrefs?.labelers?.map((l) => l.did) ?? [])])]
  const [labelers] = createResource(
    () => dids().join(' '),
    async (key) => {
      const list = key.split(' ').filter(Boolean)
      if (!list.length) return [] as LabelerView[]
      const res = await bridge.clients.appviewClient.call(app.bsky.labeler.getServices, {dids: list as never, detailed: false})
      return res.views as unknown as LabelerView[]
    },
  )
  const styleOf = (did: string) => settings.labelStyles[did]
  const setStyle = (did: string, patch: Partial<LabelStyle> | undefined) => {
    touchSynced('labelStyles')
    if (!patch) {
      setSettings('labelStyles', (all) => {
        const next = {...all}
        delete next[did]
        return next
      })
      return
    }
    const cur = settings.labelStyles[did]
    setSettings('labelStyles', did, {color: patch.color ?? cur?.color ?? '#0090FF', look: patch.look ?? cur?.look ?? 'soft'})
  }
  return (
    <Show when={!labelers.error} fallback={<p class="muted">The labelers couldn’t be loaded, so their colours can’t be set right now.</p>}>
      <Show when={!labelers.loading} fallback={<p class="muted" role="status">Loading…</p>}>
        <ul class="label-colours">
          <For each={labelers()}>
            {(l) => {
              const did = l.creator.did
              const name = () => l.creator.displayName || l.creator.handle
              return (
                <li class="label-colour-row">
                  <div class="label-colour-who">
                    <Avatar profile={l.creator} size={28} />
                    <b>{name()}</b>
                    <LabelPill name="Example label" src={did} as="span" plain />
                  </div>
                  <div class="label-colour-pick" role="radiogroup" aria-label={`Colour for ${name()}’s labels`}>
                    <For each={LABEL_COLORS}>
                      {(c) => (
                        <button
                          type="button"
                          role="radio"
                          class="me-swatch"
                          aria-checked={styleOf(did)?.color.toUpperCase() === c.value}
                          aria-label={c.name}
                          title={c.name}
                          style={{background: c.value}}
                          onClick={() => setStyle(did, {color: c.value})}
                        />
                      )}
                    </For>
                    <input
                      type="color"
                      class="me-color-pick"
                      aria-label={`Any colour for ${name()}’s labels`}
                      value={styleOf(did)?.color ?? '#0090ff'}
                      onInput={(e) => setStyle(did, {color: e.currentTarget.value.toUpperCase()})}
                    />
                  </div>
                  <div class="label-colour-look">
                    <div class="ep-seg" role="radiogroup" aria-label={`Look of ${name()}’s labels`}>
                      <For each={LOOKS}>
                        {(o) => (
                          <button type="button" role="radio" class="ep-seg-opt" aria-checked={(styleOf(did)?.look ?? null) === o.value} onClick={() => setStyle(did, {look: o.value})}>
                            {o.label}
                          </button>
                        )}
                      </For>
                    </div>
                    <Show when={styleOf(did)}>
                      <button type="button" class="linklike" onClick={() => setStyle(did, undefined)}>
                        Back to plain
                      </button>
                    </Show>
                  </div>
                </li>
              )
            }}
          </For>
        </ul>
      </Show>
    </Show>
  )
}

export function ModerationSettings() {
  return (
    <SettingsPage title="Moderation">
      <PrefsStatus loading={!accountPrefs()} error={accountPrefsError()} />
      <Group title="Moderation tools">
        <LinkRows label="Moderation tools" rows={MODERATION_TOOLS} />
      </Group>
      <Group title="Label colours" description="Give each labeler’s labels their own colour and look, so you can tell at a glance who labelled a post.">
        <LabelColours />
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
