import {createResource, createSignal, createUniqueId, For, Index, onCleanup, Show} from 'solid-js'

import {
  ACCOUNT_PRONOUN_LIMITS,
  editRow,
  moveRow,
  newRow,
  PRONOUN_PRESETS,
  type PronounRow,
  rowProblem,
  rowsFromSets,
  rowsValid,
  sameSets,
  setsFromRows,
} from '#/horizon/identity/edit/pronoun-rows'
import {blueskyPronouns} from '#/horizon/identity/format'
import {type DisplayMode} from '#/horizon/identity/parse'
import {altForImage} from '#/horizon/profile-alt/parse'

import {compressImage} from '../../shims/gallery'
import {AVATAR, BANNER, drawFrame, type Frame, loadImage} from '../lib/crop'
import {loadEditStart, saveProfileEdit, type NewImage} from '../horizon/profile-edit'
import {useApp} from '../state/api-context'
import type {ProfileDetailed} from '../types'
import {Dialog} from './Dialog'
import {Choice} from './settings'

/*
 * Edit profile: banner and avatar (pick, frame,
 * remove), display name, description, pronouns (Horizon's sets, with
 * Bluesky's short field kept in step) and descriptions of the two images.
 * The Plurality tab joins with the identity screens.
 */
const MAX_DISPLAY_NAME = 64
const MAX_DESCRIPTION = 256
const MAX_ALT = 2000

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : undefined
const graphemes = (s: string) => (segmenter ? [...segmenter.segment(s)].length : [...s].length)

type Slot = 'avatar' | 'banner'
type Picked = {src: string; img: HTMLImageElement; frame: Frame}

function FramePicker(props: {slot: Slot; picked: Picked; onFrame: (f: Frame) => void}) {
  let canvas: HTMLCanvasElement | undefined
  const shape = () => (props.slot === 'avatar' ? AVATAR : BANNER)
  const redraw = () => {
    if (!canvas) return
    const preview = drawFrame(props.picked.img, {aspect: shape().aspect, width: props.slot === 'avatar' ? 160 : 480}, props.picked.frame)
    const ctx = canvas.getContext('2d')
    const tmp = new Image()
    tmp.onload = () => {
      canvas!.width = preview.width
      canvas!.height = preview.height
      ctx?.drawImage(tmp, 0, 0)
    }
    tmp.src = preview.path
  }
  const slider = (key: keyof Frame, label: string, min: number, max: number, step: number) => (
    <label class="rgb-slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={props.picked.frame[key]}
        onInput={(e) => {
          props.onFrame({...props.picked.frame, [key]: Number(e.currentTarget.value)})
          queueMicrotask(redraw)
        }}
      />
      <output>{key === 'zoom' ? `${props.picked.frame.zoom.toFixed(1)}×` : `${Math.round(props.picked.frame[key] * 100)}%`}</output>
    </label>
  )
  queueMicrotask(redraw)
  return (
    <fieldset class="frame-picker">
      <legend>Frame the {props.slot === 'avatar' ? 'profile picture' : 'banner'}</legend>
      <canvas ref={canvas} class={`frame-preview ${props.slot}`} role="img" aria-label={`Preview of the new ${props.slot === 'avatar' ? 'profile picture' : 'banner'}`} />
      {slider('zoom', 'Zoom', 1, 4, 0.1)}
      {slider('x', 'Left to right', 0, 1, 0.01)}
      {slider('y', 'Top to bottom', 0, 1, 0.01)}
    </fieldset>
  )
}

export function EditProfile(props: {profile: ProfileDetailed; open: boolean; onClose: () => void; onSaved: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const id = createUniqueId()
  const [start] = createResource(
    () => (props.open ? true : undefined),
    () => loadEditStart({did: c.did, pdsClient: c.pdsClient, appviewClient: c.appviewClient, queryClient: c.queryClient}),
  )
  const st = () => (start.error ? undefined : start())
  const pronounsRead = () => {
    const p = st()?.pronouns
    return p && p !== 'error' ? p : undefined
  }
  const altRead = () => {
    const a = st()?.alt
    return a && a !== 'error' ? a : undefined
  }
  const record = () => {
    const r = pronounsRead()
    return r?.kind === 'record' ? r.value : undefined
  }

  const [name, setName] = createSignal(props.profile.displayName ?? '')
  const [bio, setBio] = createSignal(props.profile.description ?? '')
  const [rows, setRows] = createSignal<PronounRow[]>()
  const [mode, setMode] = createSignal<DisplayMode>()
  const [picked, setPicked] = createSignal<Partial<Record<Slot, Picked | null>>>({})
  const [altEdit, setAltEdit] = createSignal<Partial<Record<Slot, string>>>({})
  const [error, setError] = createSignal<string>()
  const [saving, setSaving] = createSignal(false)
  const [confirmDiscard, setConfirmDiscard] = createSignal(false)

  const baseRows = () => rowsFromSets(record()?.sets ?? [])
  const shownRows = () => rows() ?? baseRows()
  const shownMode = () => mode() ?? record()?.displayMode ?? 'all'
  const pronounsDirty = () => {
    if (!pronounsRead() || (rows() === undefined && mode() === undefined)) return false
    const sets = setsFromRows(shownRows())
    const rec = record()
    return rec ? !sameSets(sets, rec.sets) || shownMode() !== (rec.displayMode ?? 'all') : sets.length > 0
  }
  const altInitial = (slot: Slot) => (picked()[slot] !== undefined ? '' : (altForImage(altRead()?.record, slot, props.profile[slot]) ?? ''))
  const altText = (slot: Slot) => altEdit()[slot] ?? altInitial(slot)
  const altDirty = () => !!altRead() && (['avatar', 'banner'] as Slot[]).some((s) => altText(s).trim() !== (altForImage(altRead()?.record, s, props.profile[s]) ?? ''))

  const dirty = () =>
    name() !== (props.profile.displayName ?? '') ||
    bio() !== (props.profile.description ?? '') ||
    Object.keys(picked()).length > 0 ||
    pronounsDirty() ||
    altDirty()
  const nameLong = () => graphemes(name()) > MAX_DISPLAY_NAME
  const bioLong = () => graphemes(bio()) > MAX_DESCRIPTION
  const pronounsBad = () => !rowsValid(shownRows(), ACCOUNT_PRONOUN_LIMITS)
  const altLong = () => (['avatar', 'banner'] as Slot[]).some((s) => altText(s).length > MAX_ALT)
  const canSave = () => dirty() && !nameLong() && !bioLong() && !pronounsBad() && !altLong() && !saving()

  const urls: string[] = []
  onCleanup(() => urls.forEach((u) => URL.revokeObjectURL(u)))
  const pick = async (slot: Slot, file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image.')
      return
    }
    setError(undefined)
    const src = URL.createObjectURL(file)
    urls.push(src)
    try {
      const img = await loadImage(src)
      setPicked((p) => ({...p, [slot]: {src, img, frame: {zoom: 1, x: 0.5, y: 0.5}}}))
      setAltEdit((a) => ({...a, [slot]: undefined}))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const prepare = async (slot: Slot): Promise<NewImage> => {
    const p = picked()[slot]
    if (p === undefined) return undefined
    if (p === null) return null
    const framed = drawFrame(p.img, slot === 'avatar' ? AVATAR : BANNER, p.frame)
    const out = await compressImage(
      {alt: '', source: {id: slot, path: framed.path, width: framed.width, height: framed.height, mime: 'image/png'}},
      {maxDimension: slot === 'avatar' ? AVATAR.width : BANNER.width, maxSize: 1_000_000},
    )
    return {path: out.path, mime: out.mime}
  }

  const save = async () => {
    if (!canSave()) return
    setSaving(true)
    setError(undefined)
    try {
      const sets = setsFromRows(shownRows())
      await saveProfileEdit(
        {did: c.did, pdsClient: c.pdsClient, appviewClient: c.appviewClient, queryClient: c.queryClient},
        {avatar: props.profile.avatar, banner: props.profile.banner},
        {
          displayName: name(),
          description: bio(),
          avatar: await prepare('avatar'),
          banner: await prepare('banner'),
          pronouns: pronounsDirty()
            ? {previous: pronounsRead()!, sets, displayMode: shownMode(), blueskyField: blueskyPronouns(sets.map((s) => s.forms), shownMode()) ?? ''}
            : undefined,
          alt: altDirty() ? {previous: altRead()!, avatar: altText('avatar'), banner: altText('banner')} : undefined,
        },
      )
      props.onSaved()
      props.onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const close = () => {
    if (dirty() && !saving()) setConfirmDiscard(true)
    else props.onClose()
  }

  const imageField = (slot: Slot, label: string) => {
    const current = () => {
      const p = picked()[slot]
      if (p === null) return undefined
      return p?.src ?? props.profile[slot]
    }
    return (
      <fieldset class="setting-choice edit-image">
        <legend>{label}</legend>
        <Show when={current()} fallback={<p class="muted">No {slot === 'avatar' ? 'profile picture' : 'banner'}</p>}>
          {(src) => <img class={`edit-${slot}`} src={src()} alt="" />}
        </Show>
        <div class="form-actions">
          <label class="btn">
            {current() ? 'Change' : 'Upload'}
            <span class="sr"> {label.toLowerCase()}</span>
            <input class="sr" type="file" accept="image/*" onChange={(e) => void pick(slot, e.currentTarget.files?.[0] ?? undefined)} />
          </label>
          <Show when={current()}>
            <button type="button" class="btn" onClick={() => setPicked((p) => ({...p, [slot]: null}))}>
              Remove<span class="sr"> {label.toLowerCase()}</span>
            </button>
          </Show>
        </div>
        <Show when={picked()[slot]}>
          {(p) => <FramePicker slot={slot} picked={p()} onFrame={(frame) => setPicked((all) => ({...all, [slot]: {...p(), frame}}))} />}
        </Show>
        <Show when={current() && altRead()}>
          <label for={`${id}-${slot}-alt`} class="field-label">
            Describe the {slot === 'avatar' ? 'profile picture' : 'banner'}
          </label>
          <textarea
            id={`${id}-${slot}-alt`}
            class="input"
            rows={2}
            value={altText(slot)}
            aria-invalid={altText(slot).length > MAX_ALT}
            onInput={(e) => setAltEdit((a) => ({...a, [slot]: e.currentTarget.value}))}
          />
        </Show>
      </fieldset>
    )
  }

  return (
    <>
      <Dialog open={props.open} onClose={close} title="Edit profile">
        <form
          class="dialog-form edit-profile"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {imageField('banner', 'Banner')}
          {imageField('avatar', 'Profile picture')}
          <label for={`${id}-name`} class="field-label">
            Display name
          </label>
          <input
            id={`${id}-name`}
            class="input"
            value={name()}
            placeholder="e.g. Alice Lastname"
            aria-invalid={nameLong()}
            aria-describedby={`${id}-name-count`}
            onInput={(e) => setName(e.currentTarget.value)}
          />
          <span id={`${id}-name-count`} class="muted setting-desc" classList={{'setting-error-inline': nameLong()}}>
            {graphemes(name())}/{MAX_DISPLAY_NAME}
          </span>
          <label for={`${id}-bio`} class="field-label">
            Description
          </label>
          <textarea
            id={`${id}-bio`}
            class="input"
            rows={4}
            value={bio()}
            placeholder="Tell us a bit about yourself"
            aria-invalid={bioLong()}
            aria-describedby={`${id}-bio-count`}
            onInput={(e) => setBio(e.currentTarget.value)}
          />
          <span id={`${id}-bio-count`} class="muted setting-desc" classList={{'setting-error-inline': bioLong()}}>
            {graphemes(bio())}/{MAX_DESCRIPTION}
          </span>

          <fieldset class="setting-choice">
            <legend>Pronouns</legend>
            <Show when={!start.loading} fallback={<p class="muted">Loading your pronouns…</p>}>
              <Show when={pronounsRead()} fallback={<p class="muted">Your pronouns couldn’t be loaded.</p>}>
                <ul class="pronoun-rows">
                  <Index each={shownRows()}>
                    {(row, i) => {
                      const problem = () => rowProblem(row(), ACCOUNT_PRONOUN_LIMITS)
                      return (
                        <li class="pronoun-row">
                          <label class="sr" for={`${id}-p-${i}`}>
                            Pronoun set {i + 1}
                          </label>
                          <input
                            id={`${id}-p-${i}`}
                            class="input"
                            value={row().text}
                            placeholder="she/her"
                            list={`${id}-presets`}
                            aria-invalid={!!problem()}
                            onInput={(e) => setRows(shownRows().map((r, k) => (k === i ? editRow(r, e.currentTarget.value) : r)))}
                          />
                          <button type="button" class="btn" disabled={i === 0} onClick={() => setRows(moveRow(shownRows(), i, -1))} aria-label={`Move set ${i + 1} up`}>
                            ↑
                          </button>
                          <button type="button" class="btn" onClick={() => setRows(shownRows().filter((_, k) => k !== i))} aria-label={`Remove set ${i + 1}`}>
                            Remove
                          </button>
                          <Show when={problem()}>
                            {(p) => (
                              <span class="setting-error-inline">
                                {p().kind === 'tooManyForms'
                                  ? `At most ${ACCOUNT_PRONOUN_LIMITS.forms} forms in a set.`
                                  : `“${(p() as {form: string}).form}” is too long.`}
                              </span>
                            )}
                          </Show>
                        </li>
                      )
                    }}
                  </Index>
                </ul>
                <datalist id={`${id}-presets`}>
                  <For each={PRONOUN_PRESETS}>{(p) => <option value={p} />}</For>
                </datalist>
                <Show when={setsFromRows(shownRows()).length < ACCOUNT_PRONOUN_LIMITS.sets}>
                  <button type="button" class="btn" onClick={() => setRows([...shownRows(), newRow()])}>
                    Add pronouns
                  </button>
                </Show>
                <Show when={setsFromRows(shownRows()).length > 1}>
                  <Choice
                    legend="Show"
                    name={`${id}-pmode`}
                    value={shownMode()}
                    options={[
                      {value: 'all', label: 'All sets'},
                      {value: 'firstOnly', label: 'First set only'},
                    ]}
                    onChange={setMode}
                  />
                </Show>
              </Show>
            </Show>
          </fieldset>

          <Show when={error()}>
            <p class="setting-error-inline" role="alert">
              {error()}
            </p>
          </Show>
          <div class="dialog-actions">
            <button type="button" class="btn" onClick={close}>
              Cancel
            </button>
            <button type="submit" class="btn primary" disabled={!canSave()} aria-busy={saving()}>
              {saving() ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Dialog>
      <Dialog open={confirmDiscard()} onClose={() => setConfirmDiscard(false)} title="Discard changes?" description="Are you sure you want to discard your changes?">
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setConfirmDiscard(false)}>
            Keep editing
          </button>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              setConfirmDiscard(false)
              props.onClose()
            }}
          >
            Discard
          </button>
        </div>
      </Dialog>
    </>
  )
}
