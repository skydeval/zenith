import {type BlobRef, getBlobCidString} from '@atproto/lex'
import {type Accessor, createRoot, createSignal, type Setter, untrack} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  answerFollowRequest,
  cancelFollowRequest,
  type IncomingRequest,
  isFollowRequested,
  listIncomingRequests,
  requestToFollow,
} from '#/horizon/umbrae/follow-requests'
import {approveFollowers, followsMePrivately, listFollowers, removeFollowers} from '#/horizon/umbrae/followers'
import {followHidden, isFollowingHidden, subscribeHiddenFollows, unfollowHidden} from '#/horizon/umbrae/follows'
import {
  getHiddenProfileImage,
  getHiddenProfiles,
  type HiddenProfile,
  type HiddenProfileInput,
} from '#/horizon/umbrae/profile'
import {type ProfileCopy, type ProfileScope, profileScopeKey, profileScopeSpace, readOwnProfileScopes, saveHiddenProfileScopes, servingManagingApp} from '#/horizon/umbrae/profile-scopes'
import {uploadBlob} from '#/lib/api/upload-blob'

import {umbraeAvailable, umbraeReadable} from '../horizon/umbrae'
import {myCommunities} from './umbrae-communities'

/*
 * Umbrae's people (v0.4.2), as the shared queries in `umbrae/ui/queries.ts`:
 * your approved followers, follow requests both ways, and followers-only
 * profiles. Every read is the shared; these keep them in memory only,
 * per account, each read again once it's stale.
 *
 * Reads through prism (followers-only profiles, asking to follow) need only
 * Umbrae readable; reads of your own followers group need it writable.
 */
type Clients = NonNullable<ReturnType<typeof getCurrentClients>>
type Slot<T> = {value: Accessor<T | undefined>; set: Setter<T | undefined>; at: number; reading?: Promise<unknown>}

/** Per-key values read on demand, for the signed-in account only. */
function keyed<T>(staleMs: number, read: (c: Clients, key: string) => Promise<T>) {
  let slots = new Map<string, Slot<T>>()
  let forDid: string | undefined
  const slot = (key: string): Slot<T> => {
    const did = getCurrentClients()?.did
    if (did !== forDid) {
      forDid = did
      slots = new Map()
    }
    let s = slots.get(key)
    if (!s) {
      const [value, set] = createSignal<T>()
      s = {value, set, at: 0}
      slots.set(key, s)
    }
    return s
  }
  const refresh = (key: string): Promise<unknown> => {
    const c = getCurrentClients()
    if (!c) return Promise.resolve()
    const s = slot(key)
    s.at = Date.now()
    const p = read(c, key).then(
      (v) => {
        if (getCurrentClients()?.did === c.did) s.set(() => v)
      },
      () => {
        s.at = 0
      },
    )
    s.reading = p
    void p.finally(() => {
      if (s.reading === p) s.reading = undefined
    })
    return p
  }
  return {
    /** The value; read when it's missing or stale and `enabled`. */
    get(key: string, enabled: boolean): T | undefined {
      const s = slot(key)
      if (enabled && !s.reading && Date.now() - s.at > staleMs) void refresh(key)
      return s.value()
    },
    set(key: string, v: T) {
      const s = slot(key)
      s.at = Date.now()
      s.set(() => v)
    },
    refresh,
  }
}

/* ---- Your approved followers ---- */

const followers = keyed(60_000, async (c) => (await listFollowers(c.pdsClient, c.did)).map((m) => m.did))

/** Your approved followers, you left out; undefined until read. */
export function myFollowers(): string[] | undefined {
  return followers.get('me', umbraeAvailable())
}

/** Whether `did` is one of your approved followers (never shown across a block). */
export function followsYouPrivately(did: string | undefined, blocked = false): boolean {
  const me = getCurrentClients()?.did
  if (!did || did === me) return false
  return followsMePrivately(did, me, myFollowers(), blocked)
}

/** Approve and remove followers; the followers group is made on first use. */
export async function updateFollowers(before: string[], after: string[]): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  const added = after.filter((d) => !before.includes(d))
  const removed = before.filter((d) => !after.includes(d))
  if (added.length) await approveFollowers(c.pdsClient, c.did, added)
  if (removed.length) await removeFollowers(c.pdsClient, c.did, removed)
  await followers.refresh('me')
}

/* ---- Follow requests ---- */

const incoming = keyed(30_000, async (c) => (await listIncomingRequests(c.pdsClient)).items)

/** Requests to see your followers-only posts, newest first; undefined until read. */
export function incomingRequests(): IncomingRequest[] | undefined {
  return incoming.get('me', umbraeAvailable())
}

/** Approve or decline a request. Approving makes them a follower first. */
export async function answerRequest(requester: string, approved: boolean): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await answerFollowRequest(c.pdsClient, c.did, requester, approved)
  incoming.set(
    'me',
    (incoming.get('me', false) ?? []).filter((r) => r.requester !== requester),
  )
  void incoming.refresh('me')
  if (approved) void followers.refresh('me')
}

const requested = keyed(60_000, (c, subject) => isFollowRequested(c.pdsClient, subject))

/** Whether your request to follow `subject` privately is waiting; unknown reads as not. */
export function followRequested(subject: string): boolean {
  const me = getCurrentClients()?.did
  return !!requested.get(subject, umbraeReadable() && subject !== me)
}

/** Ask to see `subject`'s followers-only posts, or withdraw the request. */
export async function setFollowRequest(subject: string, on: boolean): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  if (on) await requestToFollow(c.pdsClient, subject)
  else await cancelFollowRequest(c.pdsClient, subject)
  requested.set(subject, on)
}

/* ---- Followers-only profiles ---- */

const profiles = keyed(60_000, async (c, did) => (await getHiddenProfiles(c.pdsClient, [did])).get(did) ?? null)

/**
 * `did`'s Umbrae profile as prism shows it to you, null for none; undefined
 * until read. Your own is read from your server instead, so a save shows at
 * once (prism has it only after its next sync of your followers group).
 */
export function hiddenProfile(did: string | undefined): HiddenProfile | null | undefined {
  if (!did) return undefined
  if (did === getCurrentClients()?.did && umbraeAvailable()) {
    const r = ownHiddenProfile()
    if (r !== undefined) return r ? fromRecord(did, r) : (profiles.get(did, umbraeReadable()) ?? null)
  }
  return profiles.get(did, umbraeReadable())
}

const cidOf = (v: unknown) => {
  try {
    return v && typeof v === 'object' ? getBlobCidString(v as BlobRef) : undefined
  } catch {
    return undefined
  }
}
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

/** Your own record in prism's shape (images as CIDs). */
function fromRecord(did: string, r: Record<string, unknown>): HiddenProfile {
  const links = Array.isArray(r.links) ? (r.links as {url?: unknown; title?: unknown; icon?: unknown}[]) : undefined
  return {
    did,
    displayName: text(r.displayName),
    description: text(r.description),
    pronouns: text(r.pronouns),
    website: text(r.website),
    avatar: cidOf(r.avatar),
    banner: cidOf(r.banner),
    pronounSets: Array.isArray(r.pronounSets) ? (r.pronounSets as {forms: string[]}[]) : undefined,
    pronounDisplayMode: text(r.pronounDisplayMode),
    links: links?.flatMap((l) => (typeof l.url === 'string' ? [{url: l.url, title: text(l.title), icon: cidOf(l.icon)}] : [])),
    avatarAlt: text(r.avatarAlt),
    bannerAlt: text(r.bannerAlt),
  }
}

/*
 * Images as in-memory URLs: a CID never changes, so read once. Through
 * prism; your own also straight from your PDS when prism doesn't serve it
 * (not synced yet, or the copy's audience isn't served there yet).
 */
const images = keyed(Number.POSITIVE_INFINITY, async (c, key) => {
  const [did, cid] = key.split(' ')
  try {
    return await getHiddenProfileImage(c.pdsClient, did!, cid!)
  } catch (e) {
    if (did !== c.did) throw e
    return ownBlobUrl(c, cid!)
  }
})

/*
 * One of your own profile's pictures, read from your PDS with your session:
 * `com.atproto.space.getBlob` in the space of a copy that refers to it (a
 * space's blob is served only while a record there refers to it, and never
 * by the public `sync.getBlob`).
 */
async function ownBlobUrl(c: Clients, cid: string): Promise<string> {
  const copies = own.get('me', true) ?? (await readOwnProfileScopes(c.pdsClient, c.did, {communities: untrack(myCommunities)?.map((x) => x.space) ?? []}))
  const refers = (copy: ProfileCopy) => {
    const r = copy.record as {avatar?: unknown; banner?: unknown; links?: {icon?: unknown}[]}
    return [r.avatar, r.banner, ...(Array.isArray(r.links) ? r.links.map((l) => l?.icon) : [])].some((b) => cidOf(b) === cid)
  }
  for (const copy of copies.filter(refers)) {
    let space: string
    try {
      space = profileScopeSpace(c.did, copy.scope).toString()
    } catch {
      continue
    }
    const q = new URLSearchParams({space, repo: c.did, cid})
    const res = await c.pdsClient.agent.fetchHandler(`/xrpc/com.atproto.space.getBlob?${q}`, {method: 'GET'})
    if (res.ok) return URL.createObjectURL(await res.blob())
  }
  throw new Error('Your PDS didn’t return the picture.')
}

/** A followers-only profile's image, once read. */
export function hiddenProfileImage(did: string, cid: string | undefined): string | undefined {
  return cid ? images.get(`${did} ${cid}`, true) : undefined
}

/* Your Umbrae profile's copies, one per audience (v0.7.0), read from your server. */
const own = keyed(60_000, (c) => readOwnProfileScopes(c.pdsClient, c.did, {communities: untrack(myCommunities)?.map((x) => x.space) ?? []}))

/* The managing app for "everyone with Umbrae", once the serving app says it offers one. */
const everyoneApp = createRoot(() => {
  const [app, setApp] = createSignal<string | null>()
  return {app, setApp}
})
let everyoneAsked = false
/** Whether a profile for everyone with Umbrae can be made here; undefined while asked. */
export function everyoneAvailable(): boolean | undefined {
  if (!everyoneAsked && umbraeAvailable()) {
    everyoneAsked = true
    void servingManagingApp().then(
      (a) => everyoneApp.setApp(a ?? null),
      () => everyoneApp.setApp(null),
    )
  }
  const a = everyoneApp.app()
  return a === undefined ? undefined : !!a
}

const stamp = (r: Record<string, unknown>) => String(r.updatedAt ?? r.createdAt ?? '')

/** Your Umbrae profile's copies; undefined until read. */
export function ownProfileScopes(): ProfileCopy[] | undefined {
  return own.get('me', umbraeAvailable())
}

/** Your Umbrae profile as last saved (the newest copy; every copy holds the same), null for none. */
export function ownHiddenProfile(): Record<string, unknown> | null | undefined {
  const copies = ownProfileScopes()
  if (!copies) return copies
  return copies.reduce<Record<string, unknown> | null>((best, c) => (!best || stamp(c.record) > stamp(best) ? c.record : best), null)
}

/** Read your own copies again (opening the editor). */
export function readOwnProfile(): Promise<unknown> {
  return own.refresh('me')
}

export type {ProfileScope}
export {profileScopeKey}

/** Save your Umbrae profile to each audience in `on`, deleting the copy in each one you turned off; then show it. */
export async function saveOwnHiddenProfile(input: HiddenProfileInput, on: ProfileScope[]): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  const keys = new Set(on.map(profileScopeKey))
  const off = (ownProfileScopes() ?? []).map((x) => x.scope).filter((x) => !keys.has(profileScopeKey(x)))
  await saveHiddenProfileScopes(c.pdsClient, c.did, input, {on, off})
  await own.refresh('me')
  /* prism takes the change at its next sync: read its view again then. */
  void profiles.refresh(c.did)
  for (const ms of [5_000, 20_000, 60_000]) setTimeout(() => void profiles.refresh(c.did), ms)
}

/** Upload a picture for the Umbrae profile: an ordinary blob, referenced only from the hidden record. */
export async function uploadHiddenProfileImage(path: string, mime: string): Promise<unknown> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  const {blob} = await uploadBlob(c.pdsClient, path, mime)
  /* Shown from here at once, rather than waiting for prism to serve it. */
  const cid = cidOf(blob)
  if (cid) images.set(`${c.did} ${cid}`, path)
  return blob
}

/** Turn the Umbrae profile off: every copy is deleted, so no one sees it. */
export async function deleteOwnHiddenProfile(): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await saveHiddenProfileScopes(c.pdsClient, c.did, {}, {on: [], off: (ownProfileScopes() ?? []).map((x) => x.scope)})
  own.set('me', [])
  profiles.set(c.did, null)
}

/* ---- Following privately ---- */

/*
 * Following someone privately (a `tools.umbrae.follow` in your Only me
 * group): only you know, and their public posts join your Following feed.
 * the shared `umbrae/follows.ts` keeps them; this tells the views when they change.
 */
const followsVersion = createRoot(() => {
  const [v, setV] = createSignal(0)
  subscribeHiddenFollows(() => setV((n) => n + 1))
  return v
})

/** Whether you follow `did` privately; undefined until your follows are read. */
export function followsPrivately(did: string): boolean | undefined {
  followsVersion()
  return isFollowingHidden(getCurrentClients()?.did, did)
}

export async function setFollowPrivately(did: string, on: boolean): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  if (on) await followHidden(c.pdsClient, did)
  else await unfollowHidden(c.pdsClient, did)
}
