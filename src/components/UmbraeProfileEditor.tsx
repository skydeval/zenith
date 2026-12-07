import {createEffect, createSignal, createUniqueId, For, on, onCleanup, Show} from 'solid-js'

import {type BlobRef} from '@atproto/lex'

import {ACCOUNT_PRONOUN_LIMITS, type PronounRow, rowsFromSets, rowsValid, setsFromRows} from '#/horizon/identity/edit/pronoun-rows'
import {blueskyPronouns} from '#/horizon/identity/format'
import {type DisplayMode} from '#/horizon/identity/parse'
import {Invalid} from '#/horizon/umbrae/rules/validate'
import {sameProfileLinks} from '#/features/profileLinks/record'
import {type ProfileLink} from '#/features/profileLinks/types'

import {compressImage} from '../../shims/gallery'
import {umbraeAccountsNow} from '../horizon/umbrae'
import {blobCidOf} from '../lib/blob-cid'
import {AVATAR, BANNER, drawFrame, type Frame, loadImage} from '../lib/crop'
import {focusAfter} from '../lib/focus'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {showMessage} from '../state/interactions'
import {ownGroups} from '../state/umbrae-groups'
import {myCommunities} from '../state/umbrae-communities'
import {
  deleteOwnHiddenProfile,
  everyoneAvailable,
  hiddenProfile,
  hiddenProfileImage,
  ownHiddenProfile,
  legacyCopies,
  ownProfile,
  removeLegacyCopies,
  SINGLE_PROFILE,
  type ProfileScope,
  profileScopeKey,
  readOwnProfile,
  saveOwnHiddenProfile,
  uploadHiddenProfileImage,
} from '../state/umbrae-social'
import {FrameControls} from './EditProfile'
import {FrameStage, LiveHead} from './FrameStage'
import {CameraIcon, TrashIcon} from './Icons'
import {ProfileLinksEditor} from './ProfileLinksEditor'
import {PronounSets} from './PronounSets'
import {Choice, Toggle} from './settings'
import {ProfileScopeError} from '#/horizon/umbrae/profile-scopes'
import {UmbraeLabelsEditor} from './UmbraeLabels'
import {UmbraeStatusEditor} from './UmbraeStatus'

/*
 * Edit profile's Umbrae tab: a second profile, kept off atproto in Umbrae.
 * Switched on, it has the public profile's parts (banner and picture with
 * their descriptions, name, bio, pronoun sets, links) and a choice of who
 * sees it (Umbrae v0.6.0). Followers you approve
 * are the only choice the protocol has today; communities, lists and
 * everyone with Umbrae join it later.
 * Switched off and saved, the record is deleted.
 */
type Slot = 'avatar' | 'banner'
type Picked = {src: string; img: HTMLImageElement; frame: Frame}

const FIELDS = [
  {key: 'displayName', label: 'Display name', max: 64},
  {key: 'description', label: 'Bio', max: 256, multiline: true},
] as const
const MAX_ALT = 2000
/* Shown until a kept link icon is read from prism: never a public image address. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='
type FieldKey = (typeof FIELDS)[number]['key']


const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function UmbraeProfileEditor(props: {onSaved?: () => void; handle?: string}) {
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
  const [rows, setRows] = createSignal<PronounRow[]>()
  const [mode, setMode] = createSignal<DisplayMode>()
  const [links, setLinks] = createSignal<ProfileLink[]>()
  const [alts, setAlts] = createSignal<Partial<Record<Slot, string>>>({})
  /*
   * Who sees it (v0.7.0): a copy for each audience chosen: your followers,
   * your own groups, the communities you're in, and everyone with Umbrae
   * once the serving app offers it.
   */
  const [chosen, setChosen] = createSignal<ProfileScope[]>()
  const scopeOptions = (): {scope: ProfileScope; label: string}[] => [
    {scope: {kind: 'followers'}, label: 'Your approved followers'},
    ...(ownGroups() ?? []).map((g) => ({scope: {kind: 'group' as const, space: g.space.toString()}, label: g.name?.trim() || 'Unnamed group'})),
    ...(myCommunities() ?? []).map((c) => ({scope: {kind: 'community' as const, community: c.community}, label: `Community: ${c.name}`})),
    ...(everyoneAvailable() ? [{scope: {kind: 'everyone' as const}, label: 'Everyone with Umbrae'}] : []),
  ]
  /* The audiences it's shown to now; a new profile starts with your followers. */
  const keptScopes = (): ProfileScope[] => ownProfile()?.audiences ?? [{kind: 'followers'}]
  /* What an audience is called, for the notes below (one no longer listed is named by its kind). */
  const audienceName = (a: ProfileScope) =>
    scopeOptions().find((o) => profileScopeKey(o.scope) === profileScopeKey(a))?.label ??
    (a.kind === 'followers' ? 'Your approved followers' : a.kind === 'everyone' ? 'Everyone with Umbrae' : a.kind === 'group' ? 'A group of yours' : 'A community')
  /*
   * Moving to one profile (Umbrae v0.7.4): an old copy that differs from the
   * newest isn't carried over, so its audience won't see a profile unless
   * added back here. After the save, the old copies wait for your word.
   */
  const dropped = () => {
    const o = ownProfile()
    return o?.fromCopies ? o.droppedAudiences.filter((a) => !scopeOn(a)) : []
  }
  const [leftover, setLeftover] = createSignal<ProfileScope[]>([])
  const [removing, setRemoving] = createSignal(false)
  const removeCopies = async () => {
    setRemoving(true)
    setError(undefined)
    try {
      const left = await removeLegacyCopies()
      setLeftover(left)
      if (left.length) setError('Some old copies couldn’t be deleted yet. Try again in a moment.')
      else showMessage('Old copies deleted')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRemoving(false)
    }
  }
  const shownScopes = () => chosen() ?? keptScopes()
  const scopeOn = (x: ProfileScope) => shownScopes().some((y) => profileScopeKey(y) === profileScopeKey(x))
  const toggleScope = (x: ProfileScope, on: boolean) =>
    setChosen([...shownScopes().filter((y) => profileScopeKey(y) !== profileScopeKey(x)), ...(on ? [x] : [])])
  const scopesDirty = () => {
    const a = new Set(shownScopes().map(profileScopeKey))
    const b = new Set(keptScopes().map(profileScopeKey))
    return chosen() !== undefined && (a.size !== b.size || [...a].some((k) => !b.has(k)))
  }

  type Kept = {pronounSets?: {forms: string[]}[]; pronounDisplayMode?: string; links?: {url: string; title?: string; icon?: BlobRef}[]; avatarAlt?: string; bannerAlt?: string; website?: string}
  const kept = () => (record() ?? {}) as Kept
  /* The saved sets as lists of forms (what the rows read), skipping any malformed one. */
  const keptSets = (): string[][] =>
    (kept().pronounSets ?? []).flatMap((x) => (Array.isArray(x?.forms) ? [x.forms.filter((f): f is string => typeof f === 'string')] : []))
  const shownRows = () => rows() ?? rowsFromSets(keptSets())
  const shownMode = (): DisplayMode => mode() ?? (kept().pronounDisplayMode === 'firstOnly' ? 'firstOnly' : 'all')
  /* Kept links, their icons read through prism (the blob is never public). */
  const keptLinks = (): ProfileLink[] =>
    (kept().links ?? []).map((l) => {
      const cid = l.icon ? blobCidOf(l.icon) : undefined
      const did = me()
      return {url: l.url, title: l.title, icon: l.icon, iconUrl: cid && did ? (hiddenProfileImage(did, cid) ?? BLANK) : undefined}
    })
  const shownLinks = () => links() ?? keptLinks()
  const altKept = (slot: Slot) => str(slot === 'avatar' ? kept().avatarAlt : kept().bannerAlt)
  const altText = (slot: Slot) => alts()[slot] ?? (picked()[slot] !== undefined ? '' : altKept(slot))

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
    setRows(undefined)
    setMode(undefined)
    setLinks(undefined)
    setAlts({})
    setChosen(undefined)
    setOn(undefined)
  }

  const save = async () => {
    if (busy()) return
    setBusy(true)
    setError(undefined)
    try {
      if (!enabled()) {
        if (record()) setLeftover(await deleteOwnHiddenProfile())
        reset()
        showMessage('Umbrae profile turned off')
      } else {
        const [avatar, banner] = await Promise.all([image('avatar'), image('banner')])
        const sets = setsFromRows(shownRows())
        await saveOwnHiddenProfile({
          displayName: value('displayName'),
          description: value('description'),
          pronounSets: sets.map((x) => ({forms: [...x.forms]})),
          pronounDisplayMode: shownMode(),
          /* The short form, in step with the sets, for readers that show only it. */
          pronouns: blueskyPronouns(sets.map((x) => x.forms), shownMode()) ?? '',
          website: str(kept().website),
          links: shownLinks().map((l) => ({url: l.url, title: l.title, icon: l.icon})),
          avatar,
          banner,
          avatarAlt: avatar ? altText('avatar').trim() || undefined : undefined,
          bannerAlt: banner ? altText('banner').trim() || undefined : undefined,
        }, shownScopes())
        reset()
        showMessage('Umbrae profile saved')
        /* Moved to one profile: the old copies are still there until you say. */
        const old = await legacyCopies()
        setLeftover(old)
        if (old.length) focusAfter(`#${id}-copies`)
      }
      props.onSaved?.()
      focusAfter(`#${id}-switch`)
    } catch (e) {
      if (e instanceof ProfileScopeError) setError(e.message)
      else if (e instanceof Invalid) setError(e.rule.includes('website') ? 'The website must start with https://' : 'Something there is too long.')
      else setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const dirty = () =>
    on_() !== undefined && on_() !== !!record()
      ? true
      : enabled() &&
        (Object.keys(edits()).length > 0 ||
          Object.keys(picked()).length > 0 ||
          rows() !== undefined ||
          scopesDirty() ||
          mode() !== undefined ||
          (links() !== undefined && !sameProfileLinks(links()!, keptLinks())) ||
          (['avatar', 'banner'] as Slot[]).some((x) => altText(x) !== altKept(x)))
  const pronounsBad = () => !rowsValid(shownRows(), ACCOUNT_PRONOUN_LIMITS)
  const altLong = () => (['avatar', 'banner'] as Slot[]).some((x) => altText(x).length > MAX_ALT)
  const blocked = () => (enabled() && !shownScopes().length ? 'Choose who can see it.' : pronounsBad() ? 'Check your pronoun sets.' : altLong() ? 'An image description is too long.' : '')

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

  /* An image's place in the preview: framed by hand once a new one is picked. */
  const stage = (slot: Slot) => (
    <FrameStage
      slot={slot}
      class={slot === 'avatar' ? 'ep-avatar' : 'ep-banner'}
      label={slot === 'avatar' ? 'New Umbrae profile picture' : 'New Umbrae banner'}
      picked={picked()[slot]}
      onFrame={(frame) => setPicked((all) => (all[slot] ? {...all, [slot]: {...all[slot]!, frame}} : all))}
      onFile={(f) => void pick(slot, f)}
      onPick={() => inputs[slot]?.click()}
    >
      <Show when={preview(slot)}>{(src) => <img src={src()} alt="" draggable={false} />}</Show>
      {imageButtons(slot)}
    </FrameStage>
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
            {stage('banner')}
            {stage('avatar')}
          </div>
          <LiveHead
            name={value('displayName')}
            handle={props.handle}
            pronouns={setsFromRows(shownRows()).length ? blueskyPronouns(setsFromRows(shownRows()).map((x) => x.forms), shownMode()) : undefined}
            bio={value('description')}
            note="Umbrae"
          />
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

            <Show when={preview('avatar') || preview('banner')}>
              <fieldset class="ep-section">
                <legend>Image descriptions</legend>
                <For each={(['avatar', 'banner'] as Slot[]).filter((x) => preview(x))}>
                  {(slot) => (
                    <div class="ep-field">
                      <div class="ep-label-row">
                        <label for={`${id}-${slot}-alt`}>{slot === 'avatar' ? 'Profile picture' : 'Banner'}</label>
                      </div>
                      <textarea
                        id={`${id}-${slot}-alt`}
                        class="input"
                        rows={2}
                        value={altText(slot)}
                        aria-invalid={altText(slot).length > MAX_ALT}
                        onInput={(e) => setAlts((a) => ({...a, [slot]: e.currentTarget.value}))}
                      />
                    </div>
                  )}
                </For>
              </fieldset>
            </Show>

            <fieldset class="ep-section">
              <legend>Pronouns</legend>
              <p class="ep-help">Each set is one way to refer to you, like she/her. Put the one you'd like used most first.</p>
              <PronounSets rows={shownRows()} onRows={setRows} limits={ACCOUNT_PRONOUN_LIMITS} label="Your Umbrae pronoun sets" />
              <Show when={setsFromRows(shownRows()).length > 1}>
                <Choice
                  legend="On your Umbrae profile, show"
                  name={`${id}-pronoun-mode`}
                  value={shownMode()}
                  options={[
                    {value: 'all' as DisplayMode, label: 'All sets'},
                    {value: 'firstOnly' as DisplayMode, label: 'First set only'},
                  ]}
                  onChange={(v) => setMode(v)}
                />
              </Show>
            </fieldset>

            <fieldset class="ep-section">
              <legend>Links</legend>
              <ProfileLinksEditor links={shownLinks()} onChange={setLinks} />
            </fieldset>

            <fieldset class="ep-section">
              <legend>Who can see it</legend>
              <p class="ep-help">
                {SINGLE_PROFILE
                  ? 'Your profile is shown to everyone in the audiences you choose.'
                  : 'Each audience you choose gets its own copy. Someone in more than one sees the one for the smallest: a group, then your followers, then a community, then everyone.'}
              </p>
              <Show when={dropped().length}>
                <div class="ep-warn" role="note">
                  <p>These had a different version of your profile, so they won’t see this one unless you add them back:</p>
                  <ul class="ep-dropped">
                    <For each={dropped()}>
                      {(a) => (
                        <li>
                          <span>{audienceName(a)}</span>
                          <button type="button" class="linklike" onClick={() => toggleScope(a, true)}>
                            Add back
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              </Show>
              <For each={scopeOptions()}>
                {(o) => (
                  <label class="ep-check">
                    <input type="checkbox" checked={scopeOn(o.scope)} onChange={(e) => toggleScope(o.scope, e.currentTarget.checked)} />
                    <span>{o.label}</span>
                  </label>
                )}
              </For>
            </fieldset>
          </div>
        </Show>

        <Show when={leftover().length}>
          <div class="ep-copies pad" id={`${id}-copies`} tabindex="-1" role="group" aria-labelledby={`${id}-copies-t`}>
            <p id={`${id}-copies-t`}>
              Your profile is now one profile. The old copies for {leftover().map(audienceName).join(', ')} are still stored, though no one is shown them.
            </p>
            <button type="button" class="btn" aria-busy={removing()} aria-disabled={removing()} onClick={() => !removing() && void removeCopies()}>
              Delete old copies
            </button>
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
          <Show when={blocked()}>
            <p class="ep-warn" id={`${id}-why`}>
              {blocked()}
            </p>
          </Show>
          <button
            type="submit"
            class="btn primary"
            aria-disabled={busy() || !dirty() || !!blocked() || record() === undefined}
            aria-busy={busy()}
            aria-describedby={blocked() ? `${id}-why` : undefined}
            onClick={(e) => (busy() || !dirty() || !!blocked()) && e.preventDefault()}
          >
            {busy() ? 'Saving…' : 'Save Umbrae profile'}
          </button>
        </div>
      </form>
      {/* A live status sits on the saved Umbrae profile, so it's offered once there is one. */}
      <Show when={record()}>
        <UmbraeStatusEditor />
        <UmbraeLabelsEditor />
      </Show>
    </Show>
  )
}
