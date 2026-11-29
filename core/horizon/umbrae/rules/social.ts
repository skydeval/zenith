/*
 * Hidden profiles, hidden follows, thread gates and post gates. Ported from
 * Umbrae v0.4.2 (`umbrae-lexicons/src/social.rs`, commit 7f37066), with the
 * profile's pronoun sets, links and alt text from v0.6.0 (72df0c8), and
 * v0.7.3's one profile with its audiences (0290eff), and v0.8.0's
 * communities (8635cfc); tests in `__tests__/social-test.ts`.
 *
 * - `tools.umbrae.profile`: one record, at `self` in the owner's profile
 *   space (key `profile`), listing its `audiences` (v0.7.3). The serving
 *   app shows it to anyone in a listed audience. Copies elsewhere (one per
 *   audience, v0.7.0 to v0.7.2, by the owner) are legacy: still read, until
 *   the owner saves again, and they may not list audiences. Never in
 *   only-me. A community audience is `{community: {app, key}}`.
 * - `tools.umbrae.follow`: a DID, in the follower's own only-me space.
 * - `tools.umbrae.threadgate` and `tools.umbrae.postgate`: by a post's
 *   author, in the post's space, at the post's record key. They name hidden
 *   records only in `post`, `hiddenReplies` and `detachedEmbeddingUris`, and
 *   only posts in their own space, or in a community, in any member's space
 *   for it.
 *
 * Gates are enforced where posts are shown, as on Bluesky: each member
 * writes into their own repo, so nothing stops a reply being written.
 */

import {CID} from 'multiformats/cid'

import {
  type CommunityRef,
  readCommunityRef,
  sameCommunity,
} from './community-key'
import {
  AUDIENCE_COMMUNITY,
  AUDIENCE_EVERYONE,
  AUDIENCE_FOLLOWERS,
  AUDIENCE_GROUP,
  AUDIENCE_PRIVATE,
  BLOCKS_SKEY,
  BSKY_POST,
  BSKY_STARTERPACK,
  MAX_PROFILE_AUDIENCES,
  POST,
  PROFILE_SKEY,
  RULE_DISABLE,
  RULE_FOLLOWER,
  RULE_FOLLOWING,
  RULE_LIST,
  RULE_MENTION,
  SELF_RKEY,
  SPACE_TYPE,
  STARTERPACK,
} from './lexicons'
import {
  isSpaceUri,
  isValidDid,
  isValidTid,
  SpaceRecordUri,
  SpaceRef,
} from './uri'
import {
  bounded,
  datetime,
  inReach,
  Invalid,
  isAudienceSpace,
  isDatetime,
  isObj,
  mentionsSpaceUri,
  selfLabels,
  string,
  type StrongRef,
  strongRef,
} from './validate'

/** A private account's space type (as in `private.ts`, kept here to avoid a cycle). */
const PRIVATE_SPACE_TYPE = 'tools.umbrae.private'

type Obj = Record<string, unknown>

/** A blob a hidden profile references (an image). */
export type BlobRef = {cid: string; mimeType: string; size: number}

/** At most this many profile links, as on the public profile. */
export const MAX_PROFILE_LINKS = 10
/** A link title's limit in graphemes, as on the public profile. */
export const MAX_LINK_TITLE = 30
/** At most this many pronoun sets, as in `app.nearhorizon.actor.pronouns`. */
export const MAX_PRONOUN_SETS = 10
/** At most this many forms in one pronoun set. */
export const MAX_PRONOUN_FORMS = 12

/** One pronoun set: its forms, such as `['she', 'her']`. */
export type PronounSet = {forms: string[]}

/** One profile link. */
export type ProfileLink = {
  /** https only. Readers drop shorteners and duplicates when showing. */
  url: string
  title: string | undefined
  icon: BlobRef | undefined
}

/** One audience a profile is shown to (v0.7.3). */
export type Audience =
  /** The owner's approved followers: members of its followers space. */
  | {kind: 'followers'}
  /** Members of one of the owner's own groups. */
  | {kind: 'group'; space: SpaceRef}
  /**
   * A community's members, readers and writers, while the owner is still
   * one. Only the community's own app serves it.
   */
  | {kind: 'community'; community: CommunityRef}
  /** Anyone the serving app admits. */
  | {kind: 'everyone'}
  /**
   * Whoever passes the owner's private-account rules (v0.8.1). Only the
   * serving app of the owner's private space serves it.
   */
  | {kind: 'private'}

/** An account's hidden profile. */
export type Profile = {
  displayName: string | undefined
  description: string | undefined
  /** The short form, for simple readers. */
  pronouns: string | undefined
  /** The full sets. Empty shows nothing, and hides the short form too. */
  pronounSets: PronounSet[] | undefined
  /** `all` or `firstOnly`; anything else, or none, reads as `all`. */
  pronounDisplayMode: string | undefined
  website: string | undefined
  links: ProfileLink[]
  avatar: BlobRef | undefined
  avatarAlt: string | undefined
  banner: BlobRef | undefined
  bannerAlt: string | undefined
  createdAt: string
  /** When it last changed. Breaks ties between legacy copies. */
  updatedAt: string | undefined
  /**
   * Who may see it: set exactly when the record is in the owner's profile
   * space; undefined for a legacy per-audience copy. Audience types this
   * version doesn't know are dropped, so they grant nothing.
   */
  audiences: Audience[] | undefined
  /**
   * A pinned post (v0.10.3): a public `app.bsky.feed.post`, a
   * `tools.umbrae.post` by the owner in one of its own `tools.umbrae.space`
   * spaces, or the owner's `app.bsky.feed.post` in its private space (either
   * form). Show it only to a viewer who may see that post
   * (`canViewPinnedPost`).
   */
  pinnedPost: StrongRef | undefined
  /** Self-label values, as on the public profile; at most 10 (v0.10.3). */
  labels: string[]
}

/**
 * A hidden block (v0.10.4): the native `app.bsky.graph.block`, at a TID in
 * its owner's block space. Nobody but the owner and the apps it hands the
 * space to reads it.
 */
export type Block = {
  /** The blocked account, never the owner. */
  subject: string
  createdAt: string
}

/**
 * A hidden status (v0.10.4): the native `app.bsky.actor.status`, at `self`
 * in the owner's profile space, shown exactly where the profile is.
 */
export type Status = {
  /** Such as `STATUS_LIVE`. A value the reader doesn't know shows nothing. */
  status: string
  /** The external embed's https `uri`, if any. */
  external: string | undefined
  /** The external embed's thumb, served while the status shows. */
  thumb: BlobRef | undefined
  /** How long it lasts; without it, the reader applies its own limit. */
  durationMinutes: number | undefined
  createdAt: string
}

/**
 * A hidden verification (v0.10.5): the native `app.bsky.graph.verification`,
 * by an audience space's authority, at a TID. A vouch to that audience; a
 * reader treats it as a verification only from a verifier it trusts, and
 * only while the subject's current public handle and display name match.
 */
export type Verification = {
  /** The verified account, never the authority. */
  subject: string
  handle: string
  displayName: string
  createdAt: string
}

/** A hidden follow. */
export type Follow = {subject: string; createdAt: string}

/** Who may reply. */
export type ReplyRule =
  | {kind: 'mention'}
  /** The author's public or hidden follows. */
  | {kind: 'following'}
  /** Members of the author's followers space. */
  | {kind: 'follower'}
  /** One of the author's own personal lists, by record key. */
  | {kind: 'list'; list: string}

export type Threadgate = {
  post: SpaceRecordUri
  /** `undefined`: everyone who can see the post. Empty: nobody. */
  allow: ReplyRule[] | undefined
  hiddenReplies: SpaceRecordUri[]
  createdAt: string
}

export type Postgate = {
  post: SpaceRecordUri
  detachedEmbeddingUris: SpaceRecordUri[]
  /** Quoting is turned off. */
  disableQuotes: boolean
  createdAt: string
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_IMAGE = 1_000_000

export function profile(record: Obj, uri: SpaceRecordUri): Profile {
  const space = uri.space
  if (uri.rkey !== SELF_RKEY || space.skey === SELF_RKEY) {
    throw new Invalid('a hidden profile is at self, never in only-me')
  }
  let listed: Audience[] | undefined
  if (space.skey === PROFILE_SKEY) {
    // The one profile: by the owner, in its own profile space.
    if (uri.author !== space.authority) {
      throw new Invalid('a profile space holds only its owner’s profile')
    }
    listed = audiences(record.audiences, space.authority)
  } else {
    // A legacy copy: the owner's followers space, a group, or its everyone
    // space, by the authority (a member's copy in a community is no more).
    if (uri.author !== space.authority) {
      throw new Invalid(
        'a hidden profile is its owner’s, at self, in an audience space it writes to',
      )
    }
    if ('audiences' in record) {
      throw new Invalid('only the profile in the profile space lists audiences')
    }
  }
  // Audiences name spaces, and the pinned post's URI may name a post;
  // nothing else in a profile may name anything hidden.
  const pinnedPost = pinned(record.pinnedPost, space.authority)
  const {audiences: _audiences, ...m} = record
  if (isObj(m.pinnedPost)) {
    const {uri: _uri, ...others} = m.pinnedPost
    m.pinnedPost = others
  }
  noHidden(m)
  const website = string(m, 'website', 0, 2048, 2048)
  if (website !== undefined && !isHttps(website)) {
    throw new Invalid('website must be an https URL')
  }
  return {
    displayName: string(m, 'displayName', 0, 640, 64),
    description: string(m, 'description', 0, 2560, 256),
    pronouns: string(m, 'pronouns', 0, 200, 20),
    pronounSets: pronounSets(m.pronounSets),
    pronounDisplayMode: string(m, 'pronounDisplayMode', 1, 64, 64),
    website,
    links: links(m.links),
    avatar: blob(m.avatar),
    avatarAlt: string(m, 'avatarAlt', 1, 20000, 2000),
    banner: blob(m.banner),
    bannerAlt: string(m, 'bannerAlt', 1, 20000, 2000),
    createdAt: datetime(m, 'createdAt'),
    updatedAt: updatedAt(m.updatedAt),
    audiences: listed,
    pinnedPost,
    labels: selfLabels(m.labels),
  }
}

/**
 * A profile's `pinnedPost`: a strong ref to a public `app.bsky.feed.post`,
 * to `owner`'s `tools.umbrae.post` in one of its own `tools.umbrae.space`
 * spaces, or to `owner`'s `app.bsky.feed.post` in its private space.
 */
function pinned(v: unknown, owner: string): StrongRef | undefined {
  if (v === undefined) return undefined
  const r = strongRef(v)
  const t = r.target
  let ok: boolean
  if (t.kind === 'public') {
    ok = t.uri.collection === BSKY_POST
  } else {
    const s = t.uri.space
    const own = t.uri.author === owner && s.authority === owner
    const umbrae = s.spaceType === SPACE_TYPE && t.uri.collection === POST
    const inPrivate =
      s.spaceType === PRIVATE_SPACE_TYPE &&
      s.skey === SELF_RKEY &&
      t.uri.collection === BSKY_POST
    ok = own && (umbrae || inPrivate)
  }
  if (!ok) {
    throw new Invalid(
      'a pinned post is a public post, or the owner’s own hidden or private post',
    )
  }
  return r
}

function audienceSpace(a: Obj): SpaceRef {
  const parsed = typeof a.space === 'string' ? SpaceRef.parse(a.space) : null
  if (!parsed?.ok || parsed.value.spaceType !== SPACE_TYPE) {
    throw new Invalid('an audience names an Umbrae space')
  }
  return parsed.value
}

function sameAudience(a: Audience, b: Audience): boolean {
  if (a.kind === 'group' && b.kind === 'group') {
    return a.space.toString() === b.space.toString()
  }
  if (a.kind === 'community' && b.kind === 'community') {
    return sameCommunity(a.community, b.community)
  }
  return a.kind === b.kind
}

/**
 * The audience list. Required; may be empty (the owner alone). Groups must
 * be the owner's own; duplicates and malformed entries refuse; unknown
 * types are dropped.
 */
function audiences(v: unknown, owner: string): Audience[] {
  if (!Array.isArray(v)) throw new Invalid('the profile lists its audiences')
  if (v.length > MAX_PROFILE_AUDIENCES) throw new Invalid('too many audiences')
  const out: Audience[] = []
  for (const item of v) {
    if (!isObj(item)) throw new Invalid('an audience must be an object')
    let audience: Audience
    switch (item.$type) {
      case AUDIENCE_FOLLOWERS:
        audience = {kind: 'followers'}
        break
      case AUDIENCE_EVERYONE:
        audience = {kind: 'everyone'}
        break
      case AUDIENCE_PRIVATE:
        audience = {kind: 'private'}
        break
      case AUDIENCE_GROUP: {
        const space = audienceSpace(item)
        if (space.authority !== owner || !isValidTid(space.skey)) {
          throw new Invalid('a group audience is one of the owner’s own groups')
        }
        audience = {kind: 'group', space}
        break
      }
      case AUDIENCE_COMMUNITY:
        audience = {
          kind: 'community',
          community: readCommunityRef(item.community),
        }
        break
      default:
        if (typeof item.$type !== 'string') {
          throw new Invalid('an audience must have a $type')
        }
        continue
    }
    if (out.some(a => sameAudience(a, audience))) {
      throw new Invalid('an audience is listed twice')
    }
    out.push(audience)
  }
  return out
}

function updatedAt(v: unknown): string | undefined {
  if (v === undefined) return undefined
  if (typeof v !== 'string' || !isDatetime(v)) {
    throw new Invalid('updatedAt must be an atproto datetime')
  }
  return v
}

/** An https URL: something after the scheme, at most 2048 bytes, no spaces. */
export function isHttps(url: string): boolean {
  return (
    url.length > 'https://'.length &&
    new TextEncoder().encode(url).length <= 2048 &&
    url.startsWith('https://') &&
    !/\s/u.test(url)
  )
}

function pronounSets(v: unknown): PronounSet[] | undefined {
  if (v === undefined) return undefined
  if (!Array.isArray(v) || v.length > MAX_PRONOUN_SETS) {
    throw new Invalid('pronounSets must be at most 10 sets')
  }
  return v.map(set => {
    if (!isObj(set)) throw new Invalid('a pronoun set must be an object')
    const forms = set.forms
    if (
      !Array.isArray(forms) ||
      forms.length < 1 ||
      forms.length > MAX_PRONOUN_FORMS
    ) {
      throw new Invalid('a pronoun set has 1 to 12 forms')
    }
    return {forms: forms.map(f => bounded(f, 1, 64, 24))}
  })
}

function links(v: unknown): ProfileLink[] {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > MAX_PROFILE_LINKS) {
    throw new Invalid('links must be at most 10')
  }
  return v.map(l => {
    if (!isObj(l)) throw new Invalid('a link must be an object')
    if (l.url === undefined) throw new Invalid('a link needs a url')
    const url = bounded(l.url, 1, 2048, 2048)
    if (!isHttps(url)) throw new Invalid('a link must be an https URL')
    return {
      url,
      title: string(l, 'title', 1, 300, MAX_LINK_TITLE),
      icon: blob(l.icon),
    }
  })
}

export function block(m: Obj, uri: SpaceRecordUri): Block {
  const space = uri.space
  if (space.skey !== BLOCKS_SKEY || uri.author !== space.authority) {
    throw new Invalid('a hidden block lives in its owner’s block space')
  }
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  noHidden(m)
  const subject = m.subject
  if (
    typeof subject !== 'string' ||
    !isValidDid(subject) ||
    subject === space.authority
  ) {
    throw new Invalid('a block’s subject is a DID other than its owner’s')
  }
  return {subject, createdAt: datetime(m, 'createdAt')}
}

export function verification(m: Obj, uri: SpaceRecordUri): Verification {
  const space = uri.space
  if (!isAudienceSpace(space) || uri.author !== space.authority) {
    throw new Invalid(
      'a verification is by the authority of a group, followers, community or everyone space',
    )
  }
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  noHidden(m)
  const subject = m.subject
  if (
    typeof subject !== 'string' ||
    !isValidDid(subject) ||
    subject === space.authority
  ) {
    throw new Invalid(
      'a verification’s subject is a DID other than the authority’s',
    )
  }
  if (typeof m.handle !== 'string' || !isHandle(m.handle)) {
    throw new Invalid('a verification needs the subject’s handle')
  }
  if (typeof m.displayName !== 'string') {
    throw new Invalid('a verification needs the subject’s display name')
  }
  return {
    subject,
    handle: m.handle,
    displayName: m.displayName,
    createdAt: datetime(m, 'createdAt'),
  }
}

/**
 * The atproto handle syntax: at most 253 characters, two or more labels of
 * letters, digits and hyphens, none starting or ending with a hyphen, the
 * last not starting with a digit.
 */
export function isHandle(h: string): boolean {
  const labels = h.split('.')
  return (
    h.length <= 253 &&
    labels.length >= 2 &&
    labels.every(
      l =>
        l.length >= 1 &&
        l.length <= 63 &&
        /^[A-Za-z0-9-]+$/.test(l) &&
        !l.startsWith('-') &&
        !l.endsWith('-'),
    ) &&
    /^[A-Za-z]/.test(labels[labels.length - 1])
  )
}

const EXTERNAL = 'app.bsky.embed.external'

export function status(m: Obj, uri: SpaceRecordUri): Status {
  const space = uri.space
  if (
    space.skey !== PROFILE_SKEY ||
    uri.author !== space.authority ||
    uri.rkey !== SELF_RKEY
  ) {
    throw new Invalid(
      'a hidden status is its owner’s, at self in the profile space',
    )
  }
  noHidden(m)
  if (typeof m.status !== 'string' || m.status.length === 0) {
    throw new Invalid('a status needs a status value')
  }
  let durationMinutes: number | undefined
  if (m.durationMinutes !== undefined) {
    const n = m.durationMinutes
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
      throw new Invalid('durationMinutes is a positive integer')
    }
    durationMinutes = n
  }
  // The PDS takes any embed here (the union is open); Umbrae takes only an
  // external one, with an https link.
  let external: string | undefined
  let thumb: BlobRef | undefined
  if (m.embed !== undefined) {
    const e = m.embed
    if (!isObj(e)) throw new Invalid('embed must be an object')
    if (e.$type !== EXTERNAL) {
      throw new Invalid('a status embed is app.bsky.embed.external only')
    }
    const x = e.external
    if (!isObj(x)) throw new Invalid('an external embed needs external')
    if (typeof x.uri !== 'string' || !isHttps(x.uri)) {
      throw new Invalid('a status link must be an https URL')
    }
    external = x.uri
    thumb = blob(x.thumb)
  }
  return {
    status: m.status,
    external,
    thumb,
    durationMinutes,
    createdAt: datetime(m, 'createdAt'),
  }
}

export function follow(m: Obj, uri: SpaceRecordUri): Follow {
  const space = uri.space
  if (space.skey !== SELF_RKEY || uri.author !== space.authority) {
    throw new Invalid('a hidden follow lives in its owner’s only-me space')
  }
  // `via` (v0.10.6), as upstream, names the starter pack the follow came
  // from: a hidden one by its at:space URI, or a public one. Checked, not
  // returned. Nothing else names a hidden record.
  const rest: Obj = {...m}
  if (m.via !== undefined) {
    const via = strongRef(m.via).target
    const ok =
      via.kind === 'hidden'
        ? via.uri.space.spaceType === SPACE_TYPE &&
          via.uri.collection === STARTERPACK
        : via.uri.collection === BSKY_STARTERPACK
    if (!ok) throw new Invalid('a follow’s via is a starter pack')
    if (isObj(rest.via)) {
      const {uri: _uri, ...others} = rest.via
      rest.via = others
    }
  }
  noHidden(rest)
  if (typeof m.subject !== 'string' || !isValidDid(m.subject)) {
    throw new Invalid('a follow’s subject must be a DID')
  }
  return {subject: m.subject, createdAt: datetime(m, 'createdAt')}
}

export function threadgate(m: Obj, uri: SpaceRecordUri): Threadgate {
  const post = gatedPost(m, uri)
  const hiddenReplies = postsHere(m.hiddenReplies, uri.space, 300)
  let allow: ReplyRule[] | undefined
  if (m.allow !== undefined) {
    if (!Array.isArray(m.allow) || m.allow.length > 5) {
      throw new Invalid('allow must be an array of at most 5 rules')
    }
    allow = m.allow.map(replyRule)
  }
  const {post: _post, hiddenReplies: _hidden, ...rest} = m
  noHidden(rest)
  return {post, allow, hiddenReplies, createdAt: datetime(m, 'createdAt')}
}

export function postgate(m: Obj, uri: SpaceRecordUri): Postgate {
  const post = gatedPost(m, uri)
  const detachedEmbeddingUris = postsHere(
    m.detachedEmbeddingUris,
    uri.space,
    50,
  )
  let disableQuotes = false
  if (m.embeddingRules !== undefined) {
    const rules = m.embeddingRules
    if (!Array.isArray(rules) || rules.length > 5) {
      throw new Invalid('embeddingRules must be an array of at most 5')
    }
    for (const r of rules) {
      if (
        !isObj(r) ||
        Object.keys(r).length !== 1 ||
        r.$type !== RULE_DISABLE
      ) {
        throw new Invalid('unknown embedding rule')
      }
    }
    disableQuotes = rules.length > 0
  }
  const {post: _post, detachedEmbeddingUris: _detached, ...rest} = m
  noHidden(rest)
  return {
    post,
    detachedEmbeddingUris,
    disableQuotes,
    createdAt: datetime(m, 'createdAt'),
  }
}

/**
 * A gate's `post`: the post at the gate's own record key, by the gate's
 * author, in the gate's space.
 */
function gatedPost(m: Obj, uri: SpaceRecordUri): SpaceRecordUri {
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  const want = uri.space.record(uri.author, POST, uri.rkey)
  if (!want.ok) throw new Invalid('malformed space record URI')
  const named =
    typeof m.post === 'string' ? SpaceRecordUri.parse(m.post) : undefined
  if (!named?.ok || !named.value.equals(want.value)) {
    throw new Invalid(
      'a gate’s post is its author’s post in the same space, at the same key',
    )
  }
  return want.value
}

/**
 * An optional array of URIs of posts in `space`, or in a community space,
 * in any member's space for that community.
 */
function postsHere(v: unknown, space: SpaceRef, max: number): SpaceRecordUri[] {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > max) {
    throw new Invalid('too many or malformed post URIs')
  }
  return v.map(s => {
    const u =
      typeof s === 'string' && isSpaceUri(s)
        ? SpaceRecordUri.parse(s)
        : undefined
    if (
      !u?.ok ||
      !inReach(space, u.value.space) ||
      u.value.collection !== POST
    ) {
      throw new Invalid('a gated post must be in the same space')
    }
    return u.value
  })
}

function replyRule(v: unknown): ReplyRule {
  if (!isObj(v)) throw new Invalid('a reply rule must be an object')
  switch (v.$type) {
    case RULE_MENTION:
      return {kind: 'mention'}
    case RULE_FOLLOWING:
      return {kind: 'following'}
    case RULE_FOLLOWER:
      return {kind: 'follower'}
    case RULE_LIST:
      if (typeof v.list !== 'string' || !isValidTid(v.list)) {
        throw new Invalid('a list rule names the author’s own list by TID key')
      }
      return {kind: 'list', list: v.list}
    default:
      throw new Invalid('unknown reply rule')
  }
}

/** An optional image blob: png, jpeg or webp (v0.10.0), at most 1 MB. */
export function imageBlob(v: unknown): BlobRef | undefined {
  return blob(v)
}

function blob(v: unknown): BlobRef | undefined {
  if (v === undefined) return undefined
  if (!isObj(v)) throw new Invalid('blob must be an object')
  const cid = blobCid(v.ref)
  if (
    v.$type !== 'blob' ||
    cid === undefined ||
    typeof v.mimeType !== 'string' ||
    typeof v.size !== 'number' ||
    !Number.isInteger(v.size)
  ) {
    throw new Invalid('malformed blob')
  }
  if (!IMAGE_TYPES.includes(v.mimeType) || v.size < 0 || v.size > MAX_IMAGE) {
    throw new Invalid('image must be png, jpeg or webp, at most 1 MB')
  }
  return {cid, mimeType: v.mimeType, size: v.size}
}

/** A blob's `ref`: a CID, as an object or in its JSON form `{$link}`. */
function blobCid(ref: unknown): string | undefined {
  const asCid = CID.asCID(ref)
  if (asCid) return asCid.toString()
  if (isObj(ref) && typeof ref.$link === 'string') {
    try {
      return CID.parse(ref.$link).toString()
    } catch {
      return undefined
    }
  }
  return undefined
}

function noHidden(m: Obj) {
  if (mentionsSpaceUri(m)) {
    throw new Invalid('this record may not name a hidden record')
  }
}
