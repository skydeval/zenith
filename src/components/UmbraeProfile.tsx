import {createResource, createSignal, Show} from 'solid-js'

import {isInsecureLink, isShortenerLink, normalizeProfileLinkUrl} from '#/features/profileLinks/providers'
import {type ProfileLink} from '#/features/profileLinks/types'
import {formatSets} from '#/horizon/identity/format'
import {fetchPostViews} from '#/horizon/umbrae/adapt'
import {faceProfile, type Face, type HiddenProfile} from '#/horizon/umbrae/profile'
import {getCurrentClients} from '#/horizon/routing/current-clients'

import {followsYouPrivately, hiddenProfile, hiddenProfileImage} from '../state/umbrae-social'
import type {PostView, ProfileDetailed} from '../types'
import {PostCard} from './PostCard'

/*
 * Umbrae's people on a profile (v0.4.2),
 * HiddenProfile and FollowsYouPrivately:
 * - the followers-only face: for an approved follower and for the account
 *   itself, the header shows the followers-only name, bio, pronouns,
 *   website, picture and banner, with a switch back to the public face.
 *   Anyone else sees the public profile, and nothing says another exists;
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
    const out = faceProfile(p, h, face(), {
      avatar: h ? hiddenProfileImage(p.did, h.avatar) : undefined,
      banner: h ? hiddenProfileImage(p.did, h.banner) : undefined,
    })
    if (!h || face() !== 'hidden') return out
    /* The Umbrae profile's own self-labels in place of the public profile's; labelers' stay. */
    const uri = `at://${p.did}/app.bsky.actor.profile/self`
    const self = (h.labels ?? []).map((val) => ({src: p.did, uri, val, cts: h.updatedAt ?? ''}))
    return {...out, labels: [...(p.labels ?? []).filter((l) => l.src !== p.did), ...self]} as ProfileDetailed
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
 * Tabs above the banner, as Notifications' and Saved's: the Umbrae profile
 * or the public one. Nothing for someone whose Umbrae profile you can't see
 * (or, on your own, while you have none: Edit profile's Umbrae tab adds it).
 */
export function HiddenFaceSwitch(props: {state: FaceState; own: boolean}) {
  const tab = (value: Face, label: string) => (
    <button type="button" class="feed-tab" classList={{active: props.state.face() === value}} aria-pressed={props.state.face() === value} onClick={() => props.state.setFace(value)}>
      {label}
    </button>
  )
  return (
    <Show when={props.state.hidden()}>
      <nav class="feed-tabs profile-face-tabs" aria-label={props.own ? 'Which of your profiles to show' : 'Which profile to show'}>
        {tab('public', 'Public')}
        {tab('hidden', 'Umbrae')}
      </nav>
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

/**
 * The post pinned to an Umbrae profile (v0.10.3), at the top of its Posts
 * while that face shows. Prism names it only to people who may see the
 * post; one that can't be read now just isn't shown.
 */
export function UmbraePinnedPost(props: {pin: {uri: string; cid: string}}) {
  const [post] = createResource(
    () => props.pin.uri,
    async (uri) => {
      const c = getCurrentClients()
      if (!c) return undefined
      const found = await fetchPostViews(c.pdsClient, c.appviewClient, [uri]).catch(() => undefined)
      return found?.get(uri) as PostView | undefined
    },
  )
  return (
    <Show when={post()}>
      {(p) => (
        <div class="umbrae-pinned">
          <p class="umbrae-pinned-label muted">Pinned</p>
          <PostCard post={p()} />
        </div>
      )}
    </Show>
  )
}
