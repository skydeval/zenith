import {setContentLabelPref} from '@bsky/sdk'
import {createUniqueId, For, Show} from 'solid-js'

import {moderationOpts} from '../horizon/moderation'
import {accountPrefs, changeAccountPrefs} from '../state/account-prefs'
import {showError} from '../state/interactions'
import {Choice} from './settings'

type Visibility = 'ignore' | 'warn' | 'hide'

/*
 * A labeler's own labels, on its profile: each set to Hide, Warn or Show for
 * this account, as on Bluesky. Shown for any labeler that applies to the
 * account (one subscribed to, or one the app always applies). A label its
 * labeler marks not configurable isn't listed; an adult label can only be
 * changed with adult content on.
 */
export function LabelerLabelSettings(props: {did: string; name: string}) {
  const id = createUniqueId()
  const defs = () =>
    (moderationOpts()?.labelDefs?.[props.did] ?? []).filter((d) => d.configurable && !d.identifier.startsWith('!'))
  const applies = () => !!moderationOpts()?.prefs.labelers.some((l) => l.did === props.did)
  const adult = () => !!accountPrefs()?.moderationPrefs?.adultContentEnabled
  const current = (identifier: string, fallback: string): Visibility => {
    const mine = accountPrefs()?.moderationPrefs?.labelers?.find((l) => l.did === props.did)?.labels?.[identifier]
    return (mine ?? fallback) as Visibility
  }
  const set = (identifier: string, value: Visibility) =>
    void changeAccountPrefs(
      (p) => ({
        ...p,
        moderationPrefs: {
          ...p.moderationPrefs,
          labelers: p.moderationPrefs.labelers.some((l) => l.did === props.did)
            ? p.moderationPrefs.labelers.map((l) => (l.did === props.did ? {...l, labels: {...l.labels, [identifier]: value}} : l))
            : [...p.moderationPrefs.labelers, {did: props.did as `did:${string}:${string}`, labels: {[identifier]: value}}],
        },
      }),
      (pds) => pds.call(setContentLabelPref, {key: identifier, value, labelerDid: props.did as `did:${string}:${string}`}),
    ).catch(() => showError('Couldn’t save that label setting.'))
  const nameOf = (d: {identifier: string; locales: {name: string; description: string}[]}) => d.locales[0]?.name || d.identifier
  return (
    <Show when={applies() && accountPrefs() && defs().length}>
      <section class="pad labeler-labels" aria-labelledby={`${id}-t`}>
        <h2 id={`${id}-t`} class="list-section-title">
          Labels from {props.name}
        </h2>
        <For each={defs()}>
          {(d) => (
            <>
              <Choice
                legend={nameOf(d)}
                description={d.locales[0]?.description}
                name={`${id}-${d.identifier}`}
                value={current(d.identifier, d.defaultSetting ?? 'warn')}
                disabled={d.adultOnly && !adult()}
                describedBy={d.adultOnly && !adult() ? `${id}-adult` : undefined}
                options={[
                  {value: 'hide', label: 'Hide'},
                  {value: 'warn', label: 'Warn'},
                  {value: 'ignore', label: 'Show'},
                ]}
                onChange={(v) => set(d.identifier, v)}
              />
            </>
          )}
        </For>
        <Show when={defs().some((d) => d.adultOnly) && !adult()}>
          <p id={`${id}-adult`} class="muted setting-desc">
            Adult labels can be changed once adult content is on, in Moderation.
          </p>
        </Show>
      </section>
    </Show>
  )
}
