/*
 * Private accounts (Umbrae 0.8.1):
 * the private space, its two address forms, where a record goes, which
 * records count there, and what stays inside when the account goes
 * public. Matches the 0.8.1 tag (commit 17badd2): `umbrae::space`,
 * `umbrae::placement::private_actor_space`,
 * `umbrae_lexicons::validate_private_record` and
 * `umbrae::private::{stays_private, going_public_value}`, and the
 * `tools.umbrae.private*` lexicons. Tests in `__tests__/private-test.ts`.
 *
 * - **The space:** `tools.umbrae.private` at skey `self`, one per account,
 *   the owner its authority, with a published managedspace policy naming
 *   the owner's serving app, its only reader.
 * - **Collections:** the native `app.bsky.feed.*` post, repost, like,
 *   threadgate and postgate, plus the owner's rules record. A move is an
 *   exact copy at the same key.
 * - **Two forms, one record:** a moved record keeps its collection and key,
 *   so `at://{did}/{coll}/{rkey}` and
 *   `at:space/{did}/tools.umbrae.private/self/{did}/{coll}/{rkey}` name it
 *   alike (`privateUri`, `publicUri`).
 */

import {likeSpace} from './placement'
import {type Policy} from './space'
import {
  containsSpaceUri,
  isSpaceUri,
  isValidDid,
  isValidTid,
  type Result,
  SpaceRecordUri,
  SpaceRef,
  type UriError,
} from './uri'
import {Invalid, isObj, parseTarget, strongRef, type Target} from './validate'

/** The private space's type and key. */
export const PRIVATE_SPACE_TYPE = 'tools.umbrae.private'
export const PRIVATE_SKEY = 'self'
/** The owner's rules, at `self` in the private space. */
export const PRIVATE_RULES = 'tools.umbrae.private.rules'
/**
 * The owner's approval of one follower (v0.9.1): `{subject, createdAt}` at
 * a TID in the private space. Not one of the six: no public alias names
 * one, and it stays inside when the owner goes public.
 */
export const PRIVATE_APPROVAL = 'tools.umbrae.private.approval'
/** The public pointer to the serving app, at `self` in the public repo. */
export const PRIVATE_DECLARATION = 'tools.umbrae.private.declaration'
/** The self-label that hides the account from signed-out viewers. */
export const NO_UNAUTHENTICATED = '!no-unauthenticated'

export const FEED_POST = 'app.bsky.feed.post'
export const FEED_REPOST = 'app.bsky.feed.repost'
export const FEED_LIKE = 'app.bsky.feed.like'
export const FEED_THREADGATE = 'app.bsky.feed.threadgate'
export const FEED_POSTGATE = 'app.bsky.feed.postgate'

/** What a private space holds; anything else doesn't count. */
export const PRIVATE_COLLECTIONS = [
  FEED_POST,
  FEED_REPOST,
  FEED_LIKE,
  FEED_THREADGATE,
  FEED_POSTGATE,
  PRIVATE_RULES,
] as const

/** The records that move with a post, in the order they move. */
export const MOVED_COLLECTIONS = [
  FEED_POST,
  FEED_THREADGATE,
  FEED_POSTGATE,
  FEED_REPOST,
  FEED_LIKE,
] as const

/** An account's private space. */
export function privateSpace(owner: string): Result<SpaceRef, UriError> {
  return SpaceRef.create(owner, PRIVATE_SPACE_TYPE, PRIVATE_SKEY)
}

export function isPrivateSpace(space: SpaceRef): boolean {
  return space.spaceType === PRIVATE_SPACE_TYPE && space.skey === PRIVATE_SKEY
}

/**
 * Check a private space's policy: the type and key, and a published
 * managed policy naming `app` (the owner's serving app). Returns why it
 * fails, or undefined.
 */
export function checkPrivatePolicy(
  space: SpaceRef,
  app: string,
  policy: Policy,
): 'NotUmbrae' | 'WrongPolicy' | 'Unpublished' | undefined {
  if (!isPrivateSpace(space)) return 'NotUmbrae'
  if (policy.kind !== 'managed' || policy.managingApp !== app) {
    return 'WrongPolicy'
  }
  return policy.publishPolicy ? undefined : 'Unpublished'
}

const AT = 'at://'

/** A public record address, split; undefined if it isn't one. */
function publicParts(
  uri: string,
): {did: string; collection: string; rkey: string} | undefined {
  if (!uri.startsWith(AT)) return undefined
  const [did, collection, rkey, ...rest] = uri.slice(AT.length).split('/')
  if (rest.length || !did || !collection || !rkey || !isValidDid(did)) {
    return undefined
  }
  return {did, collection, rkey}
}

/**
 * The private-space form of a public record address:
 * `at://{did}/{coll}/{rkey}` to
 * `at:space/{did}/tools.umbrae.private/self/{did}/{coll}/{rkey}`.
 * Undefined if it isn't a record address.
 */
export function privateUri(publicUri: string): string | undefined {
  const parts = publicParts(publicUri)
  if (!parts) return undefined
  const space = privateSpace(parts.did)
  if (!space.ok) return undefined
  const uri = space.value.record(parts.did, parts.collection, parts.rkey)
  return uri.ok ? uri.value.toString() : undefined
}

/**
 * The public form of a private-space record address, for the owner's own
 * records only: undefined for any other space, or another author's record.
 */
export function publicUri(spaceUri: string): string | undefined {
  const parsed = SpaceRecordUri.parse(spaceUri)
  if (!parsed.ok) return undefined
  const {space, author, collection, rkey} = parsed.value
  if (!isPrivateSpace(space) || author !== space.authority) return undefined
  return `${AT}${author}/${collection}/${rkey}`
}

/**
 * Whether `target` names a record in `space`: its space form, or the
 * owner's public alias for one of the space's collections.
 */
function inSpace(target: Target, space: SpaceRef): boolean {
  return target.kind === 'hidden'
    ? target.uri.space.equals(space)
    : target.uri.did === space.authority &&
        (PRIVATE_COLLECTIONS as readonly string[]).includes(
          target.uri.collection,
        )
}

/** Whether `target` names one of the owner's posts, in either form. */
function ownerPost(target: Target, space: SpaceRef): boolean {
  return target.kind === 'hidden'
    ? target.uri.space.equals(space) &&
        target.uri.author === space.authority &&
        target.uri.collection === FEED_POST
    : target.uri.did === space.authority && target.uri.collection === FEED_POST
}

/**
 * Whether any string in a value names a space address that isn't exactly
 * a record in `space` (one inside other text counts too).
 */
function namesOtherSpace(v: unknown, space: SpaceRef): boolean {
  if (typeof v === 'string') {
    if (!containsSpaceUri(v)) return false
    if (!isSpaceUri(v)) return true
    const parsed = SpaceRecordUri.parse(v)
    return !(parsed.ok && parsed.value.space.equals(space))
  }
  if (Array.isArray(v)) return v.some(x => namesOtherSpace(x, space))
  if (isObj(v)) return Object.values(v).some(x => namesOtherSpace(x, space))
  return false
}

function refTarget(v: unknown): Target | undefined {
  if (!isObj(v) || typeof v.uri !== 'string') return undefined
  const target = parseTarget(v.uri)
  return target.ok ? target.value : undefined
}

/** What a record in a private space is, when it counts there. */
export type PrivateRecord =
  /** The owner's own: a moved or new record, or its rules. */
  | {kind: 'owner'; collection: string}
  /** The owner's approval of one follower (v0.9.1). */
  | {kind: 'approval'; subject: string; createdAt: string}
  /** Another account's record acting on the owner's thread. */
  | {kind: 'interaction'; collection: string}

/**
 * Validate a record in a private space for what Umbrae's rules use (§1;
 * the PDS checks the native schemas). Undefined for a collection that
 * isn't the space's (it doesn't count); throws `Invalid` for one that
 * breaks the rules:
 * - `$type` matching; TID keys, the gates at their post's key, the rules
 *   the owner's at `self`;
 * - no space address but this space's records, anywhere in the value;
 * - another account's record counts only acting on the owner's thread: a
 *   reply whose root is the owner's post and whose parent is in this space,
 *   or a quote of a record here; a like or repost of a record here; a
 *   postgate on its own post here. Only the owner's threadgates count;
 * - a like's or repost's `via` (v0.10.1), if any, is a strong ref; a hidden
 *   one is a repost in this space.
 */
export function validatePrivateRecord(
  uri: SpaceRecordUri,
  value: Record<string, unknown>,
): PrivateRecord | undefined {
  const space = uri.space
  if (!isPrivateSpace(space))
    throw new Invalid('not a tools.umbrae.private space')
  const collection = uri.collection
  if (collection === PRIVATE_APPROVAL) return approval(uri, value)
  if (!(PRIVATE_COLLECTIONS as readonly string[]).includes(collection)) {
    return undefined
  }
  if (value.$type !== collection) {
    throw new Invalid('$type must match the collection')
  }
  if (namesOtherSpace(value, space)) {
    throw new Invalid('a private record names records only in its own space')
  }
  const own = uri.author === space.authority
  if (collection === PRIVATE_RULES) {
    if (!own || uri.rkey !== PRIVATE_SKEY) {
      throw new Invalid('the rules are the owner’s, at rkey self')
    }
    return {kind: 'owner', collection}
  }
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  const kind = own ? 'owner' : 'interaction'
  switch (collection) {
    case FEED_POST: {
      const reply = isObj(value.reply) ? value.reply : undefined
      const root = refTarget(reply?.root)
      const parent = refTarget(reply?.parent)
      const embed = isObj(value.embed) ? value.embed : undefined
      const quoted =
        refTarget(embed?.record) ??
        refTarget(isObj(embed?.record) ? embed.record.record : undefined)
      const acts =
        (root !== undefined &&
          parent !== undefined &&
          ownerPost(root, space) &&
          inSpace(parent, space)) ||
        (quoted !== undefined && inSpace(quoted, space))
      if (!own && !acts) {
        throw new Invalid(
          'another account’s post counts only as a reply or quote in the owner’s thread',
        )
      }
      return {kind, collection}
    }
    case FEED_LIKE:
    case FEED_REPOST: {
      const subject = refTarget(value.subject)
      if (!subject) throw new Invalid('a like or repost needs its subject')
      if (!own && !inSpace(subject, space)) {
        throw new Invalid(
          'another account’s like or repost counts only on a record in this space',
        )
      }
      // `via`, as upstream: a strong ref to the repost it came through. A
      // hidden one is a repost in this space; other spaces were refused above.
      if (value.via !== undefined) {
        const via = strongRef(value.via).target
        if (via.kind === 'hidden' && via.uri.collection !== FEED_REPOST) {
          throw new Invalid('a hidden via must be a repost in this space')
        }
      }
      return {kind, collection}
    }
    default: {
      if (!own && collection === FEED_THREADGATE) {
        throw new Invalid('only the owner’s threadgates count')
      }
      const post =
        typeof value.post === 'string' ? parseTarget(value.post) : undefined
      if (!post?.ok) throw new Invalid('a gate names its post')
      const t = post.value
      const atItsPost =
        t.kind === 'hidden'
          ? t.uri.space.equals(space) &&
            t.uri.author === uri.author &&
            t.uri.collection === FEED_POST &&
            t.uri.rkey === uri.rkey
          : own &&
            t.uri.did === uri.author &&
            t.uri.collection === FEED_POST &&
            t.uri.rkey === uri.rkey
      if (!atItsPost) {
        throw new Invalid('a gate is its author’s, at its own post’s key')
      }
      return {kind, collection}
    }
  }
}

/**
 * An approval: only the owner's counts, at a TID, naming a DID other than
 * the owner's. Throws `Invalid`.
 */
function approval(
  uri: SpaceRecordUri,
  value: Record<string, unknown>,
): PrivateRecord {
  const owner = uri.space.authority
  if (uri.author !== owner)
    throw new Invalid('only the owner’s approvals count')
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  if (value.$type !== PRIVATE_APPROVAL) {
    throw new Invalid('$type must match the collection')
  }
  const subject = value.subject
  if (typeof subject !== 'string' || !isValidDid(subject)) {
    throw new Invalid('an approval’s subject is a DID')
  }
  if (subject === owner) throw new Invalid('the owner doesn’t approve itself')
  const createdAt = value.createdAt
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
    throw new Invalid('createdAt must be a datetime')
  }
  return {kind: 'approval', subject, createdAt}
}

/**
 * The owner's approved followers: the subjects of its valid approvals in
 * its private space. Others' approvals, invalid ones and records of any
 * other space count for nothing; several approvals of one account keep it
 * approved until the last goes.
 */
export function approvedFollowers(
  owner: string,
  records: {uri: string; value: unknown}[],
): Set<string> {
  const space = privateSpace(owner)
  const out = new Set<string>()
  if (!space.ok) return out
  for (const r of records) {
    const uri = SpaceRecordUri.parse(r.uri)
    if (
      !uri.ok ||
      !uri.value.space.equals(space.value) ||
      uri.value.collection !== PRIVATE_APPROVAL ||
      !isObj(r.value)
    ) {
      continue
    }
    try {
      const read = approval(uri.value, r.value)
      if (read.kind === 'approval') out.add(read.subject)
    } catch {
      // Not a valid approval: it counts for nothing.
    }
  }
  return out
}

/**
 * Where a private actor writes (§4), given the subject it acts on (a
 * reply's parent, a like's, repost's or quote's subject; none for a new
 * post): an interaction on a hidden record goes where hidden placement puts
 * it (for a record in a private space, that space; for a group's, the
 * group); anything else into the actor's own private space. A public
 * actor acting on a private-space record writes into that space too, which
 * hidden placement already gives. A subject named by the public alias of a
 * private owner's record goes to that owner's space when `privateOwner`
 * says the owner is private.
 */
export function privatePlacement(
  actor: string,
  subject: string | undefined,
  {
    actorIsPrivate,
    privateOwner = () => false,
  }: {actorIsPrivate: boolean; privateOwner?: (did: string) => boolean},
): SpaceRef | undefined {
  if (subject) {
    const target = parseTarget(subject)
    if (target.ok) {
      const t = target.value
      if (t.kind === 'hidden') return likeSpace(actor, t.uri)
      if (privateOwner(t.uri.did)) {
        const space = privateSpace(t.uri.did)
        if (space.ok) return space.value
      }
    }
  }
  if (!actorIsPrivate) return undefined
  const own = privateSpace(actor)
  return own.ok ? own.value : undefined
}

/**
 * Where a post that both replies and quotes goes: where both point. Two
 * different spaces can't be reconciled; that throws `Invalid`.
 */
export function replyQuotePlacement(
  reply: SpaceRef | undefined,
  quote: SpaceRef | undefined,
): SpaceRef | undefined {
  if (reply && quote && !reply.equals(quote)) {
    throw new Invalid('a reply can only quote a post from the same space')
  }
  return reply ?? quote
}

/** One record in the owner's private space, for going public. */
export type SpaceEntry = {
  /** Its space-form address. */
  uri: string
  value: Record<string, unknown>
}

/** The records in `space` a value names (aliases mapped), and whether it names another space. */
function references(v: unknown, space: SpaceRef) {
  const out: SpaceRecordUri[] = []
  let foreign = false
  const walk = (x: unknown) => {
    if (typeof x === 'string') {
      const t = parseTarget(x)
      if (
        t.ok &&
        t.value.kind === 'hidden' &&
        t.value.uri.space.equals(space)
      ) {
        out.push(t.value.uri)
      } else if (
        t.ok &&
        t.value.kind === 'public' &&
        t.value.uri.did === space.authority
      ) {
        const u = space.record(
          t.value.uri.did,
          t.value.uri.collection,
          t.value.uri.rkey,
        )
        if (u.ok) out.push(u.value)
      } else if (containsSpaceUri(x)) {
        foreign = true
      }
    } else if (Array.isArray(x)) {
      x.forEach(walk)
    } else if (isObj(x)) {
      Object.values(x).forEach(walk)
    }
  }
  walk(v)
  return {refs: out, foreign}
}

/** Every record address a value names, either form (for display). */
export function referencesIn(v: unknown): string[] {
  const out: string[] = []
  const walk = (x: unknown) => {
    if (typeof x === 'string') {
      if (x.startsWith(AT) || x.startsWith('at:space/')) out.push(x)
    } else if (Array.isArray(x)) {
      x.forEach(walk)
    } else if (isObj(x)) {
      Object.values(x).forEach(walk)
    }
  }
  walk(v)
  return out
}

/**
 * The records that stay in the space when the owner goes public (§6), to a
 * fixpoint: the rules and anything outside the five native collections,
 * every other account's record, an owner's record naming another space,
 * and every owner's record that names (in either form) a record that
 * stays, or another account's record here (which needn't be among
 * `entries`: the owner can't list others' repos).
 */
export function staysPrivate(
  owner: string,
  entries: SpaceEntry[],
): Set<string> {
  const space = privateSpace(owner)
  if (!space.ok) return new Set(entries.map(e => e.uri))
  const stays = new Set<string>()
  const own: {uri: string; refs: SpaceRecordUri[]}[] = []
  for (const e of entries) {
    const parsed = SpaceRecordUri.parse(e.uri)
    if (!parsed.ok || !parsed.value.space.equals(space.value)) {
      stays.add(e.uri)
      continue
    }
    const native =
      (PRIVATE_COLLECTIONS as readonly string[]).includes(
        parsed.value.collection,
      ) && parsed.value.collection !== PRIVATE_RULES
    if (parsed.value.author !== owner || !native) {
      stays.add(e.uri)
      continue
    }
    const {refs, foreign} = references(e.value, space.value)
    if (foreign) stays.add(e.uri)
    else own.push({uri: e.uri, refs})
  }
  for (;;) {
    const before = stays.size
    for (const {uri, refs} of own) {
      if (
        !stays.has(uri) &&
        refs.some(r => r.author !== owner || stays.has(r.toString()))
      ) {
        stays.add(uri)
      }
    }
    if (stays.size === before) return stays
  }
}

/**
 * A record going public: each space-form address of the owner's own
 * records in its private space rewritten to the public form. Anything else
 * is unchanged (a record still naming a hidden one stays: check with
 * `leaksHidden`).
 */
export function goingPublicValue<T>(owner: string, value: T): T {
  const space = privateSpace(owner)
  if (!space.ok) return value
  const rewrite = (x: unknown): unknown => {
    if (typeof x === 'string') {
      const t = isSpaceUri(x) ? SpaceRecordUri.parse(x) : undefined
      return t?.ok &&
        t.value.space.equals(space.value) &&
        t.value.author === owner
        ? `${AT}${owner}/${t.value.collection}/${t.value.rkey}`
        : x
    }
    if (Array.isArray(x)) return x.map(rewrite)
    if (isObj(x)) {
      return Object.fromEntries(
        Object.entries(x).map(([k, v]) => [k, rewrite(v)]),
      )
    }
    return x
  }
  return rewrite(value) as T
}

/*
 * The rules (§2): who may see the account, checked live by the serving
 * app (`tools.umbrae.private.rules`).
 */
export const RULE_APPROVED_FOLLOWERS = `${PRIVATE_RULES}#approvedFollowers`
export const RULE_FOLLOWING = `${PRIVATE_RULES}#following`
export const RULE_MUTUALS = `${PRIVATE_RULES}#mutuals`
export const RULE_LIST = `${PRIVATE_RULES}#list`

/** One allow rule; a viewer passing any of them may see the account. */
export type PrivateRule =
  /** Members of the owner's followers space. */
  | {kind: 'approvedFollowers'}
  /** Accounts the owner follows publicly. */
  | {kind: 'following'}
  /** Accounts that follow each other publicly with the owner. */
  | {kind: 'mutuals'}
  /** Members of one of the owner's own public lists. */
  | {kind: 'list'; list: string}

/** With no rules record, approved followers alone. */
export const DEFAULT_PRIVATE_RULES: PrivateRule[] = [
  {kind: 'approvedFollowers'},
]

/** Whether `list` is one of `owner`'s own public lists. */
function ownList(owner: string, list: string): boolean {
  const parts = publicParts(list)
  return parts?.did === owner && parts.collection === 'app.bsky.graph.list'
}

/**
 * The rules record for `allow` (an empty list: the owner alone). Throws
 * `Invalid` for a list that isn't the owner's own, or a rule given twice.
 */
export function privateRulesRecord(
  owner: string,
  allow: PrivateRule[],
  createdAt: string,
  updatedAt?: string,
  /**
   * v0.9.1: approved followers are the approvals only. Set from the start
   * now; an account made private before sets it once its copy is done.
   * Kept on every rewrite.
   */
  approvalsInSpace?: boolean,
): Record<string, unknown> {
  const seen = new Set<string>()
  const entries = allow.map(rule => {
    const key = rule.kind === 'list' ? `list ${rule.list}` : rule.kind
    if (seen.has(key)) throw new Invalid('a rule is listed twice')
    seen.add(key)
    switch (rule.kind) {
      case 'approvedFollowers':
        return {$type: RULE_APPROVED_FOLLOWERS}
      case 'following':
        return {$type: RULE_FOLLOWING}
      case 'mutuals':
        return {$type: RULE_MUTUALS}
      case 'list':
        if (!ownList(owner, rule.list)) {
          throw new Invalid('a list rule names one of the owner’s own lists')
        }
        return {$type: RULE_LIST, list: rule.list}
    }
  })
  return {
    $type: PRIVATE_RULES,
    allow: entries,
    createdAt,
    ...(updatedAt ? {updatedAt} : {}),
    ...(approvalsInSpace ? {approvalsInSpace: true} : {}),
  }
}

/**
 * The migration marker on a stored rules record: whether approved
 * followers are the approvals only. Absent and `false` read the same;
 * anything else refuses the record (`'invalid'`).
 */
export function approvalsInSpace(
  record: Record<string, unknown> | undefined,
): boolean | 'invalid' {
  const v = record?.approvalsInSpace
  if (v === undefined) return false
  return typeof v === 'boolean' ? v : 'invalid'
}

/**
 * The rules a stored record lists, as the app reads them: unknown types
 * and lists that aren't the owner's grant nothing and are left out; no
 * record means approved followers alone; a malformed one, nobody.
 */
export function readPrivateRules(
  owner: string,
  record: Record<string, unknown> | undefined,
): PrivateRule[] {
  if (!record) return DEFAULT_PRIVATE_RULES
  if (!Array.isArray(record.allow)) return []
  // A malformed marker refuses the record: the owner alone.
  if (approvalsInSpace(record) === 'invalid') return []
  return record.allow.flatMap((entry): PrivateRule[] => {
    if (!isObj(entry)) return []
    switch (entry.$type) {
      case RULE_APPROVED_FOLLOWERS:
        return [{kind: 'approvedFollowers'}]
      case RULE_FOLLOWING:
        return [{kind: 'following'}]
      case RULE_MUTUALS:
        return [{kind: 'mutuals'}]
      case RULE_LIST:
        return typeof entry.list === 'string' && ownList(owner, entry.list)
          ? [{kind: 'list', list: entry.list}]
          : []
      default:
        return []
    }
  })
}

/*
 * Legacy blob refs (`{cid, mimeType}`) are refused in a space even with
 * validation off (§6): the mover rewrites each to `{$type: 'blob', ref,
 * mimeType, size}`, the size from the blob's `content-length`.
 */

function isLegacyBlob(x: unknown): x is {cid: string; mimeType: string} {
  return (
    isObj(x) &&
    x.$type === undefined &&
    typeof x.cid === 'string' &&
    typeof x.mimeType === 'string' &&
    Object.keys(x).every(k => k === 'cid' || k === 'mimeType')
  )
}

/** The CIDs of every legacy blob ref in a record. */
export function legacyBlobCids(value: unknown): string[] {
  const out = new Set<string>()
  const walk = (x: unknown) => {
    if (isLegacyBlob(x)) out.add(x.cid)
    else if (Array.isArray(x)) x.forEach(walk)
    else if (isObj(x)) Object.values(x).forEach(walk)
  }
  walk(value)
  return [...out]
}

/**
 * A record with each legacy blob ref rewritten, given the blobs' sizes.
 * Throws `Invalid` for one whose size isn't known.
 */
export function withModernBlobs<T>(value: T, sizes: Map<string, number>): T {
  const rewrite = (x: unknown): unknown => {
    if (isLegacyBlob(x)) {
      const size = sizes.get(x.cid)
      if (size === undefined) throw new Invalid('a blob’s size is unknown')
      return {$type: 'blob', ref: {$link: x.cid}, mimeType: x.mimeType, size}
    }
    if (Array.isArray(x)) return x.map(rewrite)
    if (isObj(x)) {
      return Object.fromEntries(
        Object.entries(x).map(([k, v]) => [k, rewrite(v)]),
      )
    }
    return x
  }
  return rewrite(value) as T
}
