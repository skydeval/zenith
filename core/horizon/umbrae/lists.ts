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
 *
 * v0.10.0 (2ad3b0a): new lists are `mod` or `curate`. Whoever applies a mod
 * list chooses mute or block in their own subscription, the owner too, so
 * making a mod list subscribes its maker with the action chosen. Legacy
 * `block` and `mute` lists keep their purpose on edit and apply their
 * default to their owner until the owner subscribes. A list may carry a
 * picture (`avatar`), read only through its space (`getHiddenListAvatar`).
 */

import {useSyncExternalStore} from 'react'
import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'

import {nextTidStr} from '#/horizon/tid-clock'
import {isFollowingHidden} from './follows'
import {ensureOnlyMe} from './groups'
import {
  createSpaceRecord,
  deleteSpaceRecord,
  listSpaceRecords,
  putSpaceRecord,
} from './protocol'
import {LIST, LISTITEM} from './rules/lexicons'
import {
  type List,
  type ListAction,
  type Purpose,
  resolveListAction,
} from './rules/list'
import {type BlobRef} from './rules/social'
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

/**
 * The account's own list subscriptions (v0.10.0), each naming a list by its
 * address with the action it applies with. Set by `list-subscriptions.ts`
 * whenever they change; they decide how every mod list applies.
 */
type ListUse = {list: {uri: string}; action?: ListAction}
let uses: {did: string; uses: ListUse[]} | undefined

export function setHiddenListUses(did: string, next: ListUse[] | undefined) {
  uses = next ? {did, uses: next} : undefined
  if (store?.did === did) store = {...store, version: store.version + 1}
  for (const listener of listeners) listener()
}

/**
 * How the account `did` applies `list`: mute, block or nothing
 * (`resolveListAction`). Curate lists apply nothing; a mod list applies
 * through the account's subscription to it.
 */
export function hiddenListAction(
  did: string | undefined,
  list: HiddenList,
): ListAction | undefined {
  if (!did) return undefined
  const uri = SpaceRecordUri.parse(list.uri)
  if (!uri.ok) return undefined
  const mine = uses?.did === did ? uses.uses : []
  return resolveListAction(did, uri.value, list.list, mine, false)
}

/**
 * Public mod lists the account subscribes to in only-me (v0.10.3), with
 * the action each applies with and their members from the AppView. They
 * apply in Horizon only, like its own lists.
 */
let publicSubscribed:
  {did: string; lists: {list: HiddenList; action: ListAction}[]} | undefined

export function setPublicSubscribedLists(
  did: string,
  lists: {list: HiddenList; action: ListAction}[],
) {
  publicSubscribed = {did, lists}
  if (store?.did === did) store = {...store, version: store.version + 1}
  for (const listener of listeners) listener()
}

export function getPublicSubscribedLists(
  did: string | undefined,
): {list: HiddenList; action: ListAction}[] {
  return did && publicSubscribed?.did === did ? publicSubscribed.lists : []
}

/**
 * The accounts `did` blocks in hidden mode (v0.10.4, `hidden-blocks.ts`).
 * In the account's own views they apply like a block list of its own,
 * shown as `HIDDEN_BLOCKS_LIST`.
 */
let blockSubjects: {did: string; subjects: string[]} | undefined

export function setHiddenBlockSubjects(did: string, subjects: string[]) {
  blockSubjects = {did, subjects}
  if (store?.did === did) store = {...store, version: store.version + 1}
  for (const listener of listeners) listener()
}

/**
 * The block list hidden blocks show as in the account's own views: never a
 * record, and named only to the account itself.
 */
function hiddenBlocksList(did: string): HiddenList | undefined {
  const subjects = blockSubjects?.did === did ? blockSubjects.subjects : []
  if (subjects.length === 0) return undefined
  return {
    uri: `at:space/${did}/tools.umbrae.space/blocks/${did}/${LIST}/blocks`,
    rkey: 'blocks',
    list: {
      purpose: 'block',
      name: 'Umbrae',
      description: undefined,
      avatar: undefined,
      createdAt: '',
    },
    items: subjects.map(subject => ({subject, uri: ''})),
  }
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
  uses = undefined
  blockSubjects = undefined
  publicSubscribed = undefined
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
  avatar: BlobRef | undefined,
  createdAt: string,
) {
  return {
    $type: LIST,
    purpose,
    name,
    ...(description ? {description} : {}),
    ...(avatar
      ? {
          avatar: {
            $type: 'blob',
            ref: {$link: avatar.cid},
            mimeType: avatar.mimeType,
            size: avatar.size,
          },
        }
      : {}),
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
 * A mod list also subscribes you to it with `action`, which is how it
 * applies to you. `avatar`: an image already uploaded to your PDS (png,
 * jpeg or webp, at most 1 MB). Returns it. Throws on failure.
 */
export async function createHiddenList(
  pds: Client,
  did: string,
  input: (
    | {purpose: 'mod'; action: ListAction}
    | {purpose: 'curate'; action?: undefined}
  ) & {
    name: string
    description?: string
    avatar?: BlobRef
    space?: SpaceRef
  },
): Promise<HiddenList> {
  const {purpose, name, description, avatar, space: audience} = input
  const space =
    audience && !isOnlyMe(audience) ? audience : await ensureOnlyMe(pds, did)
  const rkey = nextTidStr(did)
  const uri = space.record(did, LIST, rkey)
  if (!uri.ok) throw new Error('That list can’t be made.')
  const record = listRecord(
    purpose,
    name.trim(),
    description?.trim() || undefined,
    avatar,
    toDatetimeString(new Date()),
  )
  const read = validateRecord(uri.value, record)
  if (read?.kind !== 'list') throw new Error('That list can’t be made.')
  const wrote = await createSpaceRecord(pds, {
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
  if (input.action) {
    // Loaded here so the write paths don't pull in the serving app's calls.
    const {subscribeToHiddenList} = await import('./list-subscriptions')
    // Readers match a subscription by address and ignore its CID.
    const cid = wrote?.cid ?? HIDDEN_LIST_VIEW_CID
    await subscribeToHiddenList(
      pds,
      {uri: made.uri, cid},
      {action: input.action},
    )
  }
  return made
}

/**
 * Rename a hidden list, change its description or, with `avatar`, its
 * picture (null removes it; left out, it stays). A legacy `block` or `mute`
 * list keeps its purpose.
 */
export async function updateHiddenList(
  pds: Client,
  did: string,
  target: HiddenList,
  {
    name,
    description,
    avatar,
  }: {name: string; description?: string; avatar?: BlobRef | null},
) {
  const space = await spaceOf(pds, did, target)
  const uri = space.record(did, LIST, target.rkey)
  if (!uri.ok) throw new Error('That list can’t be changed.')
  const record = listRecord(
    target.list.purpose,
    name.trim(),
    description?.trim() || undefined,
    avatar === null ? undefined : (avatar ?? target.list.avatar),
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

/*
 * Accounts you follow aren't blocked or muted by a list (as Bluesky's
 * AppView does for public lists): only your own follow counts, a public or
 * a hidden one. A block of one person (hidden blocks) is never lifted.
 *
 * Public follows are learnt from the views the AppView answers with
 * (`viewer.following`) and from follows and unfollows made here.
 */
const followSeen = new Map<string, boolean>()

/** What a view or a write here says about whether you follow `subject`. */
export function noteFollowing(subject: string, following: boolean) {
  if (followSeen.get(subject) === following) return
  followSeen.set(subject, following)
  if (store) store = {...store, version: store.version + 1}
  for (const listener of listeners) listener()
}

export function resetFollowSeen() {
  followSeen.clear()
}

/** Whether `did` follows `subject` as far as known, publicly or privately. */
export function followsListed(did: string | undefined, subject: string): boolean {
  return followSeen.get(subject) === true || isFollowingHidden(did, subject) === true
}

/** The list that holds hidden blocks of single accounts, which following never lifts. */
export function isDirectBlocks(list: HiddenList): boolean {
  return list.rkey === 'blocks' && list.uri.includes('/tools.umbrae.space/blocks/')
}

/** `listed`: everyone on the lists, follows left in (for a caller that checks each view's own follow). */
function byAction(did: string | undefined, action: ListAction, {listed = false}: {listed?: boolean} = {}) {
  const out = new Map<string, HiddenList>()
  const seen = new Set<string>()
  // Blocks of single accounts first, so they're never hidden behind a list.
  const blocks = did && action === 'block' ? hiddenBlocksList(did) : undefined
  // Lists whose action is already resolved: hidden blocks, and public mod
  // lists subscribed to.
  const resolved = new Set<HiddenList>(blocks ? [blocks] : [])
  const publics = getPublicSubscribedLists(did).flatMap(p =>
    p.action === action ? [p.list] : [],
  )
  for (const list of publics) resolved.add(list)
  // Then the account's own lists, then those it subscribes to.
  for (const list of [
    ...(blocks ? [blocks] : []),
    ...getHiddenLists(did),
    ...getSubscribedHiddenLists(did),
    ...publics,
  ]) {
    if (seen.has(list.uri)) continue
    seen.add(list.uri)
    if (!resolved.has(list) && hiddenListAction(did, list) !== action) continue
    const direct = list === blocks
    for (const item of list.items) {
      if (out.has(item.subject)) continue
      if (!direct && !listed && followsListed(did, item.subject)) continue
      out.set(item.subject, list)
    }
  }
  return out
}

/**
 * The hidden mute list each muted account is on (the first one), for the
 * account `did`.
 */
export function hiddenMutes(did: string | undefined, opts?: {listed?: boolean}): Map<string, HiddenList> {
  return byAction(did, 'mute', opts)
}

/**
 * The hidden block list each blocked account is on (the first one), for the
 * account `did`. Horizon enforces these itself; the public AppView never
 * hears of them.
 */
export function hiddenBlocks(did: string | undefined, opts?: {listed?: boolean}): Map<string, HiddenList> {
  return byAction(did, 'block', opts)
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
