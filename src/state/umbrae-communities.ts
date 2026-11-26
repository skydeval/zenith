import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  type CommunityDetail,
  CommunityError,
  type CommunitySummary,
  getCommunity,
  getMyCommunities,
  joinCommunity,
  leaveCommunity,
} from '#/horizon/umbrae/communities'
import {type CommunityFeedView, listCommunityFeeds} from '#/horizon/umbrae/feeds'

import {umbraeReadable} from '../horizon/umbrae'

/*
 * Umbrae communities (v0.7.0–v0.7.2), as the shared `umbrae/communities.ts`
 * and `feeds.ts` read them: the ones you're in, one community as its
 * managing service shows it to you, and the feeds you can send posts to.
 * Every call goes to the service the community names, never a fixed one.
 * Kept in memory for the signed-in account only.
 */
const STALE_MS = 60_000

const store = createRoot(() => {
  const [mine, setMine] = createSignal<CommunitySummary[]>()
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

/** The communities you're in; undefined until read. An empty list when nothing serves them yet. */
export function myCommunities(): CommunitySummary[] | undefined {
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
    if (getCurrentClients()?.did === c.did) store.setMine(list)
  } catch {
    if (getCurrentClients()?.did === c.did && !store.mine()) store.setMine([])
  } finally {
    mineReading = false
  }
}

/** The communities you can post to (member, with write access). */
export function postableCommunities(): CommunitySummary[] {
  return (myCommunities() ?? []).filter((c) => c.access.write)
}

/** A community you're in, by its space or DID. */
export function myCommunity(ref: string | undefined): CommunitySummary | undefined {
  if (!ref) return undefined
  return (store.mine() ?? []).find((c) => c.space === ref || c.did === ref)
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

/** One community as its managing service shows it to you. Throws `CommunityError`. */
export function readCommunity(did: string): Promise<CommunityDetail> {
  const c = getCurrentClients()
  if (!c) return Promise.reject(new Error('Signed out.'))
  return getCommunity(c.pdsClient, did)
}

export async function join(did: string): Promise<'member' | 'requested'> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  const state = await joinCommunity(c.pdsClient, did)
  void refreshMyCommunities()
  return state
}

/** Leave, withdraw a request, or decline an invitation. */
export async function leave(did: string): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await leaveCommunity(c.pdsClient, did)
  void refreshMyCommunities()
}

/** What a community call's failure means, in words. */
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
      case 'NoManagingApp':
        return 'This community doesn’t say which service runs it. Open it from an invite link.'
    }
  }
  return e instanceof Error && e.message ? e.message : 'Something went wrong.'
}
