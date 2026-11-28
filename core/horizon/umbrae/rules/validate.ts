/*
 * Record validation for Umbrae records. Ported from Umbrae v0.4.2
 * (`umbrae-lexicons/src/validate.rs`, commit 7f37066); tests in
 * `__tests__/validate-test.ts`, and `__tests__/social-test.ts` for the
 * profile, follow and gates (`social.ts`). Horizon runs it on every record before
 * writing it into a group, so what it writes is what readers accept.
 *
 * On top of each lexicon's constraints, these rules keep hidden data inside
 * its group:
 * - a hidden reply parent or root must be in the reply's own group;
 * - a public parent needs a public root (a public post can't reply to a
 *   hidden one);
 * - a like's or repost's subject is a hidden post in its own group, and
 *   nothing else in it names a hidden record;
 * - a record embed (a quote) names a public record or a hidden post in the
 *   quoting post's own group; nothing else in an embed points at a hidden
 *   record;
 * - a group record is the authority's own, at rkey `self`;
 * - a bookmark is the authority's own, in the only-me group (key `self`),
 *   and its subject is a hidden post in any Umbrae group.
 *
 * v0.7.0 (commit ebffcb8): a post in a community may name up to 3 feeds;
 * lists live in any audience space (only-me holds only its owner's); feeds
 * and list subscriptions are in `community.ts`.
 *
 * v0.8.0 (8635cfc): in a community space, "its own group" widens to any
 * space of the same type and community key (`inReach`): each member writes
 * in their own space, so a reply, like, repost, quote or feed names
 * records in others' spaces for the same community.
 */

import {CID} from 'multiformats/cid'
import {countGraphemes} from 'unicode-segmenter/grapheme'

import {
  type Feed,
  feed,
  type ListSubscription,
  listSubscription,
  MAX_FEEDS_PER_POST,
} from './community'
import {isCommunitySkey} from './community-key'
import {
  BOOKMARK,
  EXEMPTION,
  FEED,
  FOLLOW,
  GROUP,
  GROUP_RKEY,
  LIKE,
  LIST,
  LIST_SUBSCRIPTION,
  LISTITEM,
  POST,
  POSTGATE,
  PROFILE,
  REPOST,
  SELF_RKEY,
  SPACE_TYPE,
  THREADGATE,
} from './lexicons'
import {
  type Exemption,
  exemption,
  type List,
  list,
  type ListItem,
  listitem,
} from './list'
import {
  type Follow,
  follow,
  type Postgate,
  postgate,
  type Profile,
  profile,
  type Threadgate,
  threadgate,
} from './social'
import {
  containsSpaceUri,
  isSpaceUri,
  isValidDid,
  isValidNsid,
  isValidRecordKey,
  isValidTid,
  type Result,
  SpaceRecordUri,
  type SpaceRef,
} from './uri'

/**
 * Whether a record in `here` may name a hidden record in `target`: the
 * same space, or in a community space, any space of the same type and
 * community key (another member's space for the same community, v0.8.0).
 */
export function inReach(here: SpaceRef, target: SpaceRef): boolean {
  return (
    target.equals(here) ||
    (isCommunitySkey(here.skey) &&
      target.spaceType === here.spaceType &&
      target.skey === here.skey)
  )
}

/**
 * Why a record is refused. Carries the rule, never the record's content.
 */
export class Invalid extends Error {
  constructor(readonly rule: string) {
    super(`invalid record: ${rule}`)
    this.name = 'UmbraeInvalidRecord'
  }
}

/**
 * A public record's `at://did/collection/rkey`.
 */
export type PublicUri = {did: string; collection: string; rkey: string}

export function parsePublicUri(s: string): PublicUri | undefined {
  if (!s.startsWith('at://')) return undefined
  const parts = s.slice(5).split('/')
  if (parts.length !== 3) return undefined
  const [did, collection, rkey] = parts
  if (!isValidDid(did) || !isValidNsid(collection) || !isValidRecordKey(rkey)) {
    return undefined
  }
  return {did, collection, rkey}
}

/**
 * What a strong ref points at.
 */
export type Target =
  {kind: 'hidden'; uri: SpaceRecordUri} | {kind: 'public'; uri: PublicUri}

export function parseTarget(s: string): Result<Target, Invalid> {
  if (isSpaceUri(s)) {
    const uri = SpaceRecordUri.parse(s)
    return uri.ok
      ? {ok: true, value: {kind: 'hidden', uri: uri.value}}
      : {ok: false, error: new Invalid('malformed space record URI')}
  }
  const uri = parsePublicUri(s)
  return uri
    ? {ok: true, value: {kind: 'public', uri}}
    : {ok: false, error: new Invalid('malformed record URI')}
}

export type StrongRef = {target: Target; cid: string}

export type Reply = {root: StrongRef; parent: StrongRef}

/**
 * The parts of a post that Umbrae's rules use.
 */
export type Post = {
  text: string
  createdAt: string
  reply: Reply | undefined
  langs: string[]
  hasEmbed: boolean
  /** The quoted record; a hidden one is always a post in this post's group. */
  quote: StrongRef | undefined
  /** Feeds in this post's own community it's sent to; at most 3. */
  feeds: StrongRef[]
}

export type Like = {subject: StrongRef; createdAt: string}
export type Repost = {subject: StrongRef; createdAt: string}
export type Group = {
  name: string
  description: string | undefined
  createdAt: string
}
export type Bookmark = {subject: StrongRef; createdAt: string}

export type UmbraeRecord =
  | {kind: 'post'; post: Post}
  | {kind: 'like'; like: Like}
  | {kind: 'group'; group: Group}
  | {kind: 'bookmark'; bookmark: Bookmark}
  | {kind: 'repost'; repost: Repost}
  /** A hidden list and its entries; its audience is its space's (v0.7.0). */
  | {kind: 'list'; list: List}
  | {kind: 'listitem'; item: ListItem}
  | {kind: 'exemption'; exemption: Exemption}
  /** A hidden profile, one copy per audience (v0.4.2, v0.7.0). */
  | {kind: 'profile'; profile: Profile}
  /** A hidden follow, in only-me (v0.4.2). */
  | {kind: 'follow'; follow: Follow}
  | {kind: 'threadgate'; threadgate: Threadgate}
  | {kind: 'postgate'; postgate: Postgate}
  /** A community feed (v0.7.0). */
  | {kind: 'feed'; feed: Feed}
  /** A list subscription, in only-me (v0.7.0). */
  | {kind: 'listSubscription'; subscription: ListSubscription}

const EMBEDS = [
  'app.bsky.embed.images',
  'app.bsky.embed.video',
  'app.bsky.embed.external',
  'app.bsky.embed.record',
  'app.bsky.embed.recordWithMedia',
]

const MEDIA = [
  'app.bsky.embed.images',
  'app.bsky.embed.video',
  'app.bsky.embed.external',
]

type Obj = Record<string, unknown>

/**
 * Validate a record headed into a group, given its full URI. Throws
 * `Invalid`. Returns undefined for a collection that isn't Umbrae's.
 */
export function validateRecord(
  uri: SpaceRecordUri,
  value: Obj,
): UmbraeRecord | undefined {
  const space = uri.space
  if (space.spaceType !== SPACE_TYPE) {
    throw new Invalid('not a tools.umbrae.space space')
  }
  const collection = uri.collection
  if (
    ![
      POST,
      LIKE,
      GROUP,
      BOOKMARK,
      REPOST,
      LIST,
      LISTITEM,
      EXEMPTION,
      PROFILE,
      FOLLOW,
      THREADGATE,
      POSTGATE,
      FEED,
      LIST_SUBSCRIPTION,
    ].includes(collection)
  ) {
    return undefined
  }
  if (value.$type !== collection) {
    throw new Invalid('$type must match the collection')
  }
  switch (collection) {
    case POST:
      tidKey(uri)
      return {kind: 'post', post: post(value, space)}
    case LIKE:
      tidKey(uri)
      return {kind: 'like', like: like(value, space)}
    case PROFILE:
      return {kind: 'profile', profile: profile(value, uri)}
    case FOLLOW:
      tidKey(uri)
      return {kind: 'follow', follow: follow(value, uri)}
    case THREADGATE:
      return {kind: 'threadgate', threadgate: threadgate(value, uri)}
    case POSTGATE:
      return {kind: 'postgate', postgate: postgate(value, uri)}
    case FEED:
      tidKey(uri)
      return {kind: 'feed', feed: feed(value, uri)}
    case LIST_SUBSCRIPTION:
      tidKey(uri)
      return {
        kind: 'listSubscription',
        subscription: listSubscription(value, uri),
      }
    case LIST:
    case LISTITEM:
      // A list's audience is its space's: only-me (the owner's own), a
      // group, a community or the owner's everyone space. Entries name
      // their list by key, in the same repo and space.
      tidKey(uri)
      if (space.skey === SELF_RKEY && uri.author !== space.authority) {
        throw new Invalid('only-me holds only its owner’s lists')
      }
      if (collection === LIST) return {kind: 'list', list: list(value)}
      return {kind: 'listitem', item: listitem(value, true)}
    case EXEMPTION:
      tidKey(uri)
      if (space.skey !== SELF_RKEY || uri.author !== space.authority) {
        throw new Invalid('exemptions live only in their owner’s only-me space')
      }
      return {kind: 'exemption', exemption: exemption(value, space.authority)}
    case REPOST:
      tidKey(uri)
      return {kind: 'repost', repost: repost(value, space)}
    case BOOKMARK:
      tidKey(uri)
      if (space.skey !== GROUP_RKEY || uri.author !== space.authority) {
        throw new Invalid('a bookmark lives only in its author’s only-me space')
      }
      return {kind: 'bookmark', bookmark: bookmark(value)}
    default:
      if (uri.author !== space.authority || uri.rkey !== GROUP_RKEY) {
        throw new Invalid('group record must be the authority’s, at rkey self')
      }
      return {kind: 'group', group: group(value)}
  }
}

function tidKey(uri: SpaceRecordUri) {
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
}

function post(m: Obj, space: SpaceRef): Post {
  const text = string(m, 'text', 0, 3000, 300)
  if (text === undefined) throw new Invalid('text is required')
  const createdAt = datetime(m, 'createdAt')
  if (m.facets !== undefined && !Array.isArray(m.facets)) {
    throw new Invalid('facets must be an array')
  }
  let reply: Reply | undefined
  if (m.reply !== undefined) {
    if (!isObj(m.reply)) throw new Invalid('reply must be an object')
    const root = strongRef(m.reply.root)
    const parent = strongRef(m.reply.parent)
    for (const t of [root.target, parent.target]) {
      if (t.kind === 'hidden' && !inReach(space, t.uri.space)) {
        throw new Invalid('a hidden reply target must be in the same space')
      }
    }
    if (parent.target.kind === 'public' && root.target.kind === 'hidden') {
      throw new Invalid('a public parent can’t have a hidden root')
    }
    reply = {root, parent}
  }
  let hasEmbed = false
  let quote: StrongRef | undefined
  if (m.embed !== undefined) {
    if (!isObj(m.embed)) throw new Invalid('embed must be an object')
    quote = embed(m.embed, space)
    hasEmbed = true
  }
  let langs: string[] = []
  if (m.langs !== undefined) {
    if (!Array.isArray(m.langs) || m.langs.length > 3) {
      throw new Invalid('langs must be an array of at most 3')
    }
    langs = m.langs.map(l => {
      if (typeof l !== 'string' || !isLanguage(l)) {
        throw new Invalid('langs entries must be language tags')
      }
      return l
    })
  }
  let feeds: StrongRef[] = []
  if (m.feeds !== undefined) {
    if (!Array.isArray(m.feeds) || m.feeds.length > MAX_FEEDS_PER_POST) {
      throw new Invalid('feeds must be an array of at most 3')
    }
    if (!isCommunitySkey(space.skey)) {
      throw new Invalid('only a post in a community is sent to feeds')
    }
    feeds = m.feeds.map(f => {
      const r = strongRef(f)
      if (
        r.target.kind !== 'hidden' ||
        !inReach(space, r.target.uri.space) ||
        r.target.uri.collection !== FEED
      ) {
        throw new Invalid('a post’s feeds are feeds in its own community')
      }
      return r
    })
  }
  return {text, createdAt, reply, langs, hasEmbed, quote, feeds}
}

/**
 * Check an embed and return the record it quotes, if any. The quoted strong
 * ref's `uri` is the only place in an embed that may name a hidden record,
 * and then only a post in `space`.
 */
function embed(e: Obj, space: SpaceRef): StrongRef | undefined {
  const type = e.$type
  if (typeof type !== 'string' || !EMBEDS.includes(type)) {
    throw new Invalid('unsupported embed type')
  }
  const rest: Obj = {...e}
  let quoted: StrongRef | undefined
  if (type === 'app.bsky.embed.record') {
    quoted = takeRef(rest)
  } else if (type === 'app.bsky.embed.recordWithMedia') {
    if (!isObj(rest.record)) {
      throw new Invalid('recordWithMedia needs a record object')
    }
    const inner: Obj = {...rest.record}
    quoted = takeRef(inner)
    const media = rest.media
    if (!isObj(media)) throw new Invalid('recordWithMedia needs a media object')
    if (typeof media.$type !== 'string' || !MEDIA.includes(media.$type)) {
      throw new Invalid('unsupported media embed type')
    }
    rest.record = inner
  }
  if (mentionsSpaceUri(rest)) {
    throw new Invalid('an embed can’t point at a hidden record')
  }
  if (quoted?.target.kind === 'hidden') {
    const u = quoted.target.uri
    if (!inReach(space, u.space) || u.collection !== POST) {
      throw new Invalid('a quoted hidden post must be in the same space')
    }
  }
  return quoted
}

/**
 * Parse `m.record` as a strong ref and take its `uri` out of `m` (a copy),
 * so the rest can be checked for hidden addresses.
 */
function takeRef(m: Obj): StrongRef {
  const ref = strongRef(m.record)
  if (isObj(m.record)) {
    const {uri: _uri, ...others} = m.record
    m.record = others
  }
  return ref
}

function like(m: Obj, space: SpaceRef): Like {
  const subject = strongRef(m.subject)
  const t = subject.target
  if (
    t.kind !== 'hidden' ||
    !inReach(space, t.uri.space) ||
    t.uri.collection !== POST
  ) {
    throw new Invalid('a like’s subject must be a post in the same space')
  }
  onlySubjectIsHidden(m)
  return {subject, createdAt: datetime(m, 'createdAt')}
}

function repost(m: Obj, space: SpaceRef): Repost {
  const subject = strongRef(m.subject)
  const t = subject.target
  if (
    t.kind !== 'hidden' ||
    !inReach(space, t.uri.space) ||
    t.uri.collection !== POST
  ) {
    throw new Invalid('a repost’s subject must be a post in the same space')
  }
  onlySubjectIsHidden(m)
  return {subject, createdAt: datetime(m, 'createdAt')}
}

/**
 * Refuse a record that names a hidden record anywhere but `subject.uri`
 * (an extra field such as `via`): it would tell the group's members that a
 * post elsewhere exists, and where.
 */
function onlySubjectIsHidden(m: Obj) {
  const rest: Obj = {...m}
  if (isObj(rest.subject)) {
    const {uri: _uri, ...others} = rest.subject
    rest.subject = others
  }
  if (mentionsSpaceUri(rest)) {
    throw new Invalid('only the subject may name a hidden record')
  }
}

function bookmark(m: Obj): Bookmark {
  const subject = strongRef(m.subject)
  const t = subject.target
  if (
    t.kind !== 'hidden' ||
    t.uri.space.spaceType !== SPACE_TYPE ||
    t.uri.collection !== POST
  ) {
    throw new Invalid('a bookmark’s subject must be a hidden post')
  }
  return {subject, createdAt: datetime(m, 'createdAt')}
}

function group(m: Obj): Group {
  const name = string(m, 'name', 1, 640, 64)
  if (name === undefined) throw new Invalid('name is required')
  return {
    name,
    description: string(m, 'description', 0, 3000, 300),
    createdAt: datetime(m, 'createdAt'),
  }
}

export function strongRef(v: unknown): StrongRef {
  if (!isObj(v)) throw new Invalid('strong ref must be an object')
  if (typeof v.uri !== 'string' || typeof v.cid !== 'string') {
    throw new Invalid('strong ref needs uri and cid strings')
  }
  const target = parseTarget(v.uri)
  if (!target.ok) throw target.error
  try {
    CID.parse(v.cid)
  } catch {
    throw new Invalid('strong ref cid')
  }
  return {target: target.value, cid: v.cid}
}

export function mentionsSpaceUri(v: unknown): boolean {
  if (typeof v === 'string') return containsSpaceUri(v)
  if (Array.isArray(v)) return v.some(mentionsSpaceUri)
  if (isObj(v)) return Object.values(v).some(mentionsSpaceUri)
  return false
}

const utf8 = new TextEncoder()

/**
 * An optional string field with lexicon `minLength`/`maxLength` (UTF-8
 * bytes) and `maxGraphemes`.
 */
export function string(
  m: Obj,
  key: string,
  min: number,
  maxBytes: number,
  maxGraphemes: number,
): string | undefined {
  const v = m[key]
  if (v === undefined) return undefined
  return bounded(v, min, maxBytes, maxGraphemes)
}

/** A string value within byte and grapheme limits. */
export function bounded(
  v: unknown,
  min: number,
  maxBytes: number,
  maxGraphemes: number,
): string {
  if (typeof v !== 'string') throw new Invalid('expected a string')
  const bytes = utf8.encode(v).length
  if (bytes < min || bytes > maxBytes || countGraphemes(v) > maxGraphemes) {
    throw new Invalid('string length out of range')
  }
  return v
}

export function datetime(m: Obj, key: string): string {
  const v = m[key]
  if (typeof v !== 'string' || !isDatetime(v)) {
    throw new Invalid('createdAt must be an atproto datetime')
  }
  return v
}

/**
 * The atproto datetime profile of RFC 3339: `YYYY-MM-DDTHH:MM:SS`, an
 * optional fraction, and `Z` or a numeric offset (not `-00:00`).
 */
export function isDatetime(s: string): boolean {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(
      s,
    )
  if (!m) return false
  const [, year, month, day, hour, minute, second, , offset] = m
  const n = Number
  return (
    year !== '0000' &&
    n(month) >= 1 &&
    n(month) <= 12 &&
    n(day) >= 1 &&
    n(day) <= 31 &&
    n(hour) <= 23 &&
    n(minute) <= 59 &&
    n(second) <= 60 &&
    offset !== '-00:00'
  )
}

/**
 * A loose BCP 47 check: alphanumeric subtags joined by `-`, primary subtag
 * 2-3 letters (or `i`/`x`).
 */
export function isLanguage(s: string): boolean {
  const [first, ...rest] = s.split('-')
  const firstOk =
    first === 'i' || first === 'x' || /^[A-Za-z]{2,3}$/.test(first)
  return firstOk && rest.every(p => /^[A-Za-z0-9]{1,8}$/.test(p))
}

export function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
