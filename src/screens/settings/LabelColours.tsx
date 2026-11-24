import {Client as LexClient} from '@atproto/lex'
import {createResource, For, Show} from 'solid-js'

import {Avatar} from '../../components/Avatar'
import {LabelPill} from '../../components/LabelPill'
import {app} from '../../lexicons'
import {accountPrefs} from '../../state/account-prefs'
import {useApp} from '../../state/api-context'
import {BSKY_MODERATION} from '../../state/labeler-subscription'
import {type LabelLook, type LabelStyle, setSettings, settings} from '../../state/settings'
import {touchSynced} from '../../state/synced'
import type {LabelerView} from './Moderation'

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
export function LabelColours() {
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
                  {/*
                    Native radios, hidden inside their swatches (as Choice does): one Tab stop per
                    group, arrow keys move. The any-colour input sits after the group, not in it.
                  */}
                  <div class="label-colour-pick">
                    <span role="radiogroup" aria-label={`Colour for ${name()}’s labels`}>
                      <For each={LABEL_COLORS}>
                        {(c) => (
                          <label class="me-swatch me-swatch-radio" title={c.name} style={{background: c.value}}>
                            <input
                              type="radio"
                              class="sr"
                              name={`label-colour-${did}`}
                              value={c.value}
                              checked={styleOf(did)?.color.toUpperCase() === c.value}
                              onChange={() => setStyle(did, {color: c.value})}
                            />
                            <span class="sr">{c.name}</span>
                          </label>
                        )}
                      </For>
                    </span>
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
                          <label class="ep-seg-opt ep-seg-radio">
                            <input
                              type="radio"
                              class="sr"
                              name={`label-look-${did}`}
                              value={o.value}
                              checked={(styleOf(did)?.look ?? null) === o.value}
                              onChange={() => setStyle(did, {look: o.value})}
                            />
                            {o.label}
                          </label>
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
