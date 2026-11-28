/*
 * Community feeds (Umbrae v0.7.0, as v0.8.0 has them): `tools.umbrae.feed
 * {name, description?, avatar?, authors, createdAt}` records, at a TID
 * key, that a writer keeps in their own space for the community. A post in
 * any member's space for it names the feeds it's sent to (`post.feeds`, at
 * most 3, chosen with `chooseHiddenFeeds`); it shows in a feed while its
 * author is on the feed's current author list.
 *
 * Here: writing your own feeds and reading them back from your own PDS;
 * and, from the serving app (prism, design umbrae-communities-v1), a
 * community's feeds, the feeds you're an author of (for the composer), a
 * feed's author list and its posts. A feed's avatar is
 * `hiddenImageUrl(pds, feed.uri, feed.avatar)`.
 */

import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'
import {t} from '@lingui/core/macro'

import {nextTidStr} from '#/horizon/tid-clock'
import {type CommunityRef, ensureOwnCommunitySpace} from './communities'
import {UmbraePdsError} from './pds'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {
  createSpaceRecord,
  deleteSpaceRecord,
  getSpaceRecord,
  listSpaceRecords,
  putSpaceRecord,
} from './protocol'
import {
  assertServedHere,
  feedItems,
  feedPosts,
  type HiddenFeedPage,
} from './read'
import {type Feed} from './rules/community'
import {communitySkey, readCommunityRef} from './rules/community-key'
import {FEED} from './rules/lexicons'
import {communitySpace, isCommunitySpace} from './rules/space'
import {isValidDid, SpaceRecordUri, type SpaceRef} from './rules/uri'
import {Invalid, validateRecord} from './rules/validate'

/** A feed you wrote, with its address. */
export type CommunityFeed = {
  uri: string
  /** The record's CID, when the PDS gave one; a post's strong ref needs it. */
  cid: string | undefined
  feed: Feed
}

/** The fields you edit. `avatar` is a blob from `uploadBlob`, kept as is. */
export type CommunityFeedInput = {
  name: string
  description?: string
  avatar?: unknown
  /** Who may send posts to it: DIDs, at most 5000. Duplicates are dropped. */
  authors: string[]
}

/** A feed that can't be written; carries a message. */
export class CommunityFeedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CommunityFeedError'
  }
}

/** Your own space for `ref`. Throws `CommunityFeedError`. */
function ownSpaceFor(did: string, ref: CommunityRef): SpaceRef {
  const space = communitySpace(did, ref)
  if (!space.ok) {
    throw new CommunityFeedError(t`Feeds can only be made in a community.`)
  }
  return space.value
}

/** A community space of yours, by its address. Throws `CommunityFeedError`. */
function ownCommunitySpace(did: string, space: SpaceRef): SpaceRef {
  if (!isCommunitySpace(space) || space.authority !== did) {
    throw new CommunityFeedError(t`Feeds can only be made in a community.`)
  }
  return space
}

/** The record for `input`, checked as readers check it. Throws `Invalid`. */
export function feedRecord(
  uri: SpaceRecordUri,
  input: CommunityFeedInput,
  createdAt: string,
): {record: Record<string, unknown>; feed: Feed} {
  const description = input.description?.trim()
  const record: Record<string, unknown> = {
    $type: FEED,
    name: input.name.trim(),
    ...(description ? {description} : {}),
    ...(input.avatar ? {avatar: input.avatar} : {}),
    authors: [...new Set(input.authors)],
    createdAt,
  }
  const read = validateRecord(uri, record)
  if (read?.kind !== 'feed') throw new Invalid('not a feed')
  return {record, feed: read.feed}
}

/**
 * Make a feed in a community, in your own space for it (made and announced
 * to the community's app on first use). Throws `Invalid`,
 * `CommunityFeedError` or `CommunityError`.
 */
export async function createCommunityFeed(
  pds: Client,
  community: CommunityRef,
  input: CommunityFeedInput,
): Promise<CommunityFeed> {
  const did = pds.assertDid
  const ref = ownSpaceFor(did, community)
  const rkey = nextTidStr(did)
  const uri = ref.record(did, FEED, rkey)
  if (!uri.ok) throw new CommunityFeedError(t`That feed can’t be made.`)
  const {record, feed} = feedRecord(
    uri.value,
    input,
    toDatetimeString(new Date()),
  )
  await ensureOwnCommunitySpace(pds, did, community)
  const out = await createSpaceRecord(pds, {
    space: ref.toString(),
    repo: did,
    collection: FEED,
    rkey,
    record,
  })
  return {uri: uri.value.toString(), cid: out?.cid, feed}
}

function ownFeed(pds: Client, feedUri: string): SpaceRecordUri {
  const uri = SpaceRecordUri.parse(feedUri)
  if (
    !uri.ok ||
    uri.value.collection !== FEED ||
    uri.value.author !== pds.assertDid
  ) {
    throw new CommunityFeedError(t`Only your own feeds can be changed.`)
  }
  ownCommunitySpace(pds.assertDid, uri.value.space)
  return uri.value
}

/**
 * Change a feed you made: its name, description, avatar or authors. Taking
 * someone off the authors takes their posts out of the feed (they stay in
 * the community). `createdAt` is kept.
 */
export async function updateCommunityFeed(
  pds: Client,
  feedUri: string,
  input: CommunityFeedInput,
  createdAt: string,
): Promise<CommunityFeed> {
  const uri = ownFeed(pds, feedUri)
  const {record, feed} = feedRecord(uri, input, createdAt)
  const out = await putSpaceRecord(pds, {
    space: uri.space.toString(),
    repo: uri.author,
    collection: FEED,
    rkey: uri.rkey,
    record,
  })
  return {uri: uri.toString(), cid: out?.cid, feed}
}

/** Delete a feed you made. Posts that named it stay in the community. */
export async function deleteCommunityFeed(pds: Client, feedUri: string) {
  const uri = ownFeed(pds, feedUri)
  await deleteSpaceRecord(pds, {
    space: uri.space.toString(),
    repo: uri.author,
    collection: FEED,
    rkey: uri.rkey,
  })
}

/** One of your feeds as your PDS has it, or undefined. */
export async function readOwnCommunityFeed(
  pds: Client,
  feedUri: string,
): Promise<CommunityFeed | undefined> {
  const uri = ownFeed(pds, feedUri)
  try {
    const out = await getSpaceRecord(pds, {
      space: uri.space.toString(),
      repo: uri.author,
      collection: FEED,
      rkey: uri.rkey,
    })
    const read = out.value ? validateRecord(uri, out.value) : undefined
    if (read?.kind !== 'feed') return undefined
    const cid = (out as {cid?: unknown}).cid
    return {
      uri: uri.toString(),
      cid: typeof cid === 'string' ? cid : undefined,
      feed: read.feed,
    }
  } catch (error) {
    if (
      error instanceof UmbraePdsError &&
      (error.error === 'RecordNotFound' || error.status === 404)
    ) {
      return undefined
    }
    if (error instanceof Invalid) return undefined
    throw error
  }
}

/** The feeds you made in a community, newest first, from your own PDS. */
export async function listOwnCommunityFeeds(
  pds: Client,
  community: CommunityRef,
): Promise<CommunityFeed[]> {
  const did = pds.assertDid
  const ref = ownSpaceFor(did, community)
  const found: CommunityFeed[] = []
  let cursor: string | undefined
  for (let page = 0; page < 20; page++) {
    let answer: Awaited<ReturnType<typeof listSpaceRecords>>
    try {
      answer = await listSpaceRecords(pds, {
        space: ref.toString(),
        repo: did,
        collection: FEED,
        limit: 100,
        cursor,
      })
    } catch (error) {
      // No space of yours for it yet: no feeds.
      if (
        error instanceof UmbraePdsError &&
        (error.error === 'SpaceNotFound' || error.status === 404)
      ) {
        break
      }
      throw error
    }
    for (const record of answer.records) {
      const uri = SpaceRecordUri.parse(record.uri)
      if (!uri.ok || !record.value || typeof record.value !== 'object') continue
      try {
        const read = validateRecord(
          uri.value,
          record.value as Record<string, unknown>,
        )
        if (read?.kind === 'feed') {
          found.push({
            uri: uri.value.toString(),
            cid: record.cid,
            feed: read.feed,
          })
        }
      } catch {
        // Not a valid feed: left out.
      }
    }
    cursor = answer.cursor
    if (!cursor) break
  }
  return found.sort((a, b) => (a.uri < b.uri ? 1 : -1))
}

/** Your feeds in `feeds` that list you as an author (for the composer). */
export function feedsAuthoredBy(
  did: string,
  feeds: CommunityFeed[],
): CommunityFeed[] {
  return feeds.filter(f => f.feed.authors.includes(did))
}

/** A community feed, as the serving app shows it. */
export type CommunityFeedView = {
  uri: string
  cid: string
  /** The feed's space: its builder's own space for the community. */
  space: string
  /** The community (v0.8.0), when prism names it; it matches the space. */
  community?: CommunityRef
  creator: string
  name: string
  description?: string
  /** The avatar's CID, for `hiddenImageUrl(pds, uri, avatar)`. */
  avatar?: string
  authorCount: number
  /** Whether you're on its author list, so you can send posts to it. */
  viewer: {author: boolean}
  indexedAt: string
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/** A feed view, checked: a feed in a community space, in that space. */
export function parseFeedView(raw: unknown): CommunityFeedView | undefined {
  const f = (raw ?? {}) as Record<string, unknown>
  const uri = str(f.uri)
  const cid = str(f.cid)
  const space = str(f.space)
  const name = str(f.name)
  const parsed = uri ? SpaceRecordUri.parse(uri) : undefined
  if (
    !uri ||
    !cid ||
    !space ||
    !name ||
    !parsed?.ok ||
    parsed.value.collection !== FEED ||
    !isCommunitySpace(parsed.value.space) ||
    parsed.value.space.toString() !== space
  ) {
    return undefined
  }
  let community: CommunityRef | undefined
  if (f.community !== undefined) {
    try {
      community = readCommunityRef(f.community)
    } catch {
      return undefined
    }
    // The community it names must be the one its space is keyed for.
    if (communitySkey(community) !== parsed.value.space.skey) return undefined
  }
  const viewer = (f.viewer ?? {}) as {author?: unknown}
  return {
    uri,
    cid,
    space,
    ...(community ? {community} : {}),
    creator: str(f.creator) ?? parsed.value.author,
    name,
    ...(str(f.description) ? {description: str(f.description)} : {}),
    ...(str(f.avatar) ? {avatar: str(f.avatar)} : {}),
    authorCount:
      typeof f.authorCount === 'number' && f.authorCount >= 0
        ? f.authorCount
        : 0,
    viewer: {author: viewer.author === true},
    indexedAt: str(f.indexedAt) ?? '',
  }
}

/**
 * Community feeds you can see: one community's with `community` (sent as
 * its key, v0.8.0; only one the serving app manages, else
 * `UmbraeCommunityElsewhereError`), every community's without; only those
 * you're an author of with `asAuthor` (the composer's Feeds).
 */
export async function listCommunityFeeds(
  pds: Client,
  {
    community,
    asAuthor,
    limit,
    cursor,
  }: {
    community?: CommunityRef
    asAuthor?: boolean
    limit?: number
    cursor?: string
  } = {},
): Promise<{feeds: CommunityFeedView[]; cursor?: string}> {
  if (community) await assertServedHere(community)
  const out = await umbraeCall<{feeds?: unknown; cursor?: unknown}>(
    pds,
    UMBRAE_METHODS.getCommunityFeeds,
    {
      method: 'POST',
      body: {
        ...(community ? {community: community.key} : {}),
        ...(asAuthor ? {asAuthor: true} : {}),
        ...(limit ? {limit} : {}),
        ...(cursor ? {cursor} : {}),
      },
    },
  )
  const feeds = Array.isArray(out.feeds)
    ? out.feeds.flatMap(f => {
        const view = parseFeedView(f)
        return view ? [view] : []
      })
    : []
  return {
    feeds,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/** A feed and its current author list. Undefined if malformed. */
export async function getCommunityFeed(
  pds: Client,
  feedUri: string,
): Promise<{feed: CommunityFeedView; authors: string[]} | undefined> {
  const out = await umbraeCall<{feed?: unknown; authors?: unknown}>(
    pds,
    UMBRAE_METHODS.getCommunityFeed,
    {method: 'POST', body: {feed: feedUri}},
  )
  const feed = parseFeedView(out.feed)
  if (!feed) return undefined
  const authors = Array.isArray(out.authors)
    ? out.authors.filter(
        (a): a is string => typeof a === 'string' && isValidDid(a),
      )
    : []
  return {feed, authors}
}

/**
 * One page of a feed's posts: those that name it, by accounts on its
 * current author list, that you may see.
 */
export async function getCommunityFeedPosts(
  pds: Client,
  feedUri: string,
  {limit = 30, cursor}: {limit?: number; cursor?: string} = {},
): Promise<HiddenFeedPage> {
  const page = await umbraeCall<{feed?: unknown; cursor?: string}>(
    pds,
    UMBRAE_METHODS.getFeedPosts,
    {
      method: 'POST',
      body: {feed: feedUri, limit, ...(cursor ? {cursor} : {})},
    },
  )
  return {
    feed: feedPosts(page.feed),
    items: feedItems(page.feed),
    ...(page.cursor ? {cursor: page.cursor} : {}),
  }
}
