/*
 * Records an audience space's authority writes for its audience (Umbrae
 * v0.10.5 and v0.10.6, released as v0.10.6, ddb077c): hidden verifications,
 * hidden feed generators and hidden starter packs, and the opt-outs that
 * leave someone out of a starter pack's reference list.
 *
 * - Reading: through prism, from the spaces the
 *   viewer may see now. Listings page until no cursor comes back: prism
 *   filters after reading a page, so a short or empty page may still carry
 *   one.
 * - A verification is a vouch, never a verified mark: Horizon counts one
 *   only from a verifier the reader trusts, and only while the subject's
 *   public handle and display name still match (`verificationHolds`).
 * - A generator's skeleton comes from the service it names, through the
 *   PDS with `atproto-proxy` set to it; only a generator naming the serving
 *   app is asked (`getHiddenFeedSkeleton`).
 * - Writing: in the account's own group, followers, everyone or community
 *   space (a community's only for writers, made and announced first), and an
 *   opt-out in the list's own space, in the account's own repo. Each record
 *   is checked by Umbrae's rules first; the space is handed to prism after.
 */

import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'
import {t} from '@lingui/core/macro'
import {CID} from 'multiformats/cid'

import {nextTidStr} from '#/horizon/tid-clock'
import {handToPrism} from './handoff'
import {pdsQuery} from './pds'
import {UMBRAE_METHODS, umbraeCall, UmbraeCallError} from './prism'
import {servingManagingApp} from './profile-scopes'
import {createSpaceRecord, deleteSpaceRecord} from './protocol'
import {
  type CommunityRef,
  communitySkey,
  isServiceRef,
  readCommunityRef,
} from './rules/community-key'
import {
  BSKY_VERIFICATION,
  FEED_GENERATOR,
  FEED_GET_SKELETON,
  LIST,
  LIST_OPT_OUT,
  POST,
  STARTERPACK,
} from './rules/lexicons'
import {type BlobRef} from './rules/social'
import {isValidDid, SpaceRecordUri, type SpaceRef} from './rules/uri'
import {validateRecord} from './rules/validate'

/** A write that can't be made; carries a message. */
export class AudienceRecordError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AudienceRecordError'
  }
}

/** At most this many pages of a listing are read. */
const MAX_PAGES = 20

/** The fields every served record view has. */
export type AudienceRecordView = {
  uri: string
  cid: string
  space: string
  /** `group`, `followers`, `community` or `everyone`. */
  audience: string
  creator: {did: string; handle: string}
  indexedAt: string
  /** When the space is a community's. */
  community?: CommunityRef
}

export type VerificationView = AudienceRecordView & {
  subject: string
  handle: string
  displayName: string
  createdAt: string
}

export type FeedGeneratorView = AudienceRecordView & {
  /** The `did#serviceId` that answers for it. */
  service: string
  displayName: string
  description?: string
  avatar?: BlobRef
  contentMode?: string
  labels: string[]
  createdAt: string
}

export type StarterPackView = AudienceRecordView & {
  name: string
  description?: string
  /** The pack's list, in the same repo and space. */
  list?: string
  /** Up to 3 feed addresses. */
  feeds: string[]
  createdAt: string
}

export type ListOptOutView = {
  uri: string
  cid: string
  space: string
  /** The list opted out of. */
  list: string
  createdAt: string
}

const AUDIENCES = ['group', 'followers', 'community', 'everyone']

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

function isCid(v: unknown): v is string {
  if (typeof v !== 'string') return false
  try {
    CID.parse(v)
    return true
  } catch {
    return false
  }
}

/**
 * The common fields, checked: an address of `collection` in the space it
 * says, a CID, a known audience, a creator who is the address's author, and
 * a community only when it's the space's own.
 */
function baseView(
  raw: unknown,
  collection: string,
): AudienceRecordView | undefined {
  const v = (raw ?? {}) as Record<string, unknown>
  const uri =
    typeof v.uri === 'string' ? SpaceRecordUri.parse(v.uri) : undefined
  if (!uri?.ok || uri.value.collection !== collection) return undefined
  if (!isCid(v.cid)) return undefined
  const space = uri.value.space.toString()
  if (v.space !== undefined && v.space !== space) return undefined
  const audience = str((v.audience as {kind?: unknown} | undefined)?.kind)
  if (!audience || !AUDIENCES.includes(audience)) return undefined
  const creator = (v.creator ?? {}) as {did?: unknown; handle?: unknown}
  if (creator.did !== uri.value.author) return undefined
  let community: CommunityRef | undefined
  if (v.community !== undefined) {
    try {
      community = readCommunityRef(v.community)
    } catch {
      return undefined
    }
    if (uri.value.space.skey !== communitySkey(community)) return undefined
  }
  return {
    uri: uri.value.toString(),
    cid: v.cid,
    space,
    audience,
    creator: {
      did: uri.value.author,
      handle: str(creator.handle) ?? 'handle.invalid',
    },
    indexedAt: str(v.indexedAt) ?? '',
    ...(community ? {community} : {}),
  }
}

function avatarOf(v: unknown): BlobRef | undefined {
  const a = (v ?? {}) as {cid?: unknown; mimeType?: unknown; size?: unknown}
  return isCid(a.cid) &&
    typeof a.mimeType === 'string' &&
    ['image/png', 'image/jpeg', 'image/webp'].includes(a.mimeType) &&
    typeof a.size === 'number' &&
    Number.isInteger(a.size) &&
    a.size >= 0 &&
    a.size <= 1_000_000
    ? {cid: a.cid, mimeType: a.mimeType, size: a.size}
    : undefined
}

export function parseVerificationView(
  raw: unknown,
): VerificationView | undefined {
  const base = baseView(raw, BSKY_VERIFICATION)
  if (!base) return undefined
  const v = raw as Record<string, unknown>
  if (
    typeof v.subject !== 'string' ||
    !isValidDid(v.subject) ||
    v.subject === base.creator.did ||
    typeof v.handle !== 'string' ||
    typeof v.displayName !== 'string'
  ) {
    return undefined
  }
  return {
    ...base,
    subject: v.subject,
    handle: v.handle,
    displayName: v.displayName,
    createdAt: str(v.createdAt) ?? '',
  }
}

export function parseFeedGeneratorView(
  raw: unknown,
): FeedGeneratorView | undefined {
  const base = baseView(raw, FEED_GENERATOR)
  if (!base) return undefined
  const v = raw as Record<string, unknown>
  const displayName = str(v.displayName)
  if (
    typeof v.service !== 'string' ||
    !isServiceRef(v.service) ||
    !displayName
  ) {
    return undefined
  }
  const avatar = avatarOf(v.avatar)
  return {
    ...base,
    service: v.service,
    displayName,
    ...(str(v.description) ? {description: str(v.description)} : {}),
    ...(avatar ? {avatar} : {}),
    ...(str(v.contentMode) ? {contentMode: str(v.contentMode)} : {}),
    labels: Array.isArray(v.labels)
      ? v.labels.filter((l): l is string => typeof l === 'string')
      : [],
    createdAt: str(v.createdAt) ?? '',
  }
}

export function parseStarterPackView(
  raw: unknown,
): StarterPackView | undefined {
  const base = baseView(raw, STARTERPACK)
  if (!base) return undefined
  const v = raw as Record<string, unknown>
  const name = str(v.name)
  if (!name) return undefined
  // The list is in the pack's own repo and space.
  const list =
    typeof v.list === 'string' ? SpaceRecordUri.parse(v.list) : undefined
  const pack = SpaceRecordUri.parse(base.uri)
  const ownList =
    list?.ok &&
    pack.ok &&
    list.value.collection === LIST &&
    list.value.author === pack.value.author &&
    list.value.space.equals(pack.value.space)
      ? list.value.toString()
      : undefined
  return {
    ...base,
    name,
    ...(str(v.description) ? {description: str(v.description)} : {}),
    ...(ownList ? {list: ownList} : {}),
    feeds: Array.isArray(v.feeds)
      ? v.feeds.filter((f): f is string => typeof f === 'string').slice(0, 3)
      : [],
    createdAt: str(v.createdAt) ?? '',
  }
}

export function parseListOptOutView(raw: unknown): ListOptOutView | undefined {
  const v = (raw ?? {}) as Record<string, unknown>
  const uri =
    typeof v.uri === 'string' ? SpaceRecordUri.parse(v.uri) : undefined
  if (!uri?.ok || uri.value.collection !== LIST_OPT_OUT || !isCid(v.cid)) {
    return undefined
  }
  const list = str(v.list)
  if (!list) return undefined
  return {
    uri: uri.value.toString(),
    cid: v.cid,
    space: uri.value.space.toString(),
    list,
    createdAt: str(v.createdAt) ?? '',
  }
}

type Scope = {space?: string; community?: string}

/** Every page of a listing, each item parsed; unreadable ones left out. */
async function listAll<T>(
  pds: Client,
  method: (typeof UMBRAE_METHODS)[keyof typeof UMBRAE_METHODS],
  key: string,
  body: Record<string, unknown>,
  parse: (raw: unknown) => T | undefined,
): Promise<T[]> {
  const out: T[] = []
  let cursor: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await umbraeCall<Record<string, unknown>>(pds, method, {
      method: 'POST',
      body: {...body, limit: 100, ...(cursor ? {cursor} : {})},
    })
    const items = answer[key]
    if (Array.isArray(items)) {
      for (const raw of items) {
        const item = parse(raw)
        if (item) out.push(item)
      }
    }
    cursor = typeof answer.cursor === 'string' ? answer.cursor : undefined
    if (!cursor) break
  }
  return out
}

function scopeBody({space, community}: Scope) {
  return {...(space ? {space} : {}), ...(community ? {community} : {})}
}

/**
 * Hidden verifications you may see: in one space, one community (by key),
 * or of one `subject`. Each is a vouch to its audience.
 */
export function listHiddenVerifications(
  pds: Client,
  {subject, ...scope}: Scope & {subject?: string} = {},
): Promise<VerificationView[]> {
  return listAll(
    pds,
    UMBRAE_METHODS.getVerifications,
    'verifications',
    {...scopeBody(scope), ...(subject ? {subject} : {})},
    parseVerificationView,
  )
}

/**
 * Whether a verification counts for a reader: by a verifier the reader
 * trusts, and while the subject's current public handle and display name
 * match what was vouched for. Otherwise it's a plain vouch.
 */
export function verificationHolds(
  v: VerificationView,
  trusted: (verifier: string) => boolean,
  subject: {handle?: string; displayName?: string},
): boolean {
  return (
    trusted(v.creator.did) &&
    subject.handle === v.handle &&
    (subject.displayName ?? '') === v.displayName
  )
}

/** Hidden feed generators you may see, in one space or community. */
export function listHiddenFeedGenerators(
  pds: Client,
  scope: Scope = {},
): Promise<FeedGeneratorView[]> {
  return listAll(
    pds,
    UMBRAE_METHODS.getFeedGenerators,
    'feeds',
    scopeBody(scope),
    parseFeedGeneratorView,
  )
}

/** Hidden starter packs you may see, in one space or community. */
export function listHiddenStarterPacks(
  pds: Client,
  scope: Scope = {},
): Promise<StarterPackView[]> {
  return listAll(
    pds,
    UMBRAE_METHODS.getStarterPacks,
    'starterPacks',
    scopeBody(scope),
    parseStarterPackView,
  )
}

/** At most this many accounts in a pack (prism's limit). */
const MAX_PACK_ACCOUNTS = 150

/**
 * One hidden starter pack and the accounts it shows you, in its list's
 * order, without the reference list's opters. Undefined when it's missing
 * or you can't see it (prism doesn't tell them apart).
 */
export async function getHiddenStarterPack(
  pds: Client,
  pack: string,
): Promise<(StarterPackView & {accounts: string[]}) | undefined> {
  let out: {starterPack?: unknown}
  try {
    out = await umbraeCall<{starterPack?: unknown}>(
      pds,
      UMBRAE_METHODS.getStarterPack,
      {method: 'POST', body: {pack}},
    )
  } catch (error) {
    if (error instanceof UmbraeCallError && error.error === 'NotFound') {
      return undefined
    }
    throw error
  }
  const view = parseStarterPackView(out.starterPack)
  if (!view || view.uri !== pack) return undefined
  const raw = (out.starterPack as {accounts?: unknown}).accounts
  const accounts = Array.isArray(raw)
    ? [
        ...new Set(
          raw.filter(
            (d): d is string => typeof d === 'string' && isValidDid(d),
          ),
        ),
      ].slice(0, MAX_PACK_ACCOUNTS)
    : []
  return {...view, accounts}
}

/** Your own list opt-outs, in spaces you can still see. */
export function listOwnListOptOuts(pds: Client): Promise<ListOptOutView[]> {
  return listAll(
    pds,
    UMBRAE_METHODS.getListOptOuts,
    'optOuts',
    {},
    parseListOptOutView,
  )
}

/**
 * One page of a hidden feed generator's posts (their addresses, newest
 * first), from the service it names, through your PDS. Only a generator
 * naming the serving app is asked; for any other, undefined, since it
 * would only answer `UnknownFeed`.
 */
export async function getHiddenFeedSkeleton(
  pds: Client,
  generator: {uri: string; service: string},
  {limit, cursor}: {limit?: number; cursor?: string} = {},
): Promise<{posts: string[]; cursor?: string} | undefined> {
  const serving = await servingManagingApp()
  if (!serving || generator.service !== serving) return undefined
  const out = await pdsQuery<{feed?: unknown; cursor?: unknown}>(
    pds,
    FEED_GET_SKELETON,
    {
      feed: generator.uri,
      ...(limit ? {limit: String(limit)} : {}),
      ...(cursor ? {cursor} : {}),
    },
    {proxy: generator.service},
  )
  const posts = Array.isArray(out.feed)
    ? [
        ...new Set(
          out.feed.flatMap(item => {
            const post = (item as {post?: unknown} | null)?.post
            const parsed =
              typeof post === 'string' ? SpaceRecordUri.parse(post) : undefined
            return parsed?.ok && parsed.value.collection === POST
              ? [parsed.value.toString()]
              : []
          }),
        ),
      ]
    : []
  return {
    posts,
    ...(typeof out.cursor === 'string' && out.cursor
      ? {cursor: out.cursor}
      : {}),
  }
}

/** Write `record` at a new TID in `space`, in your repo, checked first. */
async function writeRecord(
  pds: Client,
  space: SpaceRef,
  collection: string,
  record: Record<string, unknown>,
  failure: string,
): Promise<{uri: string; cid?: string}> {
  const did = pds.assertDid
  const rkey = nextTidStr(did)
  const uri = space.record(did, collection, rkey)
  if (!uri.ok) throw new AudienceRecordError(failure)
  try {
    validateRecord(uri.value, record)
  } catch {
    throw new AudienceRecordError(failure)
  }
  const out = await createSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection,
    rkey,
    record,
  })
  handToPrism(pds, space.toString())
  return {uri: uri.value.toString(), ...(out?.cid ? {cid: out.cid} : {})}
}

/**
 * Vouch for `subject` to one of your audiences (a group, followers,
 * everyone or your community space), with their handle and display name as
 * they are now.
 */
export function createHiddenVerification(
  pds: Client,
  space: SpaceRef,
  subject: {did: string; handle: string; displayName: string},
) {
  return writeRecord(
    pds,
    space,
    BSKY_VERIFICATION,
    {
      $type: BSKY_VERIFICATION,
      subject: subject.did,
      handle: subject.handle,
      displayName: subject.displayName,
      createdAt: toDatetimeString(new Date()),
    },
    t`That verification can’t be made.`,
  )
}

/**
 * Make a hidden feed generator for one of your audiences, answered by
 * `service` (in a community, its app; in your everyone space, its managing
 * app; in a group or followers, any).
 */
export function createHiddenFeedGenerator(
  pds: Client,
  space: SpaceRef,
  input: {
    service: string
    displayName: string
    description?: string
    avatar?: BlobRef
  },
) {
  return writeRecord(
    pds,
    space,
    FEED_GENERATOR,
    {
      $type: FEED_GENERATOR,
      service: input.service,
      displayName: input.displayName.trim(),
      ...(input.description?.trim()
        ? {description: input.description.trim()}
        : {}),
      ...(input.avatar
        ? {
            avatar: {
              $type: 'blob',
              ref: {$link: input.avatar.cid},
              mimeType: input.avatar.mimeType,
              size: input.avatar.size,
            },
          }
        : {}),
      createdAt: toDatetimeString(new Date()),
    },
    t`That feed can’t be made.`,
  )
}

/**
 * Make a hidden starter pack for one of your audiences: `list` is the key
 * of your reference or curate list in the same space; `feeds` up to 3 of
 * your generators there (in a community, the community's feeds too).
 */
export function createHiddenStarterPack(
  pds: Client,
  space: SpaceRef,
  input: {
    name: string
    description?: string
    list: string
    feeds?: {uri: string; cid: string}[]
  },
) {
  return writeRecord(
    pds,
    space,
    STARTERPACK,
    {
      $type: STARTERPACK,
      name: input.name.trim(),
      ...(input.description?.trim()
        ? {description: input.description.trim()}
        : {}),
      list: input.list,
      ...(input.feeds?.length
        ? {feeds: input.feeds.map(f => ({uri: f.uri, cid: f.cid}))}
        : {}),
      createdAt: toDatetimeString(new Date()),
    },
    t`That starter pack can’t be made.`,
  )
}

/**
 * Ask to be left out of a hidden reference list's starter packs: an
 * opt-out in the list's own space, in your own repo. In a community, it
 * goes in your own space for it.
 */
export function optOutOfHiddenList(
  pds: Client,
  list: {uri: string; cid: string},
  space?: SpaceRef,
) {
  const target = SpaceRecordUri.parse(list.uri)
  if (!target.ok || target.value.collection !== LIST) {
    throw new AudienceRecordError(t`That list can’t be opted out of.`)
  }
  return writeRecord(
    pds,
    space ?? target.value.space,
    LIST_OPT_OUT,
    {
      $type: LIST_OPT_OUT,
      subject: {uri: list.uri, cid: list.cid},
      createdAt: toDatetimeString(new Date()),
    },
    t`That list can’t be opted out of.`,
  )
}

/**
 * Delete one of your verifications, generators, starter packs or opt-outs.
 */
export async function deleteAudienceRecord(pds: Client, uri: string) {
  const parsed = SpaceRecordUri.parse(uri)
  const kinds: string[] = [
    BSKY_VERIFICATION,
    FEED_GENERATOR,
    STARTERPACK,
    LIST_OPT_OUT,
  ]
  if (
    !parsed.ok ||
    parsed.value.author !== pds.assertDid ||
    !kinds.includes(parsed.value.collection)
  ) {
    throw new AudienceRecordError(t`That can’t be deleted.`)
  }
  await deleteSpaceRecord(pds, {
    space: parsed.value.space.toString(),
    repo: parsed.value.author,
    collection: parsed.value.collection,
    rkey: parsed.value.rkey,
  })
  handToPrism(pds, parsed.value.space.toString())
}
