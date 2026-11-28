/*
 * Personal hidden lists (Umbrae v0.4.1): block, mute
 * and curate lists kept as `tools.umbrae.list` records in the account's
 * Only me group, with their entries as `tools.umbrae.listitem` records naming
 * the list by its record key. Only the account and the services it
 * delegates to can read them; nobody can see who's on them.
 *
 * Read when hidden posts are available (`UmbraeHost`), kept in memory and
 * changed in place by the writes here.
 *
 * v0.7.0: a list may also live in an audience space (a group, a community
 * or the owner's everyone space), whose audience can see and subscribe to
 * it (`list-subscriptions.ts`). Its entries live beside it, in the same
 * space and repo. `createHiddenList` takes the space; the other writes use
 * the list's own; `loadHiddenLists` reads Only me plus any spaces named.
 */

import {useSyncExternalStore} from 'react'
import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'

import {nextTidStr} from '#/horizon/tid-clock'
import {ensureOnlyMe} from './groups'
import {
  createSpaceRecord,
  deleteSpaceRecord,
  listSpaceRecords,
  putSpaceRecord,
} from './protocol'
import {LIST, LISTITEM} from './rules/lexicons'
import {type List, type Purpose} from './rules/list'
import {isOnlyMe} from './rules/space'
import {SpaceRecordUri, type SpaceRef} from './rules/uri'
import {validateRecord} from './rules/validate'

export type HiddenList = {
  /** The list record's address. */
  uri: string
  /**
   * The space it lives in, which sets who can see it (v0.7.0). Set on every
   * list read or made here; the address carries it too.
   */
  space?: string
  rkey: string
  list: List
  /** Its entries: the account, and the entry's address. */
  items: {subject: string; uri: string}[]
}

type Store = {did: string; lists: HiddenList[]; version: number}

let store: Store | undefined
const listeners = new Set<() => void>()

function set(did: string, lists: HiddenList[]) {
  store = {did, lists, version: (store?.version ?? 0) + 1}
  for (const listener of listeners) listener()
}

/**
 * Others' mute and block lists the account subscribes to (v0.7.0), with
 * their entries as the serving app showed them. They apply like the
 * account's own (`hiddenMutes`, `hiddenBlocks`) but aren't among its lists.
 */
let subscribed: {did: string; lists: HiddenList[]} | undefined

export function setSubscribedHiddenLists(did: string, lists: HiddenList[]) {
  subscribed = {did, lists}
  if (store?.did === did) store = {...store, version: store.version + 1}
  for (const listener of listeners) listener()
}

export function getSubscribedHiddenLists(
  did: string | undefined,
): HiddenList[] {
  return did && subscribed?.did === did ? subscribed.lists : []
}

/** The account's hidden lists, as last read; none when not loaded. */
export function getHiddenLists(did: string | undefined): HiddenList[] {
  return did && store?.did === did ? store.lists : []
}

/** The account's hidden lists, re-rendering on change. */
export function useHiddenLists(did: string | undefined): HiddenList[] {
  useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (store?.did === did ? store?.version : 0),
  )
  return getHiddenLists(did)
}

/** Whether the account's hidden lists have been read this session. */
export function hiddenListsLoaded(did: string | undefined): boolean {
  return !!did && store?.did === did
}

export function resetHiddenLists() {
  store = undefined
  subscribed = undefined
  for (const listener of listeners) listener()
}

async function readAll(
  pds: Client,
  space: SpaceRef,
  did: string,
  collection: string,
) {
  const out: {uri: SpaceRecordUri; value: Record<string, unknown>}[] = []
  let cursor: string | undefined
  for (let page = 0; page < 50; page++) {
    const answer = await listSpaceRecords(pds, {
      space: space.toString(),
      repo: did,
      collection,
      limit: 100,
      cursor,
    })
    for (const record of answer.records ?? []) {
      if (typeof record.uri !== 'string') continue
      const uri = SpaceRecordUri.parse(record.uri)
      if (uri.ok && record.value && typeof record.value === 'object') {
        out.push({
          uri: uri.value,
          value: record.value as Record<string, unknown>,
        })
      }
    }
    cursor = answer.cursor
    if (!cursor) break
  }
  return out
}

/**
 * Read the account's hidden lists and their entries: Only me's, and those
 * in `spaces` (audience spaces it wrote lists into). Never throws; a space
 * that can't be read is left out.
 */
export async function loadHiddenLists(
  pds: Client,
  did: string,
  spaces: SpaceRef[] = [],
) {
  try {
    const onlyMe = await ensureOnlyMe(pds, did)
    const all = [onlyMe, ...spaces.filter(each => !each.equals(onlyMe))]
    const read = await Promise.all(
      all.map(space =>
        Promise.all([
          readAll(pds, space, did, LIST),
          readAll(pds, space, did, LISTITEM),
        ]).catch(error => {
          if (space === onlyMe) throw error
          return [[], []] as Awaited<ReturnType<typeof readAll>>[]
        }),
      ),
    )
    const lists = read.flatMap(([each]) => each)
    const items = read.flatMap(([, each]) => each)
    // Entries name their list by key, in the same space and repo.
    const key = (uri: SpaceRecordUri, rkey: string) =>
      `${uri.space.toString()} ${rkey}`
    const byKey = new Map<string, HiddenList>()
    for (const {uri, value} of lists) {
      try {
        const got = validateRecord(uri, value)
        if (got?.kind === 'list') {
          byKey.set(key(uri, uri.rkey), {
            uri: uri.toString(),
            space: uri.space.toString(),
            rkey: uri.rkey,
            list: got.list,
            items: [],
          })
        }
      } catch {
        // Not a valid list: ignored.
      }
    }
    for (const {uri, value} of items) {
      try {
        const got = validateRecord(uri, value)
        if (got?.kind !== 'listitem' || !got.item.list) continue
        byKey
          .get(key(uri, got.item.list))
          ?.items.push({subject: got.item.subject, uri: uri.toString()})
      } catch {
        // Not a valid entry: ignored.
      }
    }
    set(
      did,
      [...byKey.values()].sort((a, b) => (a.rkey < b.rkey ? 1 : -1)),
    )
  } catch {
    // Lists unread: none apply until the next read.
  }
}

function listRecord(
  purpose: Purpose,
  name: string,
  description: string | undefined,
  createdAt: string,
) {
  return {
    $type: LIST,
    purpose,
    name,
    ...(description ? {description} : {}),
    createdAt,
  }
}

/**
 * The space a list lives in, for writing to it: Only me (made if needed),
 * or the audience space in its address.
 */
async function spaceOf(pds: Client, did: string, target: HiddenList) {
  const uri = SpaceRecordUri.parse(target.uri)
  if (!uri.ok || uri.value.author !== did) {
    throw new Error('That list can’t be changed.')
  }
  return isOnlyMe(uri.value.space) ? ensureOnlyMe(pds, did) : uri.value.space
}

/**
 * Make a hidden list, in Only me or, with `space`, in an audience space (a
 * group, a community or your everyone space) whose audience can see it.
 * Returns it. Throws on failure.
 */
export async function createHiddenList(
  pds: Client,
  did: string,
  {
    purpose,
    name,
    description,
    space: audience,
  }: {
    purpose: Purpose
    name: string
    description?: string
    space?: SpaceRef
  },
): Promise<HiddenList> {
  const space =
    audience && !isOnlyMe(audience) ? audience : await ensureOnlyMe(pds, did)
  const rkey = nextTidStr(did)
  const uri = space.record(did, LIST, rkey)
  if (!uri.ok) throw new Error('That list can’t be made.')
  const record = listRecord(
    purpose,
    name.trim(),
    description?.trim() || undefined,
    toDatetimeString(new Date()),
  )
  const read = validateRecord(uri.value, record)
  if (read?.kind !== 'list') throw new Error('That list can’t be made.')
  await createSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: LIST,
    rkey,
    record,
  })
  const made: HiddenList = {
    uri: uri.value.toString(),
    space: space.toString(),
    rkey,
    list: read.list,
    items: [],
  }
  set(did, [made, ...getHiddenLists(did)])
  return made
}

/** Rename a hidden list or change its description. */
export async function updateHiddenList(
  pds: Client,
  did: string,
  target: HiddenList,
  {name, description}: {name: string; description?: string},
) {
  const space = await spaceOf(pds, did, target)
  const uri = space.record(did, LIST, target.rkey)
  if (!uri.ok) throw new Error('That list can’t be changed.')
  const record = listRecord(
    target.list.purpose,
    name.trim(),
    description?.trim() || undefined,
    target.list.createdAt,
  )
  const read = validateRecord(uri.value, record)
  if (read?.kind !== 'list') throw new Error('That list can’t be changed.')
  await putSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: LIST,
    rkey: target.rkey,
    record,
  })
  set(
    did,
    getHiddenLists(did).map(each =>
      each.uri === target.uri ? {...each, list: read.list} : each,
    ),
  )
}

/** Delete a hidden list and its entries. */
export async function deleteHiddenList(
  pds: Client,
  did: string,
  target: HiddenList,
) {
  const space = await spaceOf(pds, did, target)
  for (const item of target.items) {
    const parsed = SpaceRecordUri.parse(item.uri)
    if (!parsed.ok) continue
    await deleteSpaceRecord(pds, {
      space: space.toString(),
      repo: did,
      collection: LISTITEM,
      rkey: parsed.value.rkey,
    })
  }
  await deleteSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: LIST,
    rkey: target.rkey,
  })
  set(
    did,
    getHiddenLists(did).filter(each => each.uri !== target.uri),
  )
}

/** Put `subject` on a hidden list. */
export async function addToHiddenList(
  pds: Client,
  did: string,
  target: HiddenList,
  subject: string,
) {
  if (target.items.some(item => item.subject === subject)) return
  const space = await spaceOf(pds, did, target)
  const rkey = nextTidStr(did)
  const uri = space.record(did, LISTITEM, rkey)
  if (!uri.ok) throw new Error('That account can’t be added.')
  const record: Record<string, unknown> = {
    $type: LISTITEM,
    subject,
    list: target.rkey,
    createdAt: toDatetimeString(new Date()),
  }
  validateRecord(uri.value, record)
  await createSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: LISTITEM,
    rkey,
    record,
  })
  set(
    did,
    getHiddenLists(did).map(each =>
      each.uri === target.uri
        ? {
            ...each,
            items: [...each.items, {subject, uri: uri.value.toString()}],
          }
        : each,
    ),
  )
}

/** Take `subject` off a hidden list. */
export async function removeFromHiddenList(
  pds: Client,
  did: string,
  target: HiddenList,
  subject: string,
) {
  const space = await spaceOf(pds, did, target)
  for (const item of target.items.filter(each => each.subject === subject)) {
    const parsed = SpaceRecordUri.parse(item.uri)
    if (!parsed.ok) continue
    await deleteSpaceRecord(pds, {
      space: space.toString(),
      repo: did,
      collection: LISTITEM,
      rkey: parsed.value.rkey,
    })
  }
  set(
    did,
    getHiddenLists(did).map(each =>
      each.uri === target.uri
        ? {...each, items: each.items.filter(item => item.subject !== subject)}
        : each,
    ),
  )
}

function byPurpose(did: string | undefined, purpose: Purpose) {
  const out = new Map<string, HiddenList>()
  // The account's own lists first, then those it subscribes to.
  for (const list of [
    ...getHiddenLists(did),
    ...getSubscribedHiddenLists(did),
  ]) {
    if (list.list.purpose !== purpose) continue
    for (const item of list.items) {
      if (!out.has(item.subject)) out.set(item.subject, list)
    }
  }
  return out
}

/**
 * The hidden mute list each muted account is on (the first one), for the
 * account `did`.
 */
export function hiddenMutes(did: string | undefined): Map<string, HiddenList> {
  return byPurpose(did, 'mute')
}

/**
 * The hidden block list each blocked account is on (the first one), for the
 * account `did`. Horizon enforces these itself; the public AppView never
 * hears of them.
 */
export function hiddenBlocks(did: string | undefined): Map<string, HiddenList> {
  return byPurpose(did, 'block')
}

/**
 * The list a hidden mute is shown as, in a view's `viewer.mutedByList`. The
 * stock response check wants an at-uri of the plain `at://did/collection/rkey`
 * form and a CID, which a hidden list's address (it names its group) isn't.
 * So it's `at://<owner>/tools.umbrae.list/<rkey>`, which names no group and
 * nobody on it, with a fixed placeholder CID.
 */
export const HIDDEN_LIST_VIEW_CID =
  'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm'

export function hiddenListViewUri(list: HiddenList): string {
  const owner = SpaceRecordUri.parse(list.uri)
  const did = owner.ok ? owner.value.author : ''
  return `at://${did}/${LIST}/${list.rkey}`
}

/** Whether `uri` is a hidden list as shown in a view (`hiddenListViewUri`). */
export function isHiddenListViewUri(uri: string): boolean {
  return /^at:\/\/[^/]+\/tools\.umbrae\.list\/[^/]+$/.test(uri)
}

/** The account behind a post address, public or hidden. */
function accountOf(uri: string | undefined): string | undefined {
  if (!uri) return undefined
  const hidden = SpaceRecordUri.parse(uri)
  if (hidden.ok) return hidden.value.author
  if (!uri.startsWith('at://')) return undefined
  return uri.slice('at://'.length).split('/')[0] || undefined
}

/** A send refused because its target is on one of the account's hidden block lists. */
export class HiddenBlockError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenBlockError'
  }
}

/**
 * Refuse a reply to, or a quote of, an account on one of the account's
 * hidden block lists (`hiddenBlocks`), before anything is written. The text never names the list.
 */
export function assertNotHiddenBlocked(
  blocks: Map<string, HiddenList>,
  {
    replyTo,
    quotes,
    messages,
  }: {
    replyTo: string | undefined
    quotes: (string | undefined)[]
    messages: {reply: string; quote: string}
  },
) {
  if (blocks.size === 0) return
  const parent = accountOf(replyTo)
  if (parent && blocks.has(parent)) throw new HiddenBlockError(messages.reply)
  for (const quote of quotes) {
    const author = accountOf(quote)
    if (author && blocks.has(author)) {
      throw new HiddenBlockError(messages.quote)
    }
  }
}
