import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  type CommunityDetail,
  CommunityError,
  type CommunityMembership,
  type CommunityRef,
  getCommunity,
  getMyCommunities,
  joinCommunity,
  leaveCommunity,
  rememberCommunity,
} from '#/horizon/umbrae/communities'
import {type CommunityFeedView, listCommunityFeeds} from '#/horizon/umbrae/feeds'
import {communitySkey} from '#/horizon/umbrae/rules/community-key'
import {communitySpace} from '#/horizon/umbrae/rules/space'
import {SpaceRef} from '#/horizon/umbrae/rules/uri'

import {umbraeReadable} from '../horizon/umbrae'

/*
 * Umbrae communities (v0.8.0): a community is a membership its app keeps,
 * named {app, key}; there's no community account. You write in your own
 * space for each community (made on your first post there); everything is
 * read through the community's app. Kept in memory for the signed-in
 * account only.
 */
const STALE_MS = 60_000

/** A community you're in, with your own space for it and its space key (every member's space for it has the same key). */
export type MyCommunity = CommunityMembership & {
  /** `<app> <key>`: one community, for sets and comparisons. */
  id: string
  /** Your own space for it: where your posts, feeds and lists for it go. */
  space: string
  skey: string
}

export const communityId = (ref: CommunityRef) => `${ref.app} ${ref.key}`

const store = createRoot(() => {
  const [mine, setMine] = createSignal<MyCommunity[]>()
  const [authorFeeds, setAuthorFeeds] = createSignal<CommunityFeedView[]>()
  return {mine, setMine, authorFeeds, setAuthorFeeds}
})

let forDid: string | undefined
let mineAt = 0
let mineReading = false
let feedsAt = 0
let feedsReading = false

function sameAccount() {
  const did = getCurrentClients()?.did
  if (did !== forDid) {
    forDid = did
    mineAt = feedsAt = 0
    store.setMine(undefined)
    store.setAuthorFeeds(undefined)
  }
}

function withSpace(did: string, m: CommunityMembership): MyCommunity[] {
  const s = communitySpace(did, m.community)
  if (!s.ok) return []
  rememberCommunity(m.community)
  return [{...m, id: communityId(m.community), space: s.value.toString(), skey: communitySkey(m.community)}]
}

/** The communities you're in; undefined until read. An empty list when nothing serves them yet. */
export function myCommunities(): MyCommunity[] | undefined {
  sameAccount()
  if (umbraeReadable() && !mineReading && Date.now() - mineAt > STALE_MS) void refreshMyCommunities()
  return store.mine()
}

export async function refreshMyCommunities(): Promise<void> {
  const c = getCurrentClients()
  if (!c) return
  mineReading = true
  mineAt = Date.now()
  try {
    const list = await getMyCommunities(c.pdsClient)
    if (getCurrentClients()?.did === c.did) store.setMine(list.flatMap((m) => withSpace(c.did, m)))
  } catch {
    if (getCurrentClients()?.did === c.did && !store.mine()) store.setMine([])
  } finally {
    mineReading = false
  }
}

/** The communities you can post in (writers). */
export function postableCommunities(): MyCommunity[] {
  return (myCommunities() ?? []).filter((c) => c.role === 'writer')
}

/**
 * A community you're in, from any member's space for it (the key is the same
 * for every member), your own space, or its id.
 */
export function myCommunity(ref: string | undefined): MyCommunity | undefined {
  if (!ref) return undefined
  const list = store.mine() ?? []
  const byId = list.find((c) => c.id === ref || c.space === ref)
  if (byId) return byId
  const parsed = SpaceRef.parse(ref)
  return parsed.ok ? list.find((c) => c.skey === parsed.value.skey) : undefined
}

/** The community feeds you're an author of (the composer's Feeds); undefined until read. */
export function myAuthorFeeds(): CommunityFeedView[] | undefined {
  sameAccount()
  if (umbraeReadable() && !feedsReading && Date.now() - feedsAt > STALE_MS) void refreshAuthorFeeds()
  return store.authorFeeds()
}

export async function refreshAuthorFeeds(): Promise<void> {
  const c = getCurrentClients()
  if (!c) return
  feedsReading = true
  feedsAt = Date.now()
  try {
    const all: CommunityFeedView[] = []
    let cursor: string | undefined
    for (let i = 0; i < 10; i++) {
      const page = await listCommunityFeeds(c.pdsClient, {asAuthor: true, limit: 100, cursor})
      all.push(...page.feeds)
      cursor = page.cursor
      if (!cursor) break
    }
    if (getCurrentClients()?.did === c.did) store.setAuthorFeeds(all)
  } catch {
    if (getCurrentClients()?.did === c.did && !store.authorFeeds()) store.setAuthorFeeds([])
  } finally {
    feedsReading = false
  }
}

/** One community as its app shows it to you. Throws `CommunityError`. */
export function readCommunity(ref: CommunityRef): Promise<CommunityDetail> {
  const c = getCurrentClients()
  if (!c) return Promise.reject(new Error('Signed out.'))
  return getCommunity(c.pdsClient, ref)
}

export async function join(ref: CommunityRef): Promise<'member' | 'requested'> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  const state = await joinCommunity(c.pdsClient, ref)
  void refreshMyCommunities()
  /* Your Umbrae blocks go to its app after joining: say so when it's the first time. */
  if (state === 'member') {
    for (const ms of [3000, 10_000]) setTimeout(() => void import('./umbrae-blocks').then((m) => m.tellBlockNotices()), ms)
  }
  return state
}

/** Leave, withdraw a request, or decline an invitation. */
export async function leave(ref: CommunityRef): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await leaveCommunity(c.pdsClient, ref)
  void refreshMyCommunities()
}

/** What a community call's failure means, in words. */
/** prism's "not found": also what a community that isn't listed answers someone not in it yet. */
export function isCommunityNotFound(e: unknown): boolean {
  return e instanceof CommunityError && e.reason === 'CommunityNotFound'
}

/** prism's "invitation only" on joining. */
export function isJoinClosed(e: unknown): boolean {
  return e instanceof CommunityError && e.reason === 'JoinClosed'
}

export function communityErrorText(e: unknown): string {
  if (e instanceof CommunityError) {
    switch (e.reason) {
      case 'CommunityNotFound':
        return 'This community wasn’t found.'
      case 'NotAllowed':
        return 'Only the community’s moderators can do that.'
      case 'NotAdmitted':
        return 'Umbrae isn’t available to this account yet.'
      case 'JoinClosed':
        return 'This community takes members by invitation only.'
      case 'Removed':
        return 'You were removed from this community.'
      case 'NoRequest':
        return 'There’s no request to answer.'
      case 'InvitationNotPending':
        return 'They’ve already answered this invitation, so it can’t be withdrawn.'
      case 'SpaceNotFound':
        return 'Your space for this community isn’t set up yet. Post there once to set it up.'
      case 'ProfileNotFound':
        return 'Your Umbrae profile wasn’t found.'
      case 'BadRef':
        return 'That isn’t a community’s address.'
    }
  }
  return e instanceof Error && e.message ? e.message : 'Something went wrong.'
}
