/*
 * Hidden lists and exemptions. Ported from Umbrae v0.4.1
 * (`umbrae-lexicons/src/list.rs`, commit 1c5ffc3); tests in
 * `__tests__/list-test.ts`.
 *
 * - A **personal** list (`tools.umbrae.list`, TID key), its entries
 *   (`tools.umbrae.listitem`, naming the list by its record key) and
 *   exemptions (`tools.umbrae.exemption`) live in the owner's only-me
 *   group, written by the owner.
 * - A **shared** list is its own space (`tools.umbrae.listSpace`, TID key):
 *   the list record at `self`, entries with TID keys and no `list` field,
 *   all written by the authority. Subscribers are read-only members and the
 *   member list is unpublished, so no app serves these spaces: clients read
 *   them from the owner's PDS.
 * - Entries and exemptions name accounts by DID. Nothing names a hidden
 *   record, except an exemption's `kind.list`: a public
 *   `app.bsky.graph.list`, one of the owner's own personal lists, or a
 *   shared list's `self` record.
 * - v0.10.0 (2ad3b0a): a list is a mod list or a curate list (`Purpose`).
 *   Whoever applies a mod list chooses mute or block (`ListAction`) in
 *   their own `tools.umbrae.listSubscription`; `listAction` resolves it.
 *   Legacy `block` and `mute` lists are mod lists with that default, kept
 *   on edit. A list may carry an avatar, read only through its space.
 * - v0.10.3: `descriptionFacets` and `labels`, checked; a subscription may
 *   name a public `app.bsky.graph.list` (`publicListAction`).
 * - v0.10.6: the `reference` purpose, starter packs (`tools.umbrae.starterpack`)
 *   and opt-outs (`tools.umbrae.listOptOut`), and `starterpackAccounts`.
 */

import {isCommunitySkey} from './community-key'
import {
  EXEMPTION_LABEL,
  EXEMPTION_LABELER,
  EXEMPTION_LIST,
  FEED,
  FEED_GENERATOR,
  LIST,
  LIST_SPACE_TYPE,
  LISTITEM,
  PUBLIC_MODLIST,
  SELF_RKEY,
  SPACE_TYPE,
} from './lexicons'
import {type BlobRef, imageBlob} from './social'
import {isSpaceUri, isValidDid, isValidTid, SpaceRecordUri} from './uri'
import {
  datetime,
  facets,
  inReach,
  Invalid,
  isAudienceSpace,
  isObj,
  mentionsSpaceUri,
  parsePublicUri,
  type PublicUri,
  selfLabels,
  string,
  type StrongRef,
  strongRef,
} from './validate'

type Obj = Record<string, unknown>

const PUBLIC_LIST = 'app.bsky.graph.list'

/**
 * What a list is for. New lists are `mod` or `curate`; `block` and `mute`
 * are legacy: mod lists whose default action is that value, kept on edit.
 */
export type Purpose = 'mod' | 'curate' | 'block' | 'mute' | 'reference'

/** How a mod list applies to whoever applies it. `block` is the stronger. */
export type ListAction = 'mute' | 'block'

/** Whether this is a moderation list, legacy or not. */
export function isModPurpose(purpose: Purpose): boolean {
  return purpose === 'mod' || purpose === 'block' || purpose === 'mute'
}

/** A legacy list's default action; none for `mod` and `curate`. */
export function legacyDefault(purpose: Purpose): ListAction | undefined {
  return purpose === 'block' || purpose === 'mute' ? purpose : undefined
}

/** The stronger of two actions: `block` over `mute`. */
export function strongerAction(
  a: ListAction | undefined,
  b: ListAction | undefined,
): ListAction | undefined {
  return a === 'block' || b === 'block' ? 'block' : (a ?? b)
}

export type List = {
  purpose: Purpose
  name: string
  description: string | undefined
  /**
   * The list's picture: png, jpeg or webp, at most 1 MB. Readable only
   * where the list lives, through that space's `getBlob`.
   */
  avatar: BlobRef | undefined
  createdAt: string
}

/** One account on a list; `list` is a personal list's record key. */
export type ListItem = {
  subject: string
  list: string | undefined
  createdAt: string
}

export type ListRef =
  {kind: 'public'; uri: PublicUri} | {kind: 'hidden'; uri: SpaceRecordUri}

export type ExemptionKind =
  /** Ignore one label value from one labeler on the subject. */
  | {kind: 'label'; labeler: string; val: string}
  /** Ignore every label from one labeler on the subject. */
  | {kind: 'labeler'; labeler: string}
  /** Don't apply one mute or block list to the subject. */
  | {kind: 'list'; list: ListRef}

export type Exemption = {
  subject: string
  kind: ExemptionKind
  createdAt: string
}

export type ListRecord =
  {kind: 'list'; list: List} | {kind: 'item'; item: ListItem}

/**
 * Validate a record read from a shared list space, given its full URI.
 * Undefined for a collection that isn't Umbrae's (the PDS's published
 * policy record). Throws `Invalid`.
 */
export function validateListRecord(
  uri: SpaceRecordUri,
  value: Obj,
): ListRecord | undefined {
  const space = uri.space
  if (space.spaceType !== LIST_SPACE_TYPE || !isValidTid(space.skey)) {
    throw new Invalid('not a tools.umbrae.listSpace space')
  }
  const collection = uri.collection
  if (
    collection.startsWith('tools.umbrae.') &&
    collection !== LIST &&
    collection !== LISTITEM
  ) {
    throw new Invalid('only lists and list items belong in a list space')
  }
  if (collection !== LIST && collection !== LISTITEM) return undefined
  if (uri.author !== space.authority) {
    throw new Invalid('only the list owner’s records count')
  }
  typeMatches(value, collection)
  if (collection === LIST) {
    if (uri.rkey !== SELF_RKEY) {
      throw new Invalid('a shared list’s record sits at rkey self')
    }
    return {kind: 'list', list: list(value)}
  }
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  if ('list' in value) throw new Invalid('a shared list’s entries name no list')
  return {kind: 'item', item: listitem(value, false)}
}

function typeMatches(m: Obj, collection: string) {
  if (m.$type !== collection) {
    throw new Invalid('$type must match the collection')
  }
}

export function list(m: Obj): List {
  noHidden(m)
  const purpose = m.purpose
  if (purpose === undefined) throw new Invalid('list purpose is required')
  if (
    purpose !== 'mod' &&
    purpose !== 'curate' &&
    purpose !== 'block' &&
    purpose !== 'mute' &&
    purpose !== 'reference'
  ) {
    throw new Invalid(
      'list purpose must be mod, curate or reference (or legacy block or mute)',
    )
  }
  // As upstream; checked, not returned.
  facets(m.descriptionFacets)
  selfLabels(m.labels)
  const name = string(m, 'name', 1, 640, 64)
  if (name === undefined) throw new Invalid('name is required')
  return {
    purpose,
    name,
    description: string(m, 'description', 0, 3000, 300),
    avatar: imageBlob(m.avatar),
    createdAt: datetime(m, 'createdAt'),
  }
}

/** A hidden starter pack (v0.10.6): by an audience space's authority, at a TID. */
export type Starterpack = {
  name: string
  description: string | undefined
  /**
   * The TID key of a `tools.umbrae.list` in the same repo and space. Its
   * purpose must be `reference` or `curate`; readers check, since
   * validation sees only the key.
   */
  list: string
  /**
   * Up to 3: `tools.umbrae.feedGenerator` records in the pack's own space,
   * or in a community, generators or `tools.umbrae.feed` records in any
   * space of the same community.
   */
  feeds: StrongRef[]
  createdAt: string
}

/** A request to be left out of a hidden reference list's presentation. */
export type ListOptOut = {
  /**
   * A `tools.umbrae.list`: in this record's own space, or in a community,
   * in any space of the same community.
   */
  subject: StrongRef
  createdAt: string
}

export function starterpack(m: Obj, uri: SpaceRecordUri): Starterpack {
  const space = uri.space
  if (!isAudienceSpace(space) || uri.author !== space.authority) {
    throw new Invalid(
      'a starter pack is by the authority of a group, followers, community or everyone space',
    )
  }
  if (!isValidTid(uri.rkey)) throw new Invalid('record key must be a TID')
  let feeds: StrongRef[] = []
  if (m.feeds !== undefined) {
    if (!Array.isArray(m.feeds) || m.feeds.length > 3) {
      throw new Invalid('feeds must be an array of at most 3')
    }
    const community = isCommunitySkey(space.skey)
    feeds = m.feeds.map(f => {
      const r = strongRef(f)
      const t = r.target
      if (
        t.kind !== 'hidden' ||
        !inReach(space, t.uri.space) ||
        !(
          t.uri.collection === FEED_GENERATOR ||
          (community && t.uri.collection === FEED)
        )
      ) {
        throw new Invalid(
          'a starter pack’s feeds are generators in its own space, or feeds of its community',
        )
      }
      return r
    })
  }
  const rest: Obj = {...m}
  if (Array.isArray(rest.feeds)) {
    rest.feeds = rest.feeds.map(f => {
      if (!isObj(f)) return f
      const {uri: _uri, ...others} = f
      return others
    })
  }
  noHidden(rest)
  facets(m.descriptionFacets)
  if (typeof m.list !== 'string' || !isValidTid(m.list)) {
    throw new Invalid('a starter pack names its list by TID key')
  }
  const name = string(m, 'name', 1, 500, 50)
  if (name === undefined) throw new Invalid('a starter pack needs a name')
  return {
    name,
    description: string(m, 'description', 0, 3000, 300),
    list: m.list,
    feeds,
    createdAt: datetime(m, 'createdAt'),
  }
}

export function listOptOut(m: Obj, uri: SpaceRecordUri): ListOptOut {
  const space = uri.space
  if (!isAudienceSpace(space) || !isValidTid(uri.rkey)) {
    throw new Invalid(
      'an opt-out lives at a TID in a group, followers, community or everyone space',
    )
  }
  // In a community everyone writes only into their own space.
  if (isCommunitySkey(space.skey) && uri.author !== space.authority) {
    throw new Invalid('in a community, an opt-out is in the opter’s own space')
  }
  const subject = strongRef(m.subject)
  const t = subject.target
  if (
    t.kind !== 'hidden' ||
    !inReach(space, t.uri.space) ||
    t.uri.collection !== LIST
  ) {
    throw new Invalid(
      'an opt-out names a list in its own space, or in its community',
    )
  }
  const rest: Obj = {...m}
  if (isObj(rest.subject)) {
    const {uri: _uri, ...others} = rest.subject
    rest.subject = others
  }
  noHidden(rest)
  return {subject, createdAt: datetime(m, 'createdAt')}
}

/**
 * The accounts a hidden starter pack shows `viewer`, in the list's order,
 * or undefined when it shows none. Ported from
 * `umbrae::list::starterpack_accounts` (v0.10.6):
 * - the pack at `packUri` names, by key, the list at `listUri`, in the same
 *   repo and space, whose purpose is `reference` or `curate`;
 * - the viewer may see the list (`maySeeList`);
 * - `entries` are the list's items, from the same repo and space; those
 *   naming another list are skipped;
 * - for a reference list, an opt-out leaves its author out, but only from
 *   an account that is on the list and may see it.
 *
 * "Follow all" writes ordinary follows and grants no membership of
 * anything; a public follow made from a hidden pack carries no `via`.
 */
export function starterpackAccounts(
  viewer: string | undefined,
  packUri: SpaceRecordUri,
  pack: Starterpack,
  listUri: SpaceRecordUri,
  list: List,
  entries: Iterable<ListItem>,
  optOuts: Iterable<{uri: SpaceRecordUri; optOut: ListOptOut}>,
  maySeeList: (account: string) => boolean,
): string[] | undefined {
  const named =
    listUri.space.equals(packUri.space) &&
    listUri.author === packUri.author &&
    listUri.collection === LIST &&
    listUri.rkey === pack.list
  const usable = list.purpose === 'reference' || list.purpose === 'curate'
  if (!named || !usable || viewer === undefined || !maySeeList(viewer)) {
    return undefined
  }
  const accounts: string[] = []
  for (const e of entries) {
    if (e.list === listUri.rkey && !accounts.includes(e.subject)) {
      accounts.push(e.subject)
    }
  }
  if (list.purpose !== 'reference') return accounts
  const at = listUri.toString()
  const out = new Set<string>()
  for (const {uri, optOut} of optOuts) {
    const t = optOut.subject.target
    const a = uri.author
    if (
      t.kind === 'hidden' &&
      t.uri.toString() === at &&
      accounts.includes(a) &&
      maySeeList(a)
    ) {
      out.add(a)
    }
  }
  return accounts.filter(a => !out.has(a))
}

/**
 * How the viewer applies the public `app.bsky.graph.list` at `listUri`,
 * whose `purpose` the client read from the public list itself, given the
 * viewer's own subscriptions (those naming another list are skipped).
 * Ported from `umbrae::list::public_list_action` (v0.10.3):
 * - `#modlist`: the strongest `action` among the viewer's subscriptions to
 *   it; undefined if none has one;
 * - any other purpose: undefined.
 *
 * It applies in the viewer's own client only: a `block` hides the list's
 * accounts from the viewer, and never the viewer from them.
 */
export function publicListAction(
  listUri: string,
  purpose: string | undefined,
  subscriptions: Iterable<{list: {uri: string}; action?: ListAction}>,
): ListAction | undefined {
  if (purpose !== PUBLIC_MODLIST) return undefined
  let strongest: ListAction | undefined
  for (const s of subscriptions) {
    if (s.list.uri !== listUri || !s.action) continue
    strongest = strongerAction(strongest, s.action)
  }
  return strongest
}

/** A subscription's `action`, when present: `mute` or `block`. */
export function listAction(v: unknown): ListAction | undefined {
  if (v === undefined) return undefined
  if (v === 'mute' || v === 'block') return v
  throw new Invalid('a subscription’s action must be mute or block')
}

/**
 * Whether `u` is a shared list's record: `self` in a list space with a
 * TID key, by its authority.
 */
export function isSharedList(u: SpaceRecordUri): boolean {
  const sp = u.space
  return (
    sp.spaceType === LIST_SPACE_TYPE &&
    isValidTid(sp.skey) &&
    u.author === sp.authority &&
    u.collection === LIST &&
    u.rkey === SELF_RKEY
  )
}

/**
 * How `viewer` applies `list`, the record at `listUri`, given the viewer's
 * own subscriptions (those naming another list are skipped; matched by
 * URI, the CID ignored). `listSpaceMember`: the viewer is a member of the
 * list's list space, which matters only for a legacy list there. Ported
 * from `umbrae::list::list_action` (2ad3b0a).
 *
 * - curate: nothing.
 * - mod: the strongest `action` among the viewer's subscriptions to it;
 *   nothing if none has one.
 * - legacy `block` or `mute`: each subscription counts as its `action`, or
 *   the default without one, and the strongest applies. With no
 *   subscription, the owner and a list-space member apply the default.
 *
 * It doesn't decide visibility: apply only lists the viewer may still see.
 */
export function resolveListAction(
  viewer: string,
  listUri: SpaceRecordUri,
  list: List,
  subscriptions: Iterable<{
    /** The list subscribed to, by its address. */
    list: {uri: string}
    action?: ListAction
  }>,
  listSpaceMember: boolean,
): ListAction | undefined {
  if (!isModPurpose(list.purpose)) return undefined
  const fallback = legacyDefault(list.purpose)
  const at = listUri.toString()
  let any = false
  let strongest: ListAction | undefined
  for (const s of subscriptions) {
    if (s.list.uri !== at) continue
    any = true
    strongest = strongerAction(strongest, s.action ?? fallback)
  }
  if (any) return strongest
  const implicit =
    viewer === listUri.author ||
    (listSpaceMember && listUri.space.spaceType === LIST_SPACE_TYPE)
  return implicit ? fallback : undefined
}

/** `personal`: in only-me, where `list` is required. */
export function listitem(m: Obj, personal: boolean): ListItem {
  noHidden(m)
  let listKey: string | undefined
  if (m.list === undefined && !personal) {
    listKey = undefined
  } else if (personal && typeof m.list === 'string' && isValidTid(m.list)) {
    listKey = m.list
  } else {
    throw new Invalid('a personal list item names its list’s TID key')
  }
  return {
    subject: did(m, 'subject'),
    list: listKey,
    createdAt: datetime(m, 'createdAt'),
  }
}

/** `owner`: the only-me group's authority. */
export function exemption(m: Obj, owner: string): Exemption {
  const kind = m.kind
  if (!isObj(kind)) throw new Invalid('exemption kind must be an object')
  const rest: Obj = {...m}
  if (kind.$type === EXEMPTION_LIST) {
    const {list: _list, ...others} = kind
    rest.kind = others
  }
  noHidden(rest)
  let parsed: ExemptionKind
  if (kind.$type === EXEMPTION_LABEL) {
    const val = string(kind, 'val', 1, 128, 128)
    if (val === undefined) throw new Invalid('label val is required')
    parsed = {kind: 'label', labeler: did(kind, 'labeler'), val}
  } else if (kind.$type === EXEMPTION_LABELER) {
    parsed = {kind: 'labeler', labeler: did(kind, 'labeler')}
  } else if (kind.$type === EXEMPTION_LIST) {
    parsed = {kind: 'list', list: listRef(kind.list, owner)}
  } else {
    throw new Invalid('unknown exemption kind')
  }
  return {
    subject: did(m, 'subject'),
    kind: parsed,
    createdAt: datetime(m, 'createdAt'),
  }
}

function listRef(v: unknown, owner: string): ListRef {
  if (typeof v !== 'string') {
    throw new Invalid('an exemption’s list must be a URI')
  }
  if (!isSpaceUri(v)) {
    const uri = parsePublicUri(v)
    if (uri && uri.collection === PUBLIC_LIST) return {kind: 'public', uri}
    throw new Invalid('a public list must be an app.bsky.graph.list')
  }
  const parsed = SpaceRecordUri.parse(v)
  if (!parsed.ok) throw new Invalid('malformed space record URI')
  const u = parsed.value
  const sp = u.space
  const personal =
    sp.spaceType === SPACE_TYPE &&
    sp.skey === SELF_RKEY &&
    sp.authority === owner &&
    u.author === owner &&
    isValidTid(u.rkey)
  if ((u.collection === LIST && personal) || isSharedList(u)) {
    return {kind: 'hidden', uri: u}
  }
  throw new Invalid('a hidden list must be the owner’s own or a shared list')
}

function noHidden(m: Obj) {
  if (mentionsSpaceUri(m)) {
    throw new Invalid('this record may not name a hidden record')
  }
}

function did(m: Obj, key: string): string {
  const v = m[key]
  if (typeof v !== 'string' || !isValidDid(v)) {
    throw new Invalid('expected a DID')
  }
  return v
}
