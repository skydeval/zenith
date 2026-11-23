import {createMemo, createResource, createSignal, createUniqueId, For, Index, onCleanup, onMount, Show} from 'solid-js'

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
import {setScreenTitle} from '../state/titles'
import {useScrollRoot} from '../state/scroll-root'
import {Avatar} from './Avatar'
import {ArrowDownIcon, ArrowUpIcon, CameraIcon, CloseIcon, TrashIcon} from './Icons'

/*
 * Edit profile, but as a page in the profile's own
 * place (its column, or the page): a live preview of the banner and picture
 * with their own change and remove buttons (a new image is framed right in
 * the preview), display name, description, pronouns (Horizon's sets, with
 * Bluesky's short field kept in step) and descriptions of the two images.
 * Leaving with changes asks first, in the page itself.
 */
const MAX_DISPLAY_NAME = 64
const MAX_DESCRIPTION = 256
const MAX_ALT = 2000

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : undefined
const graphemes = (s: string) => (segmenter ? [...segmenter.segment(s)].length : [...s].length)

type Slot = 'avatar' | 'banner'
type Picked = {src: string; img: HTMLImageElement; frame: Frame}

/* Framing a new image: sliders under the preview, which shows the result as they move. */
function FrameControls(props: {slot: Slot; frame: Frame; onFrame: (f: Frame) => void}) {
  const slider = (key: keyof Frame, label: string, min: number, max: number, step: number) => (
    <label class="ep-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={props.frame[key]} onInput={(e) => props.onFrame({...props.frame, [key]: Number(e.currentTarget.value)})} />
      <output>{key === 'zoom' ? `${props.frame.zoom.toFixed(1)}×` : `${Math.round(props.frame[key] * 100)}%`}</output>
    </label>
  )
  return (
    <fieldset class="ep-frame">
      <legend>Frame the new {props.slot === 'avatar' ? 'profile picture' : 'banner'}</legend>
      {slider('zoom', 'Zoom', 1, 4, 0.1)}
      {slider('x', 'Left to right', 0, 1, 0.01)}
      {slider('y', 'Top to bottom', 0, 1, 0.01)}
    </fieldset>
  )
}

export function EditProfile(props: {profile: ProfileDetailed; onClose: () => void; onSaved: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const id = createUniqueId()
  const scroll = useScrollRoot()
  onMount(() => {
    scroll.scrollTo(0)
    setScreenTitle('Edit profile')
  })
  const [start] = createResource(() => loadEditStart({did: c.did, pdsClient: c.pdsClient, appviewClient: c.appviewClient, queryClient: c.queryClient}))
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
  const [confirmLeave, setConfirmLeave] = createSignal(false)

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
  const inputs: Partial<Record<Slot, HTMLInputElement>> = {}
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
  /* What the preview shows: the new image as framed now, the current one, or nothing. */
  const previews = createMemo(() => {
    const out: Partial<Record<Slot, string>> = {}
    for (const slot of ['avatar', 'banner'] as Slot[]) {
      const p = picked()[slot]
      if (p === null) continue
      out[slot] = p ? drawFrame(p.img, {aspect: slot === 'avatar' ? AVATAR.aspect : BANNER.aspect, width: slot === 'avatar' ? 240 : 720}, p.frame).path : props.profile[slot]
    }
    return out
  })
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

  const leave = () => {
    if (dirty() && !saving()) {
      setConfirmLeave(true)
      scroll.scrollTo(0)
    } else props.onClose()
  }

  const slotName = (slot: Slot) => (slot === 'avatar' ? 'profile picture' : 'banner')
  /* The change and remove buttons drawn on an image. */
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
      <button type="button" class="ep-img-btn" aria-label={`${previews()[slot] ? 'Change' : 'Add'} ${slotName(slot)}`} title={`${previews()[slot] ? 'Change' : 'Add'} ${slotName(slot)}`} onClick={() => inputs[slot]?.click()}>
        <CameraIcon />
      </button>
      <Show when={previews()[slot]}>
        <button type="button" class="ep-img-btn" aria-label={`Remove ${slotName(slot)}`} title={`Remove ${slotName(slot)}`} onClick={() => setPicked((p) => ({...p, [slot]: null}))}>
          <TrashIcon />
        </button>
      </Show>
      <Show when={picked()[slot] !== undefined}>
        <button
          type="button"
          class="ep-img-btn"
          aria-label={`Undo the ${slotName(slot)} change`}
          title="Undo"
          onClick={() =>
            setPicked((p) => {
              const next = {...p}
              delete next[slot]
              return next
            })
          }
        >
          <span aria-hidden="true">↺</span>
        </button>
      </Show>
    </span>
  )

  const counter = (n: number, max: number, cid: string) => (
    <span id={cid} class="ep-count" classList={{over: n > max}}>
      {n}/{max}
    </span>
  )

  /* Presets not already in a set, offered as one-tap chips. */
  const unusedPresets = () => {
    const used = new Set(shownRows().map((r) => r.text.trim().toLowerCase()))
    return PRONOUN_PRESETS.filter((p) => !used.has(p))
  }
  const addSet = (text = '') => {
    const rowsNow = shownRows().filter((r) => r.text.trim())
    setRows([...rowsNow, newRow(text)])
    if (!text) queueMicrotask(() => document.getElementById(`${id}-p-${rowsNow.length}`)?.focus())
  }
  const roomForMore = () => setsFromRows(shownRows()).length < ACCOUNT_PRONOUN_LIMITS.sets

  return (
    <form
      class="edit-page"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !confirmLeave()) {
          e.preventDefault()
          leave()
        }
      }}
    >
      <div class="ep-bar">
        <button type="button" class="ep-bar-btn" aria-label="Cancel editing" title="Cancel" onClick={leave}>
          <CloseIcon />
        </button>
        <h1 id={`${id}-title`}>Edit profile</h1>
        <button type="submit" class="btn primary" disabled={!canSave()} aria-busy={saving()}>
          {saving() ? 'Saving…' : 'Save'}
        </button>
      </div>

      <Show when={confirmLeave()}>
        <div class="ep-confirm" role="alertdialog" aria-labelledby={`${id}-leave`}>
          <span id={`${id}-leave`}>Discard your changes?</span>
          <button type="button" class="btn" ref={(el) => queueMicrotask(() => el.focus())} onClick={() => setConfirmLeave(false)}>
            Keep editing
          </button>
          <button type="button" class="btn danger" onClick={props.onClose}>
            Discard
          </button>
        </div>
      </Show>

      <Show when={error()}>
        <p class="ep-error" role="alert">
          {error()}
        </p>
      </Show>

      {/* The profile's head as it will look. */}
      <div class="ep-preview">
        <div class="ep-banner">
          <Show when={previews().banner}>{(src) => <img src={src()} alt="" />}</Show>
          {imageButtons('banner')}
        </div>
        <div class="ep-avatar">
          <Show when={previews().avatar} fallback={<Avatar profile={{...props.profile, avatar: undefined}} size={88} noCard />}>
            {(src) => <img src={src()} alt="" />}
          </Show>
          {imageButtons('avatar')}
        </div>
      </div>
      <Show when={picked().banner}>{(p) => <FrameControls slot="banner" frame={p().frame} onFrame={(frame) => setPicked((all) => ({...all, banner: {...p(), frame}}))} />}</Show>
      <Show when={picked().avatar}>{(p) => <FrameControls slot="avatar" frame={p().frame} onFrame={(frame) => setPicked((all) => ({...all, avatar: {...p(), frame}}))} />}</Show>

      <div class="ep-fields">
        <div class="ep-field">
          <div class="ep-label-row">
            <label for={`${id}-name`}>Display name</label>
            {counter(graphemes(name()), MAX_DISPLAY_NAME, `${id}-name-count`)}
          </div>
          <input
            id={`${id}-name`}
            class="input"
            value={name()}
            placeholder="e.g. Alice Lastname"
            aria-invalid={nameLong()}
            aria-describedby={`${id}-name-count`}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </div>
        <div class="ep-field">
          <div class="ep-label-row">
            <label for={`${id}-bio`}>Description</label>
            {counter(graphemes(bio()), MAX_DESCRIPTION, `${id}-bio-count`)}
          </div>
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
        </div>

        <fieldset class="ep-section">
          <legend>Pronouns</legend>
          <Show when={!start.loading} fallback={<p class="muted">Loading your pronouns…</p>}>
            <Show when={pronounsRead()} fallback={<p class="muted">Your pronouns couldn’t be loaded, so they can’t be changed right now.</p>}>
              <p class="ep-help">Each set is one way to refer to you, like she/her. Put the one you'd like used most first.</p>
              <ol class="ep-sets">
                <Index each={shownRows()}>
                  {(row, i) => {
                    const problem = () => rowProblem(row(), ACCOUNT_PRONOUN_LIMITS)
                    return (
                      <li class="ep-set">
                        <label class="sr" for={`${id}-p-${i}`}>
                          Pronoun set {i + 1}
                        </label>
                        <input
                          id={`${id}-p-${i}`}
                          class="input"
                          value={row().text}
                          placeholder="e.g. she/her"
                          list={`${id}-presets`}
                          aria-invalid={!!problem()}
                          aria-describedby={problem() ? `${id}-p-${i}-err` : undefined}
                          onInput={(e) => setRows(shownRows().map((r, k) => (k === i ? editRow(r, e.currentTarget.value) : r)))}
                        />
                        <button type="button" class="ep-icon-btn" disabled={i === 0} onClick={() => setRows(moveRow(shownRows(), i, -1))} aria-label={`Move set ${i + 1} up`} title="Move up">
                          <ArrowUpIcon />
                        </button>
                        <button
                          type="button"
                          class="ep-icon-btn"
                          disabled={i === shownRows().length - 1}
                          onClick={() => setRows(moveRow(shownRows(), i, 1))}
                          aria-label={`Move set ${i + 1} down`}
                          title="Move down"
                        >
                          <ArrowDownIcon />
                        </button>
                        <button type="button" class="ep-icon-btn" onClick={() => setRows(shownRows().filter((_, k) => k !== i))} aria-label={`Remove set ${i + 1}`} title="Remove">
                          <TrashIcon />
                        </button>
                        <Show when={problem()}>
                          {(p) => (
                            <span id={`${id}-p-${i}-err`} class="ep-row-error">
                              {p().kind === 'tooManyForms' ? `At most ${ACCOUNT_PRONOUN_LIMITS.forms} forms in a set.` : `“${(p() as {form: string}).form}” is too long.`}
                            </span>
                          )}
                        </Show>
                      </li>
                    )
                  }}
                </Index>
              </ol>
              <datalist id={`${id}-presets`}>
                <For each={PRONOUN_PRESETS}>{(p) => <option value={p} />}</For>
              </datalist>
              <Show when={roomForMore()}>
                <div class="ep-chips" role="group" aria-label="Add a common set">
                  <For each={unusedPresets()}>
                    {(p) => (
                      <button type="button" class="ep-chip" onClick={() => addSet(p)}>
                        <span aria-hidden="true">+ </span>
                        {p}
                      </button>
                    )}
                  </For>
                  <button type="button" class="ep-chip ep-chip-own" onClick={() => addSet()}>
                    <span aria-hidden="true">+ </span>Your own…
                  </button>
                </div>
              </Show>
              <Show when={setsFromRows(shownRows()).length > 1}>
                <div
                  class="ep-seg"
                  role="radiogroup"
                  aria-label="On your profile and posts, show"
                  onKeyDown={(e) => {
                    /* Arrow keys move between the two choices, as radio buttons do. */
                    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
                    e.preventDefault()
                    const next: DisplayMode = shownMode() === 'all' ? 'firstOnly' : 'all'
                    setMode(next)
                    queueMicrotask(() => e.currentTarget.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
                  }}
                >
                  <span class="ep-seg-label" aria-hidden="true">
                    Show
                  </span>
                  <For each={[{value: 'all' as DisplayMode, label: 'All sets'}, {value: 'firstOnly' as DisplayMode, label: 'First set only'}]}>
                    {(o) => (
                      <button type="button" role="radio" aria-checked={shownMode() === o.value} tabIndex={shownMode() === o.value ? 0 : -1} class="ep-seg-opt" onClick={() => setMode(o.value)}>
                        {o.label}
                      </button>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </Show>
        </fieldset>

        <Show when={altRead() && (previews().avatar || previews().banner)}>
          <fieldset class="ep-section">
            <legend>Image descriptions</legend>
            <p class="ep-help">For people who use screen readers or can't see the images.</p>
            <For each={(['avatar', 'banner'] as Slot[]).filter((s) => previews()[s])}>
              {(slot) => (
                <div class="ep-field">
                  <div class="ep-label-row">
                    <label for={`${id}-${slot}-alt`}>{slot === 'avatar' ? 'Profile picture' : 'Banner'}</label>
                    <Show when={altText(slot).length > MAX_ALT * 0.8}>{counter(altText(slot).length, MAX_ALT, `${id}-${slot}-alt-count`)}</Show>
                  </div>
                  <textarea
                    id={`${id}-${slot}-alt`}
                    class="input"
                    rows={2}
                    value={altText(slot)}
                    placeholder={`Describe the ${slotName(slot)}`}
                    aria-invalid={altText(slot).length > MAX_ALT}
                    onInput={(e) => setAltEdit((a) => ({...a, [slot]: e.currentTarget.value}))}
                  />
                </div>
              )}
            </For>
          </fieldset>
        </Show>
      </div>
    </form>
  )
}
