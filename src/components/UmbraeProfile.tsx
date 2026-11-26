import {createSignal, createUniqueId, For, Show} from 'solid-js'

import {faceProfile, type Face, type HiddenProfile} from '#/horizon/umbrae/profile'
import {Invalid} from '#/horizon/umbrae/rules/validate'

import {umbraeAccountsNow, umbraeAvailable} from '../horizon/umbrae'
import {focusAfter} from '../lib/focus'
import {
  followsYouPrivately,
  hiddenProfile,
  hiddenProfileImage,
  ownHiddenProfile,
  readOwnProfile,
  saveOwnHiddenProfile,
} from '../state/umbrae-social'
import type {ProfileDetailed} from '../types'
import {EyeOffIcon} from './Icons'

/*
 * Umbrae's people on a profile (v0.4.2),
 * HiddenProfile and FollowsYouPrivately:
 * - the followers-only face: for an approved follower and for the account
 *   itself, the header shows the followers-only name, bio, pronouns,
 *   website, picture and banner, with a switch back to the public face.
 *   Anyone else sees the public profile, and nothing says another exists;
 * - on your own profile, Add or Edit it, in place;
 * - "Follows you privately", shown only to you.
 */

export type FaceState = {
  hidden: () => HiddenProfile | null | undefined
  face: () => Face
  setFace: (f: Face) => void
  /** The profile as it shows: the followers-only face while it's chosen and there is one. */
  shown: () => ProfileDetailed | undefined
  /** The followers-only pronouns and website while that face shows. */
  pronouns: () => string | undefined
  website: () => string | undefined
}

export function useHiddenFace(profile: () => ProfileDetailed | undefined): FaceState {
  const [face, setFace] = createSignal<Face>('hidden')
  const hidden = () => hiddenProfile(profile()?.did)
  const showing = () => !!hidden() && face() === 'hidden'
  const shown = () => {
    const p = profile()
    if (!p) return undefined
    const h = hidden() ?? null
    return faceProfile(p, h, face(), {
      avatar: h ? hiddenProfileImage(p.did, h.avatar) : undefined,
      banner: h ? hiddenProfileImage(p.did, h.banner) : undefined,
    })
  }
  return {
    hidden,
    face,
    setFace,
    shown,
    pronouns: () => (showing() ? hidden()!.pronouns : undefined),
    website: () => (showing() ? hidden()!.website : undefined),
  }
}

/** The followers-only website, under the bio, while that face shows. */
export function HiddenFaceWebsite(props: {state: FaceState}) {
  return (
    <Show when={props.state.website()}>
      {(w) => (
        <p class="profile-hidden-website">
          <a href={w()} target="_blank" rel="noopener noreferrer">
            {w().replace(/^https:\/\//, '')}
          </a>
        </p>
      )}
    </Show>
  )
}

/**
 * The switch between the two faces, with Add or Edit on your own profile;
 * editing opens here, in the header. Nothing for someone whose
 * followers-only profile you can't see.
 */
export function HiddenFaceSwitch(props: {state: FaceState; own: boolean}) {
  const id = createUniqueId()
  const [editing, setEditing] = createSignal(false)
  const canEdit = () => props.own && umbraeAvailable()
  const open = () => {
    void readOwnProfile()
    setEditing(true)
    focusAfter(`#${id}-name`)
  }
  const close = () => {
    setEditing(false)
    focusAfter(`#${id}-open`)
  }
  const option = (value: Face, label: string) => (
    <button
      type="button"
      role="radio"
      class="pill-btn"
      classList={{active: props.state.face() === value}}
      aria-checked={props.state.face() === value}
      tabIndex={props.state.face() === value ? 0 : -1}
      onClick={() => props.state.setFace(value)}
      onKeyDown={(e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault()
          const next = props.state.face() === 'hidden' ? 'public' : 'hidden'
          props.state.setFace(next)
          ;(e.currentTarget.parentElement?.querySelector(`[data-face="${next}"]`) as HTMLElement | null)?.focus()
        }
      }}
      data-face={value}
    >
      {label}
    </button>
  )
  return (
    <>
      <Show
        when={props.state.hidden()}
        fallback={
          <Show when={canEdit() && props.state.hidden() === null && !editing()}>
            <button id={`${id}-open`} type="button" class="btn small profile-face-add" aria-expanded={editing()} aria-controls={`${id}-editor`} onClick={open}>
              <EyeOffIcon /> Add a followers-only profile
            </button>
          </Show>
        }
      >
        <div class="profile-face">
          <span class="profile-face-icon" aria-hidden="true">
            <EyeOffIcon />
          </span>
          <div role="radiogroup" aria-label="Which profile to show" aria-describedby={`${id}-hint`} class="profile-face-options">
            {option('hidden', 'Followers-only')}
            {option('public', 'Public')}
          </div>
          <span id={`${id}-hint`} class="sr">
            Your approved followers see the followers-only one.
          </span>
          <Show when={canEdit()}>
            <button id={`${id}-open`} type="button" class="btn small" aria-expanded={editing()} aria-controls={`${id}-editor`} onClick={() => (editing() ? close() : open())}>
              Edit<span class="sr"> your followers-only profile</span>
            </button>
          </Show>
        </div>
      </Show>
      <Show when={editing()}>
        <div id={`${id}-editor`} class="inline-editor" role="group" aria-labelledby={`${id}-title`}>
          <h3 id={`${id}-title`}>Followers-only profile</h3>
          <HiddenProfileEditor idBase={id} onDone={close} />
        </div>
      </Show>
    </>
  )
}

const FIELDS = [
  {key: 'displayName', label: 'Display name', max: 64},
  {key: 'pronouns', label: 'Pronouns', max: 20},
  {key: 'description', label: 'Bio', max: 256, multiline: true},
  {key: 'website', label: 'Website', max: 2048, placeholder: 'https://'},
] as const
type FieldKey = (typeof FIELDS)[number]['key']

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Name, pronouns, bio and website, saved to your followers group. Pictures already set are kept. */
function HiddenProfileEditor(props: {idBase: string; onDone: () => void}) {
  const [edits, setEdits] = createSignal<Partial<Record<FieldKey, string>>>({})
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const record = () => ownHiddenProfile()
  const value = (k: FieldKey) => edits()[k] ?? str(record()?.[k])
  const fieldId = (k: FieldKey) => (k === 'displayName' ? `${props.idBase}-name` : `${props.idBase}-${k}`)

  const save = async () => {
    if (busy()) return
    setBusy(true)
    setError(undefined)
    try {
      const r = record() ?? undefined
      await saveOwnHiddenProfile({
        displayName: value('displayName'),
        pronouns: value('pronouns'),
        description: value('description'),
        website: value('website'),
        avatar: r?.avatar,
        banner: r?.banner,
      })
      props.onDone()
    } catch (e) {
      if (e instanceof Invalid) setError(e.rule.includes('website') ? 'The website must start with https://' : 'Something there is too long.')
      else setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Show
      when={umbraeAccountsNow() !== false}
      fallback={<p class="setting-desc">A followers-only profile needs one more permission from your server: allow it in Settings › Umbrae.</p>}
    >
      <form
        class="dialog-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <p class="muted setting-desc">Only the followers you approve see this, on your profile. It never appears publicly.</p>
        <Show when={record() !== undefined} fallback={<p class="muted">Loading…</p>}>
          <For each={FIELDS}>
            {(f) => (
              <>
                <label for={fieldId(f.key)} class="field-label">
                  {f.label}
                </label>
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
                  <textarea id={fieldId(f.key)} class="input" rows={3} maxLength={f.max} value={value(f.key)} onInput={(e) => setEdits((m) => ({...m, [f.key]: e.currentTarget.value}))} />
                </Show>
              </>
            )}
          </For>
        </Show>
        <Show when={error()}>
          <p class="setting-error-inline" role="alert">
            {error()}
          </p>
        </Show>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => props.onDone()}>
            Cancel
          </button>
          <button type="submit" class="btn primary" disabled={busy() || record() === undefined} aria-busy={busy()}>
            {busy() ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Show>
  )
}

/** "Follows you privately": on someone you approved as a follower, shown only to you. */
export function FollowsYouPrivately(props: {did: string; blocked?: boolean}) {
  return (
    <Show when={followsYouPrivately(props.did, props.blocked)}>
      <span class="pill profile-follows">Follows you privately</span>
    </Show>
  )
}
