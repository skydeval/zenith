import {createEffect, createSignal, createUniqueId, For, on, onCleanup, Show} from 'solid-js'

import {Invalid} from '#/horizon/umbrae/rules/validate'

import {compressImage} from '../../shims/gallery'
import {umbraeAccountsNow} from '../horizon/umbrae'
import {AVATAR, BANNER, drawFrame, type Frame, loadImage} from '../lib/crop'
import {focusAfter} from '../lib/focus'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {showMessage} from '../state/interactions'
import {deleteOwnHiddenProfile, hiddenProfile, hiddenProfileImage, ownHiddenProfile, readOwnProfile, saveOwnHiddenProfile, uploadHiddenProfileImage} from '../state/umbrae-social'
import {FrameControls} from './EditProfile'
import {CameraIcon, TrashIcon} from './Icons'
import {Choice, Toggle} from './settings'

/*
 * Edit profile's Umbrae tab: a second profile, kept off atproto in Umbrae.
 * Switched on, it has the public profile's parts (banner, picture, name,
 * pronouns, bio, website) and a choice of who sees it. Followers you approve
 * are the only choice the protocol has today; communities, lists and
 * everyone with Umbrae join it later.
 * Switched off and saved, the record is deleted.
 */
type Slot = 'avatar' | 'banner'
type Picked = {src: string; img: HTMLImageElement; frame: Frame}

const FIELDS = [
  {key: 'displayName', label: 'Display name', max: 64},
  {key: 'pronouns', label: 'Pronouns', max: 20},
  {key: 'description', label: 'Bio', max: 256, multiline: true},
  {key: 'website', label: 'Website', max: 2048, placeholder: 'https://'},
] as const
type FieldKey = (typeof FIELDS)[number]['key']

/* Who can see it: one choice today, more as the protocol gains them. */
const SCOPES = [{value: 'followers', label: 'Your approved followers'}] as const

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function UmbraeProfileEditor(props: {onSaved?: () => void}) {
  const id = createUniqueId()
  const me = () => getCurrentClients()?.did
  void readOwnProfile()
  const record = () => ownHiddenProfile()
  const [on_, setOn] = createSignal<boolean>()
  const enabled = () => on_() ?? !!record()
  const [edits, setEdits] = createSignal<Partial<Record<FieldKey, string>>>({})
  const [picked, setPicked] = createSignal<Partial<Record<Slot, Picked | null>>>({})
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const urls: string[] = []
  onCleanup(() => urls.forEach((u) => URL.revokeObjectURL(u)))
  const inputs: Partial<Record<Slot, HTMLInputElement>> = {}

  /* A save elsewhere (or the first read) starts the switch from what's kept. */
  createEffect(on(record, () => setOn(undefined), {defer: true}))

  const value = (k: FieldKey) => edits()[k] ?? str(record()?.[k])
  const fieldId = (k: FieldKey) => `${id}-${k}`
  const current = (slot: Slot) => {
    const did = me()
    const h = did ? hiddenProfile(did) : undefined
    return did && h ? hiddenProfileImage(did, h[slot]) : undefined
  }
  const preview = (slot: Slot) => {
    const p = picked()[slot]
    if (p === null) return undefined
    if (p) return drawFrame(p.img, {aspect: slot === 'avatar' ? AVATAR.aspect : BANNER.aspect, width: slot === 'avatar' ? 240 : 720}, p.frame).path
    return record()?.[slot] ? current(slot) : undefined
  }
  const slotName = (slot: Slot) => (slot === 'avatar' ? 'profile picture' : 'banner')

  const pick = async (slot: Slot, file: File | undefined) => {
    if (!file) return
    setError(undefined)
    const src = URL.createObjectURL(file)
    urls.push(src)
    try {
      const img = await loadImage(src)
      setPicked((p) => ({...p, [slot]: {src, img, frame: {zoom: 1, x: 0.5, y: 0.5}}}))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  /* The blob to keep: a new upload, the one already there, or none. */
  const image = async (slot: Slot): Promise<unknown> => {
    const p = picked()[slot]
    if (p === null) return undefined
    if (!p) return record()?.[slot]
    const framed = drawFrame(p.img, slot === 'avatar' ? AVATAR : BANNER, p.frame)
    const out = await compressImage(
      {alt: '', source: {id: slot, path: framed.path, width: framed.width, height: framed.height, mime: 'image/png'}},
      {maxDimension: slot === 'avatar' ? AVATAR.width : BANNER.width, maxSize: 1_000_000},
    )
    return uploadHiddenProfileImage(out.path, out.mime)
  }

  const reset = () => {
    setEdits({})
    setPicked({})
    setOn(undefined)
  }

  const save = async () => {
    if (busy()) return
    setBusy(true)
    setError(undefined)
    try {
      if (!enabled()) {
        if (record()) await deleteOwnHiddenProfile()
        reset()
        showMessage('Umbrae profile turned off')
      } else {
        const [avatar, banner] = await Promise.all([image('avatar'), image('banner')])
        await saveOwnHiddenProfile({
          displayName: value('displayName'),
          pronouns: value('pronouns'),
          description: value('description'),
          website: value('website'),
          avatar,
          banner,
        })
        reset()
        showMessage('Umbrae profile saved')
      }
      props.onSaved?.()
      focusAfter(`#${id}-switch`)
    } catch (e) {
      if (e instanceof Invalid) setError(e.rule.includes('website') ? 'The website must start with https://' : 'Something there is too long.')
      else setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const dirty = () => on_() !== undefined && on_() !== !!record() ? true : enabled() && (Object.keys(edits()).length > 0 || Object.keys(picked()).length > 0)

  const imageButtons = (slot: Slot) => (
    <span class={`ep-img-btns ep-${slot}-btns`}>
      <input
        ref={(el) => (inputs[slot] = el)}
        class="sr"
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void pick(slot, e.currentTarget.files?.[0] ?? undefined)
          e.currentTarget.value = ''
        }}
      />
      <button id={`${id}-${slot}-change`} type="button" class="ep-img-btn" aria-label={`${preview(slot) ? 'Change' : 'Add'} Umbrae ${slotName(slot)}`} title={`${preview(slot) ? 'Change' : 'Add'} ${slotName(slot)}`} onClick={() => inputs[slot]?.click()}>
        <CameraIcon />
      </button>
      <Show when={preview(slot)}>
        <button
          type="button"
          class="ep-img-btn"
          aria-label={`Remove Umbrae ${slotName(slot)}`}
          title={`Remove ${slotName(slot)}`}
          onClick={() => {
            setPicked((p) => ({...p, [slot]: null}))
            focusAfter(`#${id}-${slot}-change`)
          }}
        >
          <TrashIcon />
        </button>
      </Show>
    </span>
  )

  return (
    <Show
      when={umbraeAccountsNow() !== false}
      fallback={<p class="muted pad">An Umbrae profile needs one more permission from your server: allow it in Settings › Umbrae.</p>}
    >
      <form
        class="ep-umbrae"
        aria-busy={record() === undefined}
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div class="ep-fields">
          <Toggle
            id={`${id}-switch`}
            label="Umbrae profile"
            description="A second profile, kept off the public network. Only the people you choose below see it, on your profile."
            checked={enabled()}
            busy={record() === undefined || busy()}
            onChange={(v) => setOn(v)}
          />
          <Show when={record() === undefined}>
            <p class="muted">Loading…</p>
          </Show>
          <Show when={record() !== undefined && !enabled() && record()}>
            <p class="ep-warn">Your Umbrae profile will be deleted when you save.</p>
          </Show>
        </div>

        <Show when={record() !== undefined && enabled()}>
          <div class="ep-preview">
            <div class="ep-banner">
              <Show when={preview('banner')}>{(src) => <img src={src()} alt="" />}</Show>
              {imageButtons('banner')}
            </div>
            <div class="ep-avatar">
              <Show when={preview('avatar')}>
                {(src) => <img src={src()} alt="" />}
              </Show>
              {imageButtons('avatar')}
            </div>
          </div>
          <Show when={picked().banner}>{(b) => <FrameControls slot="banner" frame={b().frame} onFrame={(frame) => setPicked((all) => ({...all, banner: {...all.banner!, frame}}))} />}</Show>
          <Show when={picked().avatar}>{(a) => <FrameControls slot="avatar" frame={a().frame} onFrame={(frame) => setPicked((all) => ({...all, avatar: {...all.avatar!, frame}}))} />}</Show>

          <div class="ep-fields">
            <For each={FIELDS}>
              {(f) => (
                <div class="ep-field">
                  <div class="ep-label-row">
                    <label for={fieldId(f.key)}>{f.label}</label>
                  </div>
                  <Show
                    when={'multiline' in f && f.multiline}
                    fallback={
                      <input
                        id={fieldId(f.key)}
                        class="input"
                        maxLength={f.max}
                        placeholder={'placeholder' in f ? f.placeholder : undefined}
                        value={value(f.key)}
                        onInput={(e) => setEdits((m) => ({...m, [f.key]: e.currentTarget.value}))}
                        autocomplete="off"
                      />
                    }
                  >
                    <textarea id={fieldId(f.key)} class="input" rows={4} maxLength={f.max} value={value(f.key)} onInput={(e) => setEdits((m) => ({...m, [f.key]: e.currentTarget.value}))} />
                  </Show>
                </div>
              )}
            </For>

            <Choice
              legend="Who can see it"
              name={`${id}-scope`}
              value="followers"
              stacked
              description="Followers you approve in Settings › Umbrae."
              options={SCOPES.map((x) => ({value: x.value, label: x.label}))}
              onChange={() => {}}
            />
          </div>
        </Show>

        <Show when={error()}>
          <p class="ep-error" role="alert">
            {error()}
          </p>
        </Show>
        <div class="dialog-actions pad">
          <Show when={dirty()}>
            <button type="button" class="btn" onClick={() => (reset(), focusAfter(`#${id}-switch`))}>
              Undo changes
            </button>
          </Show>
          <button type="submit" class="btn primary" aria-disabled={busy() || !dirty() || record() === undefined} aria-busy={busy()} onClick={(e) => (busy() || !dirty()) && e.preventDefault()}>
            {busy() ? 'Saving…' : 'Save Umbrae profile'}
          </button>
        </div>
      </form>
    </Show>
  )
}
