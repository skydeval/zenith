/*
 * Hidden blocks (Umbrae v0.10.4, released in v0.10.6 as ddb077c). A hidden
 * block locks the blocked account out of the owner's hidden content (its
 * hidden posts and groups, its Private account, its profile and status)
 * without broadcasting the block.
 *
 * - The block space: `tools.umbrae.space` at key `blocks`, with the
 *   personalspace policy, made before the first block. It holds native
 *   `app.bsky.graph.block` records at TIDs, and nothing else.
 * - After every write to it (a block or an unblock), the serving app gets a
 *   fresh delegation for it, and each community app the account belongs to
 *   gets it through `tools.umbrae.community.registerBlocks`, and so does a
 *   community's app on joining it. The first time the list goes to a
 *   community app, the account is told (`newlyShared`, and
 *   `takeHiddenBlockNotices` for what wasn't shown yet).
 * - Members of the account's groups and followers space read with their
 *   own credentials, not through an app, so blocking also removes the
 *   blocked account from each. Other members see a removal, never why.
 *   Unblocking restores no membership: callers warn before adding a
 *   blocked account back (`hiddenlyBlocked`).
 * - Nothing public is written, and nothing here shows a block notice: the
 *   serving apps answer a blocked account as if the content isn't there.
 *
 * In the account's own views its hidden blocks apply like its block lists
 * (`hiddenBlocks` in `lists.ts`), through `setHiddenBlockSubjects`.
 */

import {useSyncExternalStore} from 'react'
import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'

import {readLocal, writeLocal} from '#/horizon/session/local-store'
import {nextTidStr} from '#/horizon/tid-clock'
import {
  type CommunityRef,
  getMyCommunities,
  registerCommunityBlocks,
} from './communities'
import {removeFollowers} from './followers'
import {
  getGroupPolicy,
  listMembers,
  listOwnGroups,
  removeMembers,
  UmbraeMisconfiguredError,
} from './groups'
import {handToPrism} from './handoff'
import {setHiddenBlockSubjects} from './lists'
import {UmbraePdsError} from './pds'
import {
  createSpace,
  createSpaceRecord,
  deleteSpaceRecord,
  getDelegationToken,
  listSpaceRecords,
} from './protocol'
import {sameCommunity} from './rules/community-key'
import {BSKY_BLOCK, SPACE_TYPE} from './rules/lexicons'
import {hiddenBlocks as readHiddenBlocks} from './rules/reader'
import {
  blocksSpace,
  checkPolicy,
  onlyMePolicy,
  policyToObject,
} from './rules/space'
import {SpaceRecordUri, type SpaceRef} from './rules/uri'
import {validateRecord} from './rules/validate'

/** A hidden block that couldn't be written or removed; carries a message. */
export class HiddenBlockWriteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenBlockWriteError'
  }
}

type Held = {did: string; blocks: Map<string, SpaceRecordUri[]>}

let held: Held | undefined
let version = 0
const listeners = new Set<() => void>()

function set(did: string, blocks: Map<string, SpaceRecordUri[]>) {
  held = {did, blocks}
  version++
  // They apply in the account's own views like its block lists.
  setHiddenBlockSubjects(did, [...blocks.keys()])
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The accounts `did` blocks in hidden mode, as last read. */
export function getHiddenBlocks(did: string | undefined): string[] {
  return did && held?.did === did ? [...held.blocks.keys()] : []
}

/** The accounts `did` blocks in hidden mode, re-rendering on change. */
export function useHiddenBlocks(did: string | undefined): string[] {
  useSyncExternalStore(subscribe, () => (held?.did === did ? version : 0))
  return getHiddenBlocks(did)
}

/** Whether the hidden blocks have been read this session. */
export function hiddenBlocksLoaded(did: string | undefined): boolean {
  return !!did && held?.did === did
}

/**
 * Of `accounts`, those `did` blocks in hidden mode: warn before adding any
 * of them to a group or the followers space.
 */
export function hiddenlyBlocked(
  did: string | undefined,
  accounts: string[],
): string[] {
  const blocked = new Set(getHiddenBlocks(did))
  return accounts.filter(a => blocked.has(a))
}

export function resetHiddenBlocks() {
  if (held) setHiddenBlockSubjects(held.did, [])
  held = undefined
  version++
  for (const listener of listeners) listener()
}

function spaceFor(did: string): SpaceRef {
  const space = blocksSpace(did)
  if (!space.ok) throw new HiddenBlockWriteError('That account can’t block.')
  return space.value
}

function isNotFound(error: unknown) {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'SpaceNotFound' || error.status === 404)
  )
}

/** Whether the block space exists, checking its policy if so. */
async function blocksSpaceExists(pds: Client, space: SpaceRef) {
  try {
    const reason = checkPolicy(space, await getGroupPolicy(pds, space))
    if (reason) throw new UmbraeMisconfiguredError(reason)
    return true
  } catch (error) {
    if (isNotFound(error)) return false
    throw error
  }
}

/** The block space, made with the personalspace policy if it isn't yet. */
export async function ensureBlocksSpace(
  pds: Client,
  did: string,
): Promise<SpaceRef> {
  const space = spaceFor(did)
  if (!(await blocksSpaceExists(pds, space))) {
    await createSpace(pds, {
      spaceType: SPACE_TYPE,
      skey: space.skey,
      policy: policyToObject(onlyMePolicy()),
    })
  }
  return space
}

/**
 * Read the account's hidden blocks from its block space. None when it has
 * no block space. Never throws; a failed read leaves the last one.
 */
export async function loadHiddenBlocks(pds: Client, did: string) {
  try {
    const space = spaceFor(did)
    const records: {uri: SpaceRecordUri; value: Record<string, unknown>}[] = []
    let cursor: string | undefined
    try {
      for (let page = 0; page < 50; page++) {
        const out = await listSpaceRecords(pds, {
          space: space.toString(),
          repo: did,
          collection: BSKY_BLOCK,
          limit: 100,
          cursor,
        })
        for (const r of out.records) {
          const uri = SpaceRecordUri.parse(r.uri)
          if (uri.ok && r.value && typeof r.value === 'object') {
            records.push({
              uri: uri.value,
              value: r.value as Record<string, unknown>,
            })
          }
        }
        cursor = out.cursor
        if (!cursor) break
      }
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
    const subjects = readHiddenBlocks(space, records)
    const blocks = new Map<string, SpaceRecordUri[]>()
    for (const {uri, value} of records) {
      const subject = value.subject
      if (typeof subject !== 'string' || !subjects.has(subject)) continue
      blocks.set(subject, [...(blocks.get(subject) ?? []), uri])
    }
    set(did, blocks)
  } catch {
    // Unread: the last read stands.
  }
}

/** Where the account has been told its block list goes. */
const toldKey = (did: string) => `umbrae.blocks.told.${did}`

function toldAbout(did: string): string[] {
  try {
    const raw = readLocal(toldKey(did))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : []
  } catch {
    return []
  }
}

const communityId = (ref: CommunityRef) => `${ref.app} ${ref.key}`

/** Communities whose app got the list for the first time, not yet told. */
const noticeKey = (did: string) => `umbrae.blocks.notice.${did}`

function readNotices(did: string): CommunityRef[] {
  try {
    const raw = readLocal(noticeKey(did))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter(
          (x): x is CommunityRef =>
            !!x &&
            typeof (x as CommunityRef).app === 'string' &&
            typeof (x as CommunityRef).key === 'string',
        )
      : []
  } catch {
    return []
  }
}

/**
 * Remember that the account got the list in `shared` for the first time,
 * and that it's still to be told.
 */
function markShared(did: string, shared: CommunityRef[]) {
  if (shared.length === 0) return
  const told = new Set(toldAbout(did))
  for (const c of shared) told.add(communityId(c))
  const pending = readNotices(did)
  for (const c of shared) {
    if (!pending.some(p => sameCommunity(p, c))) pending.push(c)
  }
  try {
    writeLocal(toldKey(did), JSON.stringify([...told]))
    writeLocal(noticeKey(did), JSON.stringify(pending))
  } catch {
    // Told again next time.
  }
}

/**
 * The communities whose app has the account's block list for the first
 * time, to tell the account, once: taking them clears them.
 */
export function takeHiddenBlockNotices(did: string): CommunityRef[] {
  const pending = readNotices(did)
  if (pending.length) writeLocal(noticeKey(did), undefined)
  return pending
}

/**
 * Hand the block list on after a write to the block space: a fresh
 * delegation to the serving app, and `registerBlocks` at each community app
 * the account belongs to. Returns the communities it went to for the first
 * time, to tell the account, and those that couldn't be told. Never throws.
 */
export async function shareHiddenBlocks(
  pds: Client,
  did: string,
): Promise<{newlyShared: CommunityRef[]; failed: CommunityRef[]}> {
  const space = spaceFor(did).toString()
  handToPrism(pds, space)
  const newlyShared: CommunityRef[] = []
  const failed: CommunityRef[] = []
  let communities: CommunityRef[] = []
  try {
    communities = (await getMyCommunities(pds)).map(m => m.community)
  } catch {
    communities = []
  }
  const told = new Set(toldAbout(did))
  const seen: CommunityRef[] = []
  for (const community of communities) {
    if (seen.some(c => sameCommunity(c, community))) continue
    seen.push(community)
    try {
      await registerAt(pds, space, community)
      if (!told.has(communityId(community))) newlyShared.push(community)
    } catch {
      failed.push(community)
    }
  }
  markShared(did, newlyShared)
  return {newlyShared, failed}
}

async function registerAt(pds: Client, space: string, ref: CommunityRef) {
  const token = await getDelegationToken(pds, space)
  await registerCommunityBlocks(pds, ref, token)
}

/**
 * After joining or rejoining a community: hand its app the block list, if
 * the account has one. Whether it was the first time it went there.
 * Never throws.
 */
export async function shareHiddenBlocksWith(
  pds: Client,
  did: string,
  community: CommunityRef,
): Promise<{newlyShared: boolean}> {
  try {
    if (!hiddenBlocksLoaded(did)) await loadHiddenBlocks(pds, did)
    if (getHiddenBlocks(did).length === 0) return {newlyShared: false}
    await registerAt(pds, spaceFor(did).toString(), community)
    if (new Set(toldAbout(did)).has(communityId(community))) {
      return {newlyShared: false}
    }
    markShared(did, [community])
    return {newlyShared: true}
  } catch {
    return {newlyShared: false}
  }
}

/**
 * Take `subject` out of the account's own groups and followers space,
 * whose members read directly. Returns the spaces it was removed from.
 * Never throws; a space that fails is left as it is.
 */
async function removeFromOwnSpaces(
  pds: Client,
  did: string,
  subject: string,
): Promise<string[]> {
  const removed: string[] = []
  let groups: SpaceRef[] = []
  try {
    groups = (await listOwnGroups(pds, did)).map(g => g.space)
  } catch {
    groups = []
  }
  for (const space of groups) {
    try {
      const members = await listMembers(pds, space)
      if (!members.some(m => m.did === subject)) continue
      await removeMembers(pds, space, [subject])
      removed.push(space.toString())
    } catch {
      // Left as it is.
    }
  }
  try {
    await removeFollowers(pds, did, [subject])
  } catch {
    // Left as it is.
  }
  return removed
}

/**
 * Block `subject` in hidden mode: the native block in the block space (made
 * if needed), handed on to the serving app and each community app, and
 * `subject` taken out of the account's groups and followers space.
 * Nothing if it's already blocked. Throws `HiddenBlockWriteError` when the
 * block can't be written; what follows the write never throws.
 */
export async function hiddenBlock(
  pds: Client,
  subject: string,
): Promise<{
  newlyShared: CommunityRef[]
  failed: CommunityRef[]
  removedFrom: string[]
}> {
  const did = pds.assertDid
  if (!hiddenBlocksLoaded(did)) await loadHiddenBlocks(pds, did)
  if (getHiddenBlocks(did).includes(subject)) {
    return {newlyShared: [], failed: [], removedFrom: []}
  }
  const space = await ensureBlocksSpace(pds, did)
  const rkey = nextTidStr(did)
  const uri = space.record(did, BSKY_BLOCK, rkey)
  if (!uri.ok) throw new HiddenBlockWriteError('That account can’t be blocked.')
  const record = {
    $type: BSKY_BLOCK,
    subject,
    createdAt: toDatetimeString(new Date()),
  }
  try {
    validateRecord(uri.value, record)
  } catch {
    throw new HiddenBlockWriteError('That account can’t be blocked.')
  }
  await createSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: BSKY_BLOCK,
    rkey,
    record,
  })
  const next = new Map(held?.did === did ? held.blocks : [])
  next.set(subject, [uri.value])
  set(did, next)
  const removedFrom = await removeFromOwnSpaces(pds, did, subject)
  const shared = await shareHiddenBlocks(pds, did)
  return {...shared, removedFrom}
}

/**
 * Unblock `subject`: every block of it in the block space is deleted, and
 * the list handed on again. No membership comes back; offer to re-add.
 */
export async function hiddenUnblock(
  pds: Client,
  subject: string,
): Promise<{newlyShared: CommunityRef[]; failed: CommunityRef[]}> {
  const did = pds.assertDid
  if (!hiddenBlocksLoaded(did)) await loadHiddenBlocks(pds, did)
  const uris = held?.did === did ? (held.blocks.get(subject) ?? []) : []
  if (uris.length === 0) return {newlyShared: [], failed: []}
  for (const uri of uris) {
    await deleteSpaceRecord(pds, {
      space: uri.space.toString(),
      repo: did,
      collection: BSKY_BLOCK,
      rkey: uri.rkey,
    })
  }
  const next = new Map(held?.did === did ? held.blocks : [])
  next.delete(subject)
  set(did, next)
  return shareHiddenBlocks(pds, did)
}
