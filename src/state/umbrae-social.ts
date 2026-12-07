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
import {followHidden, isFollowingHidden, loadHiddenFollows, subscribeHiddenFollows, unfollowHidden} from '#/horizon/umbrae/follows'
import {
  getHiddenProfileImage,
  getHiddenProfiles,
  type HiddenProfile,
  type HiddenProfileInput,
} from '#/horizon/umbrae/profile'
import {type ProfileCopy, type ProfileScope, profileScopeKey, profileScopeSpace, readOwnProfileScopes, saveHiddenProfileScopes, servingManagingApp} from '#/horizon/umbrae/profile-scopes'
import {
  type Audience,
  audienceKey,
  deleteLegacyCopies,
  deleteOwnProfile,
  getOwnProfileImage,
  listLegacyCopies,
  type OwnProfile,
  readOwnProfile as readOwnProfile_,
  saveOwnProfile,
  updateOwnProfileExtras,
} from '#/horizon/umbrae/own-profile'
import {uploadBlob} from '#/lib/api/upload-blob'

import {umbraeAvailable, umbraeReadable} from '../horizon/umbrae'
import {blobCidOf} from '../lib/blob-cid'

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
      /* Never read yet (at 0) counts as stale even for a store kept for good. */
      if (enabled && !s.reading && (s.at === 0 || Date.now() - s.at > staleMs)) void refresh(key)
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

/*
 * Private account approvals keep the Followers group in step: approving
 * someone for the Private account adds them to the Followers group too.
 */
export async function addToFollowersGroup(dids: string[]): Promise<void> {
  const c = getCurrentClients()
  if (!c || !dids.length) return
  await approveFollowers(c.pdsClient, c.did, dids)
  await followers.refresh('me')
}

export async function removeFromFollowersGroup(dids: string[]): Promise<void> {
  const c = getCurrentClients()
  if (!c || !dids.length) return
  await removeFollowers(c.pdsClient, c.did, dids)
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

/* Records read from your PDS are plain JSON, so their blob refs are `{$link}`. */
const cidOf = blobCidOf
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
    pinnedPost: strongRefOf(r.pinnedPost),
    labels: selfLabelsOf(r.labels),
  }
}

function strongRefOf(v: unknown): {uri: string; cid: string} | undefined {
  const r = v as {uri?: unknown; cid?: unknown} | undefined
  return typeof r?.uri === 'string' && typeof r.cid === 'string' ? {uri: r.uri, cid: r.cid} : undefined
}

function selfLabelsOf(v: unknown): string[] | undefined {
  const values = (v as {values?: {val?: unknown}[]} | undefined)?.values
  const out = Array.isArray(values) ? values.flatMap((l) => (typeof l?.val === 'string' ? [l.val] : [])) : []
  return out.length ? out : undefined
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
  /* The one record: its pictures are in your profile space. */
  if (SINGLE_PROFILE) return getOwnProfileImage(c.pdsClient, c.did, cid)
  const copies = await readOwnProfileScopes(c.pdsClient, c.did)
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

/*
 * Your Umbrae profile. Umbrae v0.7.3–v0.7.4 keep it as ONE record listing its
 * audiences (own-profile.ts); before that, a copy per audience. SINGLE_PROFILE
 * switches Zenith to the one record (on since prism serves profile-space
 * records, umbrae 458ae67).
 */
export const SINGLE_PROFILE = true

/* The copies, as one profile: the newest copy, shown to every audience that has one (the save writes them all alike). */
function fromCopies(copies: ProfileCopy[]): OwnProfile | undefined {
  if (!copies.length) return undefined
  const newest = copies.reduce((best, c) => (stamp(c.record) > stamp(best.record) ? c : best))
  return {record: newest.record, audiences: copies.map((c) => c.scope), fromCopies: true, droppedAudiences: []}
}

const own = keyed(60_000, async (c): Promise<OwnProfile | null> =>
  SINGLE_PROFILE
    ? ((await readOwnProfile_(c.pdsClient, c.did)) ?? null)
    : (fromCopies(await readOwnProfileScopes(c.pdsClient, c.did)) ?? null),
)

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

/** Your Umbrae profile, null for none; undefined until read. */
export function ownProfile(): OwnProfile | null | undefined {
  return own.get('me', umbraeAvailable())
}

/** Your Umbrae profile's record as last saved, null for none. */
export function ownHiddenProfile(): Record<string, unknown> | null | undefined {
  const o = ownProfile()
  return o === undefined ? undefined : (o?.record ?? null)
}

/** Read your own profile again (opening the editor). */
export function readOwnProfile(): Promise<unknown> {
  return own.refresh('me')
}

export type {Audience, ProfileScope}
export {audienceKey, profileScopeKey}

/* After a save: read yours again now, and prism's view as it takes the change. */
async function afterSave(c: Clients) {
  await own.refresh('me')
  void profiles.refresh(c.did)
  for (const ms of [5_000, 20_000, 60_000]) setTimeout(() => void profiles.refresh(c.did), ms)
}

/**
 * Save your Umbrae profile for these audiences. Returns the audiences of old
 * copies that no longer see a profile (moving to the one record), for you to
 * add back or let go before the copies are deleted.
 */
export async function saveOwnHiddenProfile(input: HiddenProfileInput, audiences: Audience[]): Promise<Audience[]> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  if (SINGLE_PROFILE) {
    const {noLongerShown} = await saveOwnProfile(c.pdsClient, c.did, input, audiences)
    await afterSave(c)
    return noLongerShown
  }
  const keys = new Set(audiences.map(audienceKey))
  const off = (ownProfile()?.audiences ?? []).filter((x) => !keys.has(audienceKey(x)))
  await saveHiddenProfileScopes(c.pdsClient, c.did, input, {on: audiences, off})
  await afterSave(c)
  return []
}

/**
 * Pin a post to your Umbrae profile (null unpins it), or set its
 * self-labels (null or [] clears them). Left out, each stays.
 */
export async function setUmbraeProfileExtras(extras: {pinnedPost?: {uri: string; cid: string} | null; labels?: string[] | null}): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await updateOwnProfileExtras(c.pdsClient, c.did, extras)
  await afterSave(c)
}

/** The old copies still stored (after moving to the one record), by audience. */
export async function legacyCopies(): Promise<Audience[]> {
  const c = getCurrentClients()
  if (!c || !SINGLE_PROFILE) return []
  return listLegacyCopies(c.pdsClient, c.did)
}

/** Delete the old copies, once you've confirmed. Returns those that couldn't be deleted yet. */
export async function removeLegacyCopies(): Promise<Audience[]> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  const {left} = await deleteLegacyCopies(c.pdsClient, c.did)
  return left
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

/** Turn the Umbrae profile off: the record (and any old copies) deleted, so no one sees it. Returns copies not deleted yet. */
export async function deleteOwnHiddenProfile(): Promise<Audience[]> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  let left: Audience[] = []
  if (SINGLE_PROFILE) ({left} = await deleteOwnProfile(c.pdsClient, c.did))
  else await saveHiddenProfileScopes(c.pdsClient, c.did, {}, {on: [], off: ownProfile()?.audiences ?? []})
  own.set('me', null)
  profiles.set(c.did, null)
  return left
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
  else {
    /*
     * prism shows one private follow per account, so extra copies (left by
     * retries) come to light one at a time: unfollow until none is left.
     */
    for (let round = 0; round < 5; round++) {
      await unfollowHidden(c.pdsClient, did)
      await loadHiddenFollows(c.pdsClient, c.did)
      if (!isFollowingHidden(c.did, did)) break
    }
  }
}
