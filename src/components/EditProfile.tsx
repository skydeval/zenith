import {type BeforeLeaveEventArgs, useBeforeLeave} from '@solidjs/router'
import {createMemo, createResource, createSignal, createUniqueId, For, type JSX, onCleanup, onMount, Show} from 'solid-js'

import {
  ACCOUNT_PRONOUN_LIMITS,
  type PronounRow,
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
import {focusAfter} from '../lib/focus'
import {useScrollRoot} from '../state/scroll-root'
import {Avatar} from './Avatar'
import {CameraIcon, CloseIcon, TrashIcon} from './Icons'
import {FrameStage, LiveHead} from './FrameStage'
import {PluralityEditor} from './PluralityEditor'
import {UmbraeProfileEditor} from './UmbraeProfileEditor'
import {umbraeAvailable} from '../horizon/umbrae'
import {PronounSets} from './PronounSets'
import {ProfileLinksEditor} from './ProfileLinksEditor'
import {sameProfileLinks} from '#/features/profileLinks/record'
import {type ProfileLink} from '#/features/profileLinks/types'
import {readOwnLinks} from '../horizon/profile-links'

/*
 * Edit profile, as a page in the profile's own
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
export function FrameControls(props: {slot: Slot; frame: Frame; onFrame: (f: Frame) => void; label?: string}) {
  /* The value as it's drawn beside the slider, and said the same way ("50%", "1.5×"). */
  const shown = (key: keyof Frame) => (key === 'zoom' ? `${props.frame.zoom.toFixed(1)}×` : `${Math.round(props.frame[key] * 100)}%`)
  const slider = (key: keyof Frame, label: string, min: number, max: number, step: number) => (
    <label class="ep-slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={props.frame[key]}
        aria-valuetext={shown(key)}
        onInput={(e) => props.onFrame({...props.frame, [key]: Number(e.currentTarget.value)})}
      />
      <output aria-hidden="true">{shown(key)}</output>
    </label>
  )
  return (
    <fieldset class="ep-frame">
      <legend>Frame the new {props.label ?? (props.slot === 'avatar' ? 'profile picture' : 'banner')}</legend>
      {slider('zoom', 'Zoom', 1, 4, 0.1)}
      {slider('x', 'Left to right', 0, 1, 0.01)}
      {slider('y', 'Top to bottom', 0, 1, 0.01)}
    </fieldset>
  )
}

/** `guardRoute`: the page is the route's own (not a column under the app's router), so leaving the route leaves it. */
export function EditProfile(props: {profile: ProfileDetailed; start?: 'profile' | 'plurality' | 'front' | 'umbrae'; guardRoute?: boolean; onClose: () => void; onSaved: () => void}) {
  type Tab = 'profile' | 'plurality' | 'umbrae'
  const [tab, setTab] = createSignal<Tab>(props.start === 'profile' || !props.start ? 'profile' : props.start === 'umbrae' ? 'umbrae' : 'plurality')
  /* Umbrae's tab, once opened, stays in place so nothing typed there is lost. */
  const tabs = (): Tab[] => ['profile', 'plurality', ...(umbraeAvailable() ? (['umbrae'] as const) : [])]
  const [umbraeOpened, setUmbraeOpened] = createSignal(false)
  const TAB_LABEL: Record<Tab, string> = {profile: 'Profile', plurality: 'Plurality', umbrae: 'Umbrae'}
  const {bridge} = useApp()
  const c = bridge.clients
  const id = createUniqueId()
  const scroll = useScrollRoot()
  let heading: HTMLHeadingElement | undefined
  onMount(() => {
    scroll.scrollTo(0)
    setScreenTitle('Edit profile')
    /* The page took the place of the button that opened it: focus its heading (WCAG 2.4.3). */
    focusAfter(() => heading)
  })
  const [start, {refetch: refetchStart}] = createResource(() => loadEditStart({did: c.did, pdsClient: c.pdsClient, appviewClient: c.appviewClient, queryClient: c.queryClient}))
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
  /* With no pronouns record, Bluesky's short field shows; this writes an empty record so nothing does. */
  const [showNone, setShowNone] = createSignal(false)
  const shortField = () => (props.profile as {pronouns?: string}).pronouns?.trim()

  const baseRows = () => rowsFromSets(record()?.sets ?? [])
  const shownRows = () => rows() ?? baseRows()
  const shownMode = () => mode() ?? record()?.displayMode ?? 'all'
  const pronounsDirty = () => {
    if (!pronounsRead() || (rows() === undefined && mode() === undefined)) return false
    const sets = setsFromRows(shownRows())
    const rec = record()
    return rec ? !sameSets(sets, rec.sets) || shownMode() !== (rec.displayMode ?? 'all') : sets.length > 0
  }
  const pronounsChanged = () => pronounsDirty() || (showNone() && pronounsRead()?.kind === 'none' && !setsFromRows(shownRows()).length)
  const altInitial = (slot: Slot) => (picked()[slot] !== undefined ? '' : (altForImage(altRead()?.record, slot, props.profile[slot]) ?? ''))
  const altText = (slot: Slot) => altEdit()[slot] ?? altInitial(slot)
  const altDirty = () => !!altRead() && (['avatar', 'banner'] as Slot[]).some((s) => altText(s).trim() !== (altForImage(altRead()?.record, s, props.profile[s]) ?? ''))

  /* The links: read from the repo (saving one back needs its icon); `links` is the edited list, once touched. */
  const [ownLinks] = createResource(() => readOwnLinks(c.pdsClient, c.did))
  const [links, setLinks] = createSignal<ProfileLink[]>()
  const shownLinks = () => links() ?? (ownLinks.error ? [] : (ownLinks() ?? []))
  const linksDirty = () => !!links() && !ownLinks.error && !!ownLinks() && !sameProfileLinks(links()!, ownLinks()!)

  const dirty = () =>
    linksDirty() ||
    name() !== (props.profile.displayName ?? '') ||
    bio() !== (props.profile.description ?? '') ||
    Object.keys(picked()).length > 0 ||
    pronounsChanged() ||
    altDirty()
  const nameLong = () => graphemes(name()) > MAX_DISPLAY_NAME
  const bioLong = () => graphemes(bio()) > MAX_DESCRIPTION
  const pronounsBad = () => !rowsValid(shownRows(), ACCOUNT_PRONOUN_LIMITS)
  const altLong = () => (['avatar', 'banner'] as Slot[]).some((s) => altText(s).length > MAX_ALT)
  const canSave = () => dirty() && !nameLong() && !bioLong() && !pronounsBad() && !altLong() && !saving()
  /* Why Save can't be pressed, said with it (WCAG 3.3.1). */
  const saveBlocked = () =>
    saving()
      ? 'Saving.'
      : nameLong()
        ? 'The display name is too long.'
        : bioLong()
          ? 'The description is too long.'
          : altLong()
            ? 'An image description is too long.'
            : pronounsBad()
              ? 'Check your pronoun sets.'
              : !dirty()
                ? 'No changes to save yet.'
                : ''

  const urls: string[] = []
  onCleanup(() => urls.forEach((u) => URL.revokeObjectURL(u)))
  const inputs: Partial<Record<Slot, HTMLInputElement>> = {}
  /* Each image's Change button: where focus goes once Remove or Undo is gone. */
  const changeBtns: Partial<Record<Slot, HTMLButtonElement>> = {}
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
          pronouns: pronounsChanged()
            ? {previous: pronounsRead()!, sets, displayMode: shownMode(), blueskyField: blueskyPronouns(sets.map((s) => s.forms), shownMode()) ?? ''}
            : undefined,
          alt: altDirty() ? {previous: altRead()!, avatar: altText('avatar'), banner: altText('banner')} : undefined,
          links: linksDirty() ? {next: links()!, previous: ownLinks()!} : undefined,
        },
      )
      props.onSaved()
      leaving = true
      props.onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  /* What had focus when leaving was asked, for Keep editing to go back to. */
  let leaveFrom: Element | null = null
  let closeBtn: HTMLButtonElement | undefined
  /* Set once the page is going on purpose (saved or discarded): nothing asks again. */
  let leaving = false
  /* A navigation held back by the question, to carry on with if the changes are discarded. */
  let heldLeave: BeforeLeaveEventArgs | undefined
  const ask = () => {
    leaveFrom = document.activeElement
    setConfirmLeave(true)
    scroll.scrollTo(0)
  }
  const leave = () => {
    if (dirty() && !saving()) ask()
    else {
      leaving = true
      props.onClose()
    }
  }
  const keepEditing = () => {
    heldLeave = undefined
    setConfirmLeave(false)
    const back = leaveFrom
    leaveFrom = null
    focusAfter([back, () => closeBtn])
  }
  const discard = () => {
    leaving = true
    const held = heldLeave
    heldLeave = undefined
    props.onClose()
    held?.retry(true)
  }
  /* Leaving by a link or Back asks the same question, with changes (WCAG 3.3.4-style care). */
  if (props.guardRoute) {
    useBeforeLeave((e) => {
      if (leaving || e.defaultPrevented || !dirty() || saving()) return
      e.preventDefault()
      heldLeave = e
      ask()
    })
  }
  /* Closing or reloading the tab with changes: the browser's own question. */
  const onUnload = (e: BeforeUnloadEvent) => {
    if (leaving || !dirty()) return
    e.preventDefault()
    e.returnValue = ''
  }
  window.addEventListener('beforeunload', onUnload)
  onCleanup(() => window.removeEventListener('beforeunload', onUnload))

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
      <button ref={(el) => (changeBtns[slot] = el)} type="button" class="ep-img-btn" aria-label={`${previews()[slot] ? 'Change' : 'Add'} ${slotName(slot)}`} title={`${previews()[slot] ? 'Change' : 'Add'} ${slotName(slot)}`} onClick={() => inputs[slot]?.click()}>
        <CameraIcon />
      </button>
      <Show when={previews()[slot]}>
        <button type="button" class="ep-img-btn" aria-label={`Remove ${slotName(slot)}`} title={`Remove ${slotName(slot)}`} onClick={() => {
            setPicked((p) => ({...p, [slot]: null}))
            focusAfter(() => changeBtns[slot])
          }}>
          <TrashIcon />
        </button>
      </Show>
      <Show when={picked()[slot] !== undefined}>
        <button
          type="button"
          class="ep-img-btn"
          aria-label={`Undo the ${slotName(slot)} change`}
          title="Undo"
          onClick={() => {
            setPicked((p) => {
              const next = {...p}
              delete next[slot]
              return next
            })
            focusAfter(() => changeBtns[slot])
          }}
        >
          <span aria-hidden="true">↺</span>
        </button>
      </Show>
    </span>
  )

  /* The pronouns readers will see once saved: the sets, or Bluesky's own field while there's no record. */
  const livePronouns = () => {
    if (!pronounsRead()) return shortField()
    const sets = setsFromRows(shownRows())
    if (sets.length) return blueskyPronouns(sets.map((x) => x.forms), shownMode())
    return pronounsRead()?.kind === 'none' && !showNone() ? shortField() : undefined
  }
  /* An image's place in the preview: framed by hand once a new one is picked. */
  const stage = (slot: Slot, img: JSX.Element) => (
    <FrameStage
      slot={slot}
      class={slot === 'avatar' ? 'ep-avatar' : 'ep-banner'}
      label={slot === 'avatar' ? 'New profile picture' : 'New banner'}
      picked={picked()[slot]}
      onFrame={(frame) => setPicked((all) => (all[slot] ? {...all, [slot]: {...all[slot]!, frame}} : all))}
      onFile={(f) => void pick(slot, f)}
      onPick={() => inputs[slot]?.click()}
    >
      {img}
      {imageButtons(slot)}
    </FrameStage>
  )

  /* Drawn as "70/64"; said as "70 of 64 characters, 6 over" (WCAG 3.3.1). */
  const counter = (n: number, max: number, cid: string) => (
    <span id={cid} class="ep-count" classList={{over: n > max}}>
      <span aria-hidden="true">
        {n}/{max}
      </span>
      <span class="sr">
        {n} of {max} characters{n > max ? `, ${n - max} over` : ''}
      </span>
    </span>
  )


  const tabKeys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const all = tabs()
    const next = all[(all.indexOf(tab()) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]!
    setTab(next)
    document.getElementById(`${id}-tab-${next}`)?.focus()
  }
  return (
    <div
      class="edit-page"
      role="region"
      aria-labelledby={`${id}-title`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.preventDefault()
        /* Escape at the question means Keep editing. */
        if (confirmLeave()) keepEditing()
        else leave()
      }}
    >
      <div class="ep-bar">
        <button ref={closeBtn} type="button" class="ep-bar-btn" aria-label={tab() === 'profile' ? 'Cancel editing' : 'Done'} title={tab() === 'profile' ? 'Cancel' : 'Done'} onClick={leave}>
          <CloseIcon />
        </button>
        <h1 id={`${id}-title`} ref={heading} tabIndex={-1}>
          Edit profile
        </h1>
        {/* The profile's own Save; the Plurality tab's parts save on their own. */}
        <Show when={tab() === 'profile'}>
          <button
            type="submit"
            form={`${id}-panel-profile`}
            class="btn primary"
            aria-disabled={!canSave()}
            aria-busy={saving()}
            aria-describedby={saveBlocked() ? `${id}-save-why` : undefined}
          >
            {saving() ? 'Saving…' : 'Save'}
          </button>
          <span id={`${id}-save-why`} class="sr">
            {saveBlocked()}
          </span>
        </Show>
      </div>
      <div class="ep-tabs" role="tablist" aria-label="Edit profile sections">
        <For each={tabs()}>
          {(t) => (
            <button
              type="button"
              role="tab"
              id={`${id}-tab-${t}`}
              class="ep-tab"
              aria-selected={tab() === t}
              aria-controls={`${id}-panel-${t}`}
              tabIndex={tab() === t ? 0 : -1}
              onClick={() => setTab(t)}
              onKeyDown={tabKeys}
            >
              {TAB_LABEL[t]}
            </button>
          )}
        </For>
      </div>

      <Show when={confirmLeave()}>
        <div class="ep-confirm" role="alertdialog" aria-labelledby={`${id}-leave`}>
          <span id={`${id}-leave`}>Discard your changes?</span>
          <button
            type="button"
            class="btn"
            ref={(el) => queueMicrotask(() => el.focus())}
            onClick={keepEditing}
          >
            Keep editing
          </button>
          <button type="button" class="btn danger" onClick={discard}>
            Discard
          </button>
        </div>
      </Show>

      <Show when={tab() === 'plurality'}>
        <div id={`${id}-panel-plurality`} role="tabpanel" aria-labelledby={`${id}-tab-plurality`}>
          <PluralityEditor startAt={props.start === 'front' ? 'front' : undefined} />
        </div>
      </Show>
      <Show when={umbraeAvailable() && (tab() === 'umbrae' || umbraeOpened())}>
        <div id={`${id}-panel-umbrae`} role="tabpanel" aria-labelledby={`${id}-tab-umbrae`} hidden={tab() !== 'umbrae'} ref={() => setUmbraeOpened(true)}>
          <UmbraeProfileEditor onSaved={props.onSaved} handle={props.profile.handle} />
        </div>
      </Show>
      {/* Kept while the Plurality tab shows, so nothing typed here is lost. */}
      <form
        id={`${id}-panel-profile`}
        hidden={tab() !== 'profile'}
        role="tabpanel"
        aria-labelledby={`${id}-tab-profile`}
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
      <Show when={error()}>
        <p class="ep-error" role="alert">
          {error()}
        </p>
      </Show>

      {/* The profile's head as it will look. */}
      <div class="ep-preview">
        {stage('banner', <Show when={previews().banner}>{(src) => <img src={src()} alt="" draggable={false} />}</Show>)}
        {stage(
          'avatar',
          <Show when={previews().avatar} fallback={<Avatar profile={{...props.profile, avatar: undefined}} size={88} noCard />}>
            {(src) => <img src={src()} alt="" draggable={false} />}
          </Show>,
        )}
      </div>
      <LiveHead
        name={name()}
        handle={props.profile.handle}
        pronouns={livePronouns()}
        bio={bio()}
      />
      <Show when={picked().banner}>{(p) => <FrameControls slot="banner" frame={p().frame} onFrame={(frame) => setPicked((all) => ({...all, banner: {...p(), frame}}))} />}</Show>
      <Show when={picked().avatar}>{(p) => <FrameControls slot="avatar" frame={p().frame} onFrame={(frame) => setPicked((all) => ({...all, avatar: {...p(), frame}}))} />}</Show>

      <div class="ep-fields">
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
                    aria-describedby={altText(slot).length > MAX_ALT * 0.8 ? `${id}-${slot}-alt-count` : undefined}
                    onInput={(e) => setAltEdit((a) => ({...a, [slot]: e.currentTarget.value}))}
                  />
                </div>
              )}
            </For>
          </fieldset>
        </Show>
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
            <Show
              when={pronounsRead()}
              fallback={
                <div class="ep-inline-note">
                  <span>Your pronouns couldn’t be loaded.</span>
                  <button type="button" class="btn" aria-label="Try loading your pronouns again" onClick={() => void refetchStart()}>
                    Try again
                  </button>
                </div>
              }
            >
              <p class="ep-help">Each set is one way to refer to you, like she/her. Put the one you'd like used most first.</p>
              {/* No pronouns of Horizon's yet, but Bluesky's own field is set: that's what readers see now. */}
              <Show when={pronounsRead()?.kind === 'none' && shortField()}>
                <div class="ep-inline-note">
                  <span>
                    <Show when={!showNone()} fallback="No pronouns will show once you save.">
                      Your Bluesky profile shows: <b>{shortField()}</b>
                    </Show>
                  </span>
                  {/* The name starts with the words shown (WCAG 2.5.3); no pressed state, as the words already change. */}
                  <button type="button" class="btn" aria-label={showNone() ? 'Undo: show your Bluesky pronouns' : undefined} onClick={() => setShowNone(!showNone())}>
                    {showNone() ? 'Undo' : 'Show no pronouns'}
                  </button>
                </div>
              </Show>
              <PronounSets rows={shownRows()} onRows={setRows} limits={ACCOUNT_PRONOUN_LIMITS} label="Your pronoun sets" />
              <Show when={record()?.sets.length && !setsFromRows(shownRows()).length}>
                <p class="ep-warn">No pronouns will show once you save.</p>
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
                    /* Taken now: by the time the microtask runs, the delegated event's currentTarget is the document. */
                    const group = e.currentTarget
                    const next: DisplayMode = shownMode() === 'all' ? 'firstOnly' : 'all'
                    setMode(next)
                    queueMicrotask(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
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

        <ProfileLinksEditor links={shownLinks()} onChange={setLinks} loading={ownLinks.loading} error={!!ownLinks.error} />
      </div>
      </form>
    </div>
  )
}
