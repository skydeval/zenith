/*
 * Communities: feeds and list subscriptions. Ported from Umbrae v0.7.0
 * (`umbrae-lexicons/src/community.rs`, commit ebffcb8), as v0.8.0 has them
 * (8635cfc); the ref and its space key are in `community-key.ts`. Tests in
 * `__tests__/community-test.ts`.
 *
 * A community is a membership kept by a managing app, named by `{app,
 * key}`, with no account. Each writer keeps its records for it in their
 * own space (key `communitySkey(ref)`): posts, replies, likes, reposts,
 * quotes, feeds, gates and shared lists. The app reads those spaces and
 * assembles the community.
 *
 * - `tools.umbrae.feed`: by a writer, in their own community space. It
 *   names who may send posts to it; posts in any member's space for the
 *   same community name it in `feeds`.
 * - `tools.umbrae.listSubscription`: in the subscriber's own only-me
 *   space, naming a `tools.umbrae.list` in any Umbrae space, a list
 *   space's `self` or (v0.10.3) a public `app.bsky.graph.list`, with the
 *   `action` a mod list applies with (v0.10.0, 2ad3b0a).
 * - `tools.umbrae.feedGenerator` (v0.10.5): by an audience space's
 *   authority, naming the service that answers `getFeedSkeleton` for it.
 */

import {isCommunitySkey, isServiceRef} from './community-key'
import {BSKY_LIST, LIST, SELF_RKEY, SPACE_TYPE} from './lexicons'
import {isSharedList, type ListAction, listAction} from './list'
import {type BlobRef, imageBlob} from './social'
import {isValidDid, isValidTid, type SpaceRecordUri} from './uri'
import {
  datetime,
  facets,
  Invalid,
  isAudienceSpace,
  mentionsSpaceUri,
  selfLabels,
  string,
  type StrongRef,
  strongRef,
} from './validate'

export {
  type CommunityRef,
  communityRef,
  communitySkey,
  isCommunityKey,
  isCommunitySkey,
  isServiceRef,
  readCommunityRef,
  sameCommunity,
} from './community-key'

type Obj = Record<string, unknown>

/** At most this many accounts on a feed's author list. */
export const MAX_FEED_AUTHORS = 5000
/** At most this many feeds one post is sent to. */
export const MAX_FEEDS_PER_POST = 3

/** An author-driven feed in a community. */
export type Feed = {
  name: string
  description: string | undefined
  avatar: BlobRef | undefined
  /** Who may send posts to it. */
  authors: string[]
  createdAt: string
}

/**
 * A hidden feed generator (v0.10.5): by an audience space's authority,
 * naming the service that answers `tools.umbrae.feed.getFeedSkeleton` for
 * it. Which service may answer depends on the space; validation sees only
 * the key, so readers check it with `generatorServiceOk`.
 */
export type FeedGenerator = {
  /** A `did#serviceId` service ref. */
  service: string
  displayName: string
  description: string | undefined
  avatar: BlobRef | undefined
  contentMode: string | undefined
  /** Self-label values. */
  labels: string[]
  createdAt: string
}

export function feedGenerator(m: Obj, uri: SpaceRecordUri): FeedGenerator {
  const space = uri.space
  if (!isAudienceSpace(space) || uri.author !== space.authority) {
    throw new Invalid(
      'a feed generator is by the authority of a group, followers, community or everyone space',
    )
  }
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  if (mentionsSpaceUri(m)) {
    throw new Invalid('a feed generator names no hidden record')
  }
  if (typeof m.service !== 'string' || !isServiceRef(m.service)) {
    throw new Invalid('a feed generator’s service is a did#serviceId reference')
  }
  facets(m.descriptionFacets)
  if (m.contentMode !== undefined && typeof m.contentMode !== 'string') {
    throw new Invalid('contentMode must be a string')
  }
  const displayName = string(m, 'displayName', 1, 240, 24)
  if (displayName === undefined) {
    throw new Invalid('a feed generator needs a displayName')
  }
  return {
    service: m.service,
    displayName,
    description: string(m, 'description', 0, 3000, 300),
    avatar: imageBlob(m.avatar),
    contentMode: m.contentMode,
    labels: selfLabels(m.labels),
    createdAt: datetime(m, 'createdAt'),
  }
}

/** A subscription to a list, the owner's own included. */
export type ListSubscription = {
  /**
   * A `tools.umbrae.list` in a `tools.umbrae.space` space, a list space's
   * `self` record, or (v0.10.3) a public `app.bsky.graph.list`, which
   * `publicListAction` resolves. Matched by URI; the CID is ignored.
   */
  list: StrongRef
  /**
   * How a mod list applies. A mod list with none applies nothing; a legacy
   * list applies its default. Ignored for a curate list.
   */
  action: ListAction | undefined
  createdAt: string
}

export function feed(m: Obj, uri: SpaceRecordUri): Feed {
  if (!isCommunitySkey(uri.space.skey)) {
    throw new Invalid('a feed lives only in a community space')
  }
  if (mentionsSpaceUri(m)) throw new Invalid('a feed names no hidden record')
  const authors = m.authors
  if (!Array.isArray(authors) || authors.length > MAX_FEED_AUTHORS) {
    throw new Invalid('feed authors must be at most 5000 DIDs')
  }
  for (const d of authors) {
    if (typeof d !== 'string' || !isValidDid(d)) {
      throw new Invalid('feed authors must be DIDs')
    }
  }
  const name = string(m, 'name', 1, 640, 64)
  if (name === undefined) throw new Invalid('a feed needs a name')
  return {
    name,
    description: string(m, 'description', 0, 3000, 300),
    avatar: imageBlob(m.avatar),
    authors: authors as string[],
    createdAt: datetime(m, 'createdAt'),
  }
}

export function listSubscription(
  m: Obj,
  uri: SpaceRecordUri,
): ListSubscription {
  const space = uri.space
  if (space.skey !== SELF_RKEY || uri.author !== space.authority) {
    throw new Invalid(
      'a list subscription lives only in its owner’s only-me space',
    )
  }
  const {list: _list, ...rest} = m
  if (mentionsSpaceUri(rest)) {
    throw new Invalid('a list subscription names a hidden record only in list')
  }
  const list = strongRef(m.list)
  const target = list.target
  const ok =
    target.kind === 'hidden'
      ? (target.uri.space.spaceType === SPACE_TYPE &&
          target.uri.collection === LIST) ||
        isSharedList(target.uri)
      : target.uri.collection === BSKY_LIST
  if (!ok) {
    throw new Invalid(
      'a list subscription names a tools.umbrae.list in an Umbrae space, a list space’s self, or a public app.bsky.graph.list',
    )
  }
  return {
    list,
    action: listAction(m.action),
    createdAt: datetime(m, 'createdAt'),
  }
}
