import {createSignal, createUniqueId, Show} from 'solid-js'

import {isInsecureLink, isShortenerLink, normalizeProfileLinkUrl} from '#/features/profileLinks/providers'
import {type ProfileLink} from '#/features/profileLinks/types'
import {formatSets} from '#/horizon/identity/format'
import {faceProfile, type Face, type HiddenProfile} from '#/horizon/umbrae/profile'

import {umbraeAvailable} from '../horizon/umbrae'
import {followsYouPrivately, hiddenProfile, hiddenProfileImage} from '../state/umbrae-social'
import type {ProfileDetailed} from '../types'
import {EyeOffIcon} from './Icons'

/*
 * Umbrae's people on a profile (v0.4.2),
 * HiddenProfile and FollowsYouPrivately:
 * - the followers-only face: for an approved follower and for the account
 *   itself, the header shows the followers-only name, bio, pronouns,
 *   website, picture and banner, with a switch back to the public face.
 *   Anyone else sees the public profile, and nothing says another exists;
 * - on your own profile, Add or Edit it (Edit profile's Umbrae tab);
 * - "Follows you privately", shown only to you.
 */

export type FaceState = {
  hidden: () => HiddenProfile | null | undefined
  face: () => Face
  setFace: (f: Face) => void
  /** The profile as it shows: the followers-only face while it's chosen and there is one. */
  shown: () => ProfileDetailed | undefined
  /** The Umbrae pronouns while that face shows ('' for none); undefined for the public ones. */
  pronouns: () => string | undefined
  website: () => string | undefined
  /** The Umbrae links while that face shows; undefined for the public ones. */
  links: () => ProfileLink[] | undefined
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
    pronouns: () => {
      if (!showing()) return undefined
      const h = hidden()!
      if (!h.pronounSets) return h.pronouns ?? ''
      const sets = h.pronounSets.map((x) => x.forms)
      return formatSets(h.pronounDisplayMode === 'firstOnly' ? sets.slice(0, 1) : sets)
    },
    website: () => (showing() ? hidden()!.website : undefined),
    links: () => {
      if (!showing()) return undefined
      const did = profile()?.did
      /* Shorteners, insecure links and repeats aren't shown (a display rule, as on the public side). */
      const seen = new Set<string>()
      return (hidden()!.links ?? []).flatMap((l): ProfileLink[] => {
        const n = normalizeProfileLinkUrl(l.url)
        if (!n || seen.has(n) || isShortenerLink(n) || isInsecureLink(n)) return []
        seen.add(n)
        /* The icon only ever through prism; while it's read, the globe. */
        return [{url: l.url, title: l.title, iconUrl: did && l.icon ? hiddenProfileImage(did, l.icon) : undefined}]
      })
    },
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
 * The switch between the two faces, with Add or Edit on your own profile
 * (Edit profile's Umbrae tab). Nothing for someone whose Umbrae profile you
 * can't see.
 */
export function HiddenFaceSwitch(props: {state: FaceState; own: boolean; onEdit: () => void}) {
  const id = createUniqueId()
  const canEdit = () => props.own && umbraeAvailable()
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
    <Show
      when={props.state.hidden()}
      fallback={
        <Show when={canEdit() && props.state.hidden() === null}>
          <button type="button" class="btn small profile-face-add" onClick={() => props.onEdit()}>
            <EyeOffIcon /> Add an Umbrae profile
          </button>
        </Show>
      }
    >
      <div class="profile-face">
        <span class="profile-face-icon" aria-hidden="true">
          <EyeOffIcon />
        </span>
        <div role="radiogroup" aria-label="Which profile to show" aria-describedby={`${id}-hint`} class="profile-face-options">
          {option('hidden', 'Umbrae')}
          {option('public', 'Public')}
        </div>
        <span id={`${id}-hint`} class="sr">
          {props.own ? 'The people you chose see your Umbrae profile.' : 'Shown to you through Umbrae.'}
        </span>
        <Show when={canEdit()}>
          <button type="button" class="btn small" onClick={() => props.onEdit()}>
            Edit<span class="sr"> your Umbrae profile</span>
          </button>
        </Show>
      </div>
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
