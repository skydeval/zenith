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
 */

import {
  EXEMPTION_LABEL,
  EXEMPTION_LABELER,
  EXEMPTION_LIST,
  LIST,
  LIST_SPACE_TYPE,
  LISTITEM,
  SELF_RKEY,
  SPACE_TYPE,
} from './lexicons'
import {type BlobRef, imageBlob} from './social'
import {isSpaceUri, isValidDid, isValidTid, SpaceRecordUri} from './uri'
import {
  datetime,
  Invalid,
  isObj,
  mentionsSpaceUri,
  parsePublicUri,
  type PublicUri,
  string,
} from './validate'

type Obj = Record<string, unknown>

const PUBLIC_LIST = 'app.bsky.graph.list'

/**
 * What a list is for. New lists are `mod` or `curate`; `block` and `mute`
 * are legacy: mod lists whose default action is that value, kept on edit.
 */
export type Purpose = 'mod' | 'curate' | 'block' | 'mute'

/** How a mod list applies to whoever applies it. `block` is the stronger. */
export type ListAction = 'mute' | 'block'

/** Whether this is a moderation list, legacy or not. */
export function isModPurpose(purpose: Purpose): boolean {
  return purpose !== 'curate'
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
    purpose !== 'mute'
  ) {
    throw new Invalid(
      'list purpose must be mod or curate (or legacy block or mute)',
    )
  }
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
