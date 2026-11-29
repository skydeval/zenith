/*
 * Subscribing to someone's hidden list (Umbrae v0.7.0):
 * `tools.umbrae.listSubscription {list: strongRef, createdAt}` records in
 * the subscriber's own Only me group, at a TID key. A list lives in an
 * audience space (only-me, a group, a community or its owner's everyone
 * space) and that space sets who can subscribe; a subscription shows only
 * to its owner, and only while they may still see the list.
 *
 * Here: subscribing, unsubscribing and your subscriptions, kept in memory
 * per account and changed in place by the writes; the lists you can see
 * and one list's entries, from the serving app (prism design
 * umbrae-communities-v1); and applying the mute and block lists you
 * subscribe to, as your own lists apply (`applySubscribedHiddenLists`).
 * prism also adds subscribed block lists to your blocked set itself.
 *
 * v0.10.0 (2ad3b0a): a subscription carries the `action` a mod list applies
 * with, mute or block, and you subscribe to your own mod lists the same way.
 * One subscription per list: changing mute to block edits it. It may also
 * name a shared list's `self` record. Matching is by the list's address.
 */

import {useSyncExternalStore} from 'react'
import {type Client} from '@atproto/lex'
import {type AtUriString, toDatetimeString} from '@atproto/syntax'
import {t} from '@lingui/core/macro'
import {CID} from 'multiformats/cid'

import {nextTidStr} from '#/horizon/tid-clock'
import {app} from '#/lexicons'
import {ensureOnlyMe} from './groups'
import {
  getPublicSubscribedLists,
  getSubscribedHiddenLists,
  type HiddenList,
  setHiddenListUses,
  setPublicSubscribedLists,
  setSubscribedHiddenLists,
} from './lists'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {
  createSpaceRecord,
  deleteSpaceRecord,
  listSpaceRecords,
  putSpaceRecord,
} from './protocol'
import {
  type CommunityRef,
  communitySkey,
  readCommunityRef,
} from './rules/community-key'
import {BSKY_LIST, LIST, LIST_SUBSCRIPTION} from './rules/lexicons'
import {type ListAction, publicListAction, type Purpose} from './rules/list'
import {type BlobRef} from './rules/social'
import {isValidDid, SpaceRecordUri} from './rules/uri'
import {parsePublicUri, validateRecord} from './rules/validate'

export type HiddenListSubscription = {
  /** The subscription record's address. */
  uri: string
  /** The list subscribed to. */
  list: {uri: string; cid: string}
  /** How a mod list applies to you; a legacy list applies its default. */
  action?: ListAction
  createdAt: string
}

/** A subscription that can't be written or removed; carries a message. */
export class HiddenListSubscriptionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenListSubscriptionError'
  }
}

type Store = {did: string; subs: HiddenListSubscription[]; version: number}

let store: Store | undefined
const listeners = new Set<() => void>()

function set(did: string, subs: HiddenListSubscription[]) {
  store = {did, subs, version: (store?.version ?? 0) + 1}
  // They decide how each mod list applies.
  setHiddenListUses(did, subs)
  for (const listener of listeners) listener()
}

export function subscribeHiddenListSubscriptions(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Your list subscriptions as last read, newest first; none when not loaded. */
export function getHiddenListSubscriptions(
  did: string | undefined,
): HiddenListSubscription[] {
  return did && store?.did === did ? store.subs : []
}

/** Your list subscriptions, re-rendering on change. */
export function useHiddenListSubscriptions(
  did: string | undefined,
): HiddenListSubscription[] {
  useSyncExternalStore(subscribeHiddenListSubscriptions, () =>
    store?.did === did ? store?.version : 0,
  )
  return getHiddenListSubscriptions(did)
}

export function hiddenListSubscriptionsLoaded(did: string | undefined) {
  return !!did && store?.did === did
}

/** Whether you subscribe to `listUri`; undefined until read. */
export function isSubscribedToHiddenList(
  did: string | undefined,
  listUri: string,
): boolean | undefined {
  if (!hiddenListSubscriptionsLoaded(did)) return undefined
  return getHiddenListSubscriptions(did).some(s => s.list.uri === listUri)
}

export function resetHiddenListSubscriptions() {
  if (store) setHiddenListUses(store.did, undefined)
  store = undefined
  for (const listener of listeners) listener()
}

/** Read your subscriptions from your Only me group. Never throws. */
export async function loadHiddenListSubscriptions(pds: Client, did: string) {
  try {
    const space = await ensureOnlyMe(pds, did)
    const subs: HiddenListSubscription[] = []
    let cursor: string | undefined
    for (let page = 0; page < 20; page++) {
      const answer = await listSpaceRecords(pds, {
        space: space.toString(),
        repo: did,
        collection: LIST_SUBSCRIPTION,
        limit: 100,
        cursor,
      })
      for (const record of answer.records) {
        const uri = SpaceRecordUri.parse(record.uri)
        if (!uri.ok || !record.value || typeof record.value !== 'object') {
          continue
        }
        try {
          const read = validateRecord(
            uri.value,
            record.value as Record<string, unknown>,
          )
          if (read?.kind !== 'listSubscription') continue
          const target = read.subscription.list.target
          const listUri =
            target.kind === 'hidden'
              ? target.uri.toString()
              : `at://${target.uri.did}/${target.uri.collection}/${target.uri.rkey}`
          subs.push({
            uri: uri.value.toString(),
            list: {uri: listUri, cid: read.subscription.list.cid},
            ...(read.subscription.action
              ? {action: read.subscription.action}
              : {}),
            createdAt: read.subscription.createdAt,
          })
        } catch {
          // Not a valid subscription: left out.
        }
      }
      cursor = answer.cursor
      if (!cursor) break
    }
    set(
      did,
      subs.sort((a, b) => (a.uri < b.uri ? 1 : -1)),
    )
  } catch {
    // Unread: none show until the next read.
  }
}

function subscriptionRecord(
  list: {uri: string; cid: string},
  action: ListAction | undefined,
  createdAt: string,
) {
  return {
    $type: LIST_SUBSCRIPTION,
    list: {uri: list.uri, cid: list.cid},
    ...(action ? {action} : {}),
    createdAt,
  }
}

/**
 * Subscribe to a hidden list, by strong ref, your own included. `action`:
 * how a mod list applies to you, mute or block; ask before subscribing to
 * a mod list, since without one it applies nothing. You keep one
 * subscription per list: if you already have one, a different `action`
 * edits it and no `action` leaves it as it is.
 */
export async function subscribeToHiddenList(
  pds: Client,
  list: {uri: string; cid: string},
  {action}: {action?: ListAction} = {},
): Promise<HiddenListSubscription> {
  const did = pds.assertDid
  const target = SpaceRecordUri.parse(list.uri)
  // A public list may be subscribed to the same way (v0.10.3).
  const publicList = !target.ok && isPublicList(list.uri)
  if (!publicList && (!target.ok || target.value.collection !== LIST)) {
    throw new HiddenListSubscriptionError(t`That list can’t be subscribed to.`)
  }
  if (!hiddenListSubscriptionsLoaded(did)) {
    await loadHiddenListSubscriptions(pds, did)
  }
  const existing = getHiddenListSubscriptions(did).find(
    s => s.list.uri === list.uri,
  )
  if (existing && (!action || existing.action === action)) return existing
  const space = await ensureOnlyMe(pds, did)
  const held = existing ? SpaceRecordUri.parse(existing.uri) : undefined
  const rkey = held ? (held.ok ? held.value.rkey : undefined) : nextTidStr(did)
  const uri = rkey ? space.record(did, LIST_SUBSCRIPTION, rkey) : undefined
  if (!rkey || !uri?.ok) {
    throw new HiddenListSubscriptionError(t`That list can’t be subscribed to.`)
  }
  const createdAt = existing?.createdAt ?? toDatetimeString(new Date())
  const record = subscriptionRecord(list, action, createdAt)
  try {
    validateRecord(uri.value, record)
  } catch {
    throw new HiddenListSubscriptionError(t`That list can’t be subscribed to.`)
  }
  const ref = {
    space: space.toString(),
    repo: did,
    collection: LIST_SUBSCRIPTION,
    rkey,
    record,
  }
  // Changing mute to block is an edit to the one subscription.
  await (existing ? putSpaceRecord(pds, ref) : createSpaceRecord(pds, ref))
  const made: HiddenListSubscription = {
    uri: uri.value.toString(),
    list: {uri: list.uri, cid: list.cid},
    ...(action ? {action} : {}),
    createdAt,
  }
  set(did, [
    made,
    ...getHiddenListSubscriptions(did).filter(s => s.uri !== made.uri),
  ])
  return made
}

/** Stop subscribing to a list: removes every subscription to it. */
export async function unsubscribeFromHiddenList(pds: Client, listUri: string) {
  const did = pds.assertDid
  if (!hiddenListSubscriptionsLoaded(did)) {
    await loadHiddenListSubscriptions(pds, did)
  }
  const mine = getHiddenListSubscriptions(did)
  const gone = mine.filter(s => s.list.uri === listUri)
  for (const sub of gone) {
    const uri = SpaceRecordUri.parse(sub.uri)
    if (!uri.ok) continue
    await deleteSpaceRecord(pds, {
      space: uri.value.space.toString(),
      repo: did,
      collection: LIST_SUBSCRIPTION,
      rkey: uri.value.rkey,
    })
  }
  set(
    did,
    getHiddenListSubscriptions(did).filter(s => s.list.uri !== listUri),
  )
  // It stops applying at once.
  setSubscribedHiddenLists(
    did,
    getSubscribedHiddenLists(did).filter(l => l.uri !== listUri),
  )
  setPublicSubscribedLists(
    did,
    getPublicSubscribedLists(did).filter(l => l.list.uri !== listUri),
  )
}

/** Whether `uri` names a public `app.bsky.graph.list`. */
export function isPublicList(uri: string): boolean {
  const parsed = parsePublicUri(uri)
  return parsed?.collection === BSKY_LIST
}

/** A hidden list, as the serving app shows it to someone who can see it. */
export type ServedHiddenList = {
  uri: string
  cid?: string
  /** Its space, which sets who can see it. */
  space: string
  /** The kind of audience its space is, as prism names it. */
  audience?: string
  creator: string
  purpose: Purpose
  name: string
  description?: string
  /**
   * Its picture (prism's Umbrae v0.10 build): fetched from the serving app
   * with the list's address (`getServedListAvatar`).
   */
  avatar?: BlobRef
  /** The community it's shared with, when it lives in a community space. */
  community?: CommunityRef
  itemCount?: number
  indexedAt?: string
}

const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** A served picture: a CID, an image type, at most 1 MB. */
function servedAvatar(v: unknown): BlobRef | undefined {
  const a = (v ?? {}) as {cid?: unknown; mimeType?: unknown; size?: unknown}
  if (
    typeof a.cid !== 'string' ||
    typeof a.mimeType !== 'string' ||
    !AVATAR_TYPES.includes(a.mimeType) ||
    typeof a.size !== 'number' ||
    !Number.isInteger(a.size) ||
    a.size < 0 ||
    a.size > 1_000_000
  ) {
    return undefined
  }
  try {
    return {
      cid: CID.parse(a.cid).toString(),
      mimeType: a.mimeType,
      size: a.size,
    }
  } catch {
    return undefined
  }
}

const PURPOSES: Purpose[] = ['mod', 'curate', 'block', 'mute', 'reference']

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/**
 * A served list view, checked: a `tools.umbrae.list` address, its space
 * (matching the address when given) and a purpose. A `community` must be
 * the one its space is for, or the view is dropped; a malformed `avatar`
 * is left out.
 */
export function parseServedList(raw: unknown): ServedHiddenList | undefined {
  const l = (raw ?? {}) as Record<string, unknown>
  const uri = text(l.uri)
  const parsed = uri ? SpaceRecordUri.parse(uri) : undefined
  const purpose = PURPOSES.find(p => p === l.purpose)
  const name = text(l.name)
  if (
    !uri ||
    !parsed?.ok ||
    parsed.value.collection !== LIST ||
    !purpose ||
    !name ||
    (l.space !== undefined && l.space !== parsed.value.space.toString())
  ) {
    return undefined
  }
  let community: CommunityRef | undefined
  if (l.community !== undefined) {
    try {
      community = readCommunityRef(l.community)
    } catch {
      return undefined
    }
    if (parsed.value.space.skey !== communitySkey(community)) return undefined
  }
  const avatar = servedAvatar(l.avatar)
  const audience = (l.audience ?? {}) as {kind?: unknown}
  return {
    uri,
    ...(text(l.cid) ? {cid: text(l.cid)} : {}),
    space: parsed.value.space.toString(),
    ...(text(audience.kind) ? {audience: text(audience.kind)} : {}),
    creator: parsed.value.author,
    purpose,
    name,
    ...(text(l.description) ? {description: text(l.description)} : {}),
    ...(avatar ? {avatar} : {}),
    ...(community ? {community} : {}),
    ...(typeof l.itemCount === 'number' && l.itemCount >= 0
      ? {itemCount: l.itemCount}
      : {}),
    ...(text(l.indexedAt) ? {indexedAt: text(l.indexedAt)} : {}),
  }
}

/**
 * Hidden lists you can see: in one space with `space`, by one account with
 * `actor`, shared with one community (prism's serving app) with
 * `community`, by its key, or every one you can see.
 */
export async function getServedHiddenLists(
  pds: Client,
  {
    space,
    actor,
    community,
  }: {space?: string; actor?: string; community?: string} = {},
): Promise<ServedHiddenList[]> {
  const out = await umbraeCall<{lists?: unknown}>(
    pds,
    UMBRAE_METHODS.getLists,
    {
      method: 'POST',
      body: {
        ...(space ? {space} : {}),
        ...(actor ? {actor} : {}),
        ...(community ? {community} : {}),
      },
    },
  )
  return Array.isArray(out.lists)
    ? out.lists.flatMap(l => {
        const list = parseServedList(l)
        return list ? [list] : []
      })
    : []
}

/**
 * One page of a list you can see and the accounts on it. Undefined if
 * malformed.
 */
export async function getServedHiddenList(
  pds: Client,
  listUri: string,
  {limit, cursor}: {limit?: number; cursor?: string} = {},
): Promise<
  | {
      list: ServedHiddenList
      items: {subject: string; uri: string}[]
      cursor?: string
    }
  | undefined
> {
  const out = await umbraeCall<{
    list?: unknown
    items?: unknown
    cursor?: unknown
  }>(pds, UMBRAE_METHODS.getList, {
    method: 'POST',
    body: {
      list: listUri,
      ...(limit ? {limit} : {}),
      ...(cursor ? {cursor} : {}),
    },
  })
  const list = parseServedList(out.list)
  if (!list || list.uri !== listUri) return undefined
  const items = Array.isArray(out.items)
    ? out.items.flatMap(raw => {
        const i = (raw ?? {}) as {subject?: unknown; uri?: unknown}
        const uri = text(i.uri)
        return typeof i.subject === 'string' && isValidDid(i.subject) && uri
          ? [{subject: i.subject, uri}]
          : []
      })
    : []
  return {
    list,
    items,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/**
 * One page of your subscriptions as the serving app has them (owner
 * only), each with its list's view. Subscriptions to lists you can no
 * longer see are left out by the serving app.
 */
export async function getServedListSubscriptions(
  pds: Client,
  {limit, cursor}: {limit?: number; cursor?: string} = {},
): Promise<{
  subscriptions: (HiddenListSubscription & {view: ServedHiddenList})[]
  cursor?: string
}> {
  const out = await umbraeCall<{subscriptions?: unknown; cursor?: unknown}>(
    pds,
    UMBRAE_METHODS.getListSubscriptions,
    {
      method: 'POST',
      body: {...(limit ? {limit} : {}), ...(cursor ? {cursor} : {})},
    },
  )
  const subscriptions = Array.isArray(out.subscriptions)
    ? out.subscriptions.flatMap(raw => {
        const s = (raw ?? {}) as {
          uri?: unknown
          list?: unknown
          action?: unknown
          createdAt?: unknown
        }
        const uri = text(s.uri)
        const view = parseServedList(s.list)
        const action: ListAction | undefined =
          s.action === 'mute' || s.action === 'block' ? s.action : undefined
        return uri && view?.cid
          ? [
              {
                uri,
                list: {uri: view.uri, cid: view.cid},
                ...(action ? {action} : {}),
                createdAt: text(s.createdAt) ?? '',
                view,
              },
            ]
          : []
      })
    : []
  return {
    subscriptions,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/** A list's entries, every page (up to 50 pages of 100). */
async function allItems(pds: Client, listUri: string) {
  let first: Awaited<ReturnType<typeof getServedHiddenList>>
  const items: {subject: string; uri: string}[] = []
  let cursor: string | undefined
  for (let page = 0; page < 50; page++) {
    const got = await getServedHiddenList(pds, listUri, {limit: 100, cursor})
    if (!got) return undefined
    first ??= got
    items.push(...got.items)
    cursor = got.cursor
    if (!cursor) break
  }
  return first ? {list: first.list, items} : undefined
}

/**
 * A public list's purpose and members, every page (up to 50 pages of 100),
 * from the AppView. Undefined when it can't be read.
 */
async function publicListMembers(appview: Client, listUri: string) {
  const subjects: string[] = []
  let purpose: string | undefined
  let name = ''
  let cursor: string | undefined
  for (let page = 0; page < 50; page++) {
    const out = await appview.call(app.bsky.graph.getList, {
      list: listUri as AtUriString,
      limit: 100,
      ...(cursor ? {cursor} : {}),
    })
    purpose ??= out.list.purpose
    name ||= out.list.name
    for (const item of out.items) subjects.push(item.subject.did)
    cursor = out.cursor
    if (!cursor) break
  }
  return {purpose, name, subjects}
}

/**
 * Read the entries of the mod lists you subscribe to, so they apply with
 * your subscription's action (`hiddenListAction`). Your own lists are
 * already read; curate lists apply nothing. A public mod list you subscribe
 * to (v0.10.3) is read from the AppView with `appview`, and applies with
 * its action in Horizon only: its accounts are hidden from you, never you
 * from them. A list you can no longer see, or that fails to load, drops
 * out. Never throws.
 */
export async function applySubscribedHiddenLists(
  pds: Client,
  did: string,
  appview?: Client,
) {
  if (!hiddenListSubscriptionsLoaded(did)) {
    await loadHiddenListSubscriptions(pds, did)
  }
  const applied: HiddenList[] = []
  const publicApplied: {list: HiddenList; action: ListAction}[] = []
  const subs = getHiddenListSubscriptions(did)
  for (const sub of subs) {
    if (!isPublicList(sub.list.uri)) continue
    if (!appview) continue
    try {
      const got = await publicListMembers(appview, sub.list.uri)
      const action = publicListAction(sub.list.uri, got.purpose, subs)
      if (!action) continue
      const rkey = sub.list.uri.split('/').pop() ?? ''
      publicApplied.push({
        action,
        list: {
          uri: sub.list.uri,
          rkey,
          list: {
            purpose: action,
            name: got.name,
            description: undefined,
            avatar: undefined,
            createdAt: sub.createdAt,
          },
          items: got.subjects.map(subject => ({subject, uri: ''})),
        },
      })
    } catch {
      // Not readable now: left out until the next read.
    }
  }
  setPublicSubscribedLists(did, publicApplied)
  for (const sub of subs) {
    if (isPublicList(sub.list.uri)) continue
    const at = SpaceRecordUri.parse(sub.list.uri)
    if (at.ok && at.value.author === did) continue
    try {
      const got = await allItems(pds, sub.list.uri)
      if (!got || got.list.purpose === 'curate') continue
      const uri = SpaceRecordUri.parse(got.list.uri)
      if (!uri.ok) continue
      applied.push({
        uri: got.list.uri,
        space: got.list.space,
        rkey: uri.value.rkey,
        list: {
          purpose: got.list.purpose,
          name: got.list.name,
          description: got.list.description,
          avatar: got.list.avatar,
          createdAt: sub.createdAt,
        },
        items: got.items,
      })
    } catch {
      // Not readable now: left out until the next read.
    }
  }
  setSubscribedHiddenLists(did, applied)
}
