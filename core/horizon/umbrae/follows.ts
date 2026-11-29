/*
 * Hidden follows (Umbrae v0.4.2, "follow privately"): `tools.umbrae.follow`
 * records naming an account by DID, in the follower's own Only me group, at
 * a TID key. Only the follower knows; the followed account is never told.
 *
 * Written to the account's own PDS; listed through prism's `getFollows`
 * (newest first, sealed cursor). prism uses them only for a thread gate's
 * "people I follow" rule; Following from them is built by the client
 * (`timeline.ts` merges the public posts of hidden-followed accounts).
 *
 * Held in memory per account and changed in place by the writes. Nothing
 * dedupes follows, so one account may have several records; unfollowing
 * removes them all.
 */

import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'
import {t} from '@lingui/core/macro'

import {nextTidStr} from '#/horizon/tid-clock'
import {ensureOnlyMe} from './groups'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {createSpaceRecord, deleteSpaceRecord} from './protocol'
import {isInvalidCursor} from './read'
import {FOLLOW} from './rules/lexicons'
import {isValidDid, SpaceRecordUri} from './rules/uri'
import {validateRecord} from './rules/validate'

export type HiddenFollow = {
  /** The follow record's address. */
  uri: string
  /** The followed account. */
  subject: string
  createdAt: string
}

export type HiddenFollowsPage = {follows: HiddenFollow[]; cursor?: string}

/** A hidden follow that can't be written or removed; carries a message. */
export class HiddenFollowError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenFollowError'
  }
}

/** One page of the viewer's hidden follows, newest first. */
export async function listHiddenFollows(
  pdsClient: Client,
  {cursor, limit = 100}: {cursor?: string; limit?: number} = {},
): Promise<HiddenFollowsPage> {
  const page = await umbraeCall<{follows?: unknown; cursor?: string}>(
    pdsClient,
    UMBRAE_METHODS.getFollows,
    {method: 'POST', body: {...(cursor ? {cursor} : {}), limit}},
  )
  return {
    follows: parseFollows(page.follows),
    ...(page.cursor ? {cursor: page.cursor} : {}),
  }
}

export function parseFollows(items: unknown): HiddenFollow[] {
  if (!Array.isArray(items)) return []
  return items.flatMap(item => {
    const each = item as Partial<HiddenFollow> | null
    if (
      !each ||
      typeof each.uri !== 'string' ||
      typeof each.subject !== 'string' ||
      !isValidDid(each.subject)
    ) {
      return []
    }
    return [
      {
        uri: each.uri,
        subject: each.subject,
        createdAt: typeof each.createdAt === 'string' ? each.createdAt : '',
      },
    ]
  })
}

/* The account's hidden follows in memory: subject -> follow addresses,
 * newest subject first. */

type Store = {did: string; bySubject: Map<string, string[]>; version: number}

let store: Store | undefined
const listeners = new Set<() => void>()

function changed(did: string, bySubject: Map<string, string[]>) {
  store = {did, bySubject, version: (store?.version ?? 0) + 1}
  for (const listener of listeners) listener()
}

/** Listen for changes to the hidden follows held. Returns the unsubscribe. */
export function subscribeHiddenFollows(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** A number that changes whenever the hidden follows held change. */
export function hiddenFollowsVersion(): number {
  return store?.version ?? 0
}

/** Whether the account's hidden follows have been read this session. */
export function hiddenFollowsLoaded(did: string | undefined): boolean {
  return !!did && store?.did === did
}

/** The accounts `did` follows privately, newest first; none until read. */
export function hiddenFollowSubjects(did: string | undefined): string[] {
  return did && store?.did === did ? [...store.bySubject.keys()] : []
}

/**
 * Whether `did` follows `subject` privately; undefined until the hidden
 * follows are read.
 */
export function isFollowingHidden(
  did: string | undefined,
  subject: string,
): boolean | undefined {
  if (!did || store?.did !== did) return undefined
  return (store.bySubject.get(subject)?.length ?? 0) > 0
}

export function resetHiddenFollows() {
  store = undefined
  for (const listener of listeners) listener()
}

/** The most pages read (100 each). */
const MAX_PAGES = 50

/** Read all the account's hidden follows. Never throws. */
export async function loadHiddenFollows(pdsClient: Client, did: string) {
  try {
    const bySubject = new Map<string, string[]>()
    let cursor: string | undefined
    for (let i = 0; i < MAX_PAGES; i++) {
      let page: HiddenFollowsPage
      try {
        page = await listHiddenFollows(pdsClient, {cursor, limit: 100})
      } catch (error) {
        if (cursor && isInvalidCursor(error)) break
        throw error
      }
      for (const each of page.follows) {
        const held = bySubject.get(each.subject) ?? []
        held.push(each.uri)
        bySubject.set(each.subject, held)
      }
      cursor = page.cursor
      if (!cursor) break
    }
    changed(did, bySubject)
  } catch {
    // Unread: the hidden follows stay as they were until the next read.
  }
}

/**
 * Follow `subject` privately. Already followed: nothing is written. `via`
 * (v0.10.6), as upstream: the starter pack the follow came from, a hidden
 * one by its address or a public one. A public follow never carries a
 * hidden pack's address.
 */
export async function followHidden(
  pdsClient: Client,
  subject: string,
  {via}: {via?: {uri: string; cid: string}} = {},
): Promise<string> {
  const did = pdsClient.assertDid
  if (subject === did || !isValidDid(subject)) {
    throw new HiddenFollowError(t`That account can’t be followed privately.`)
  }
  const held = store?.did === did ? store.bySubject.get(subject) : undefined
  if (held?.length) return held[0]
  const space = await ensureOnlyMe(pdsClient, did)
  const rkey = nextTidStr(did)
  const uri = space.record(did, FOLLOW, rkey)
  if (!uri.ok) {
    throw new HiddenFollowError(t`That account can’t be followed privately.`)
  }
  const record = {
    $type: FOLLOW,
    subject,
    ...(via ? {via: {uri: via.uri, cid: via.cid}} : {}),
    createdAt: toDatetimeString(new Date()),
  }
  validateRecord(uri.value, record)
  await createSpaceRecord(pdsClient, {
    space: space.toString(),
    repo: did,
    collection: FOLLOW,
    rkey,
    record,
  })
  const address = uri.value.toString()
  const bySubject = new Map(store?.did === did ? store.bySubject : [])
  bySubject.delete(subject)
  changed(did, new Map([[subject, [address]], ...bySubject]))
  return address
}

/** Stop following `subject` privately: every hidden follow of it goes. */
export async function unfollowHidden(pdsClient: Client, subject: string) {
  const did = pdsClient.assertDid
  if (!hiddenFollowsLoaded(did)) await loadHiddenFollows(pdsClient, did)
  const held = store?.did === did ? store.bySubject.get(subject) : undefined
  for (const each of held ?? []) {
    const parsed = SpaceRecordUri.parse(each)
    if (
      !parsed.ok ||
      parsed.value.author !== did ||
      parsed.value.collection !== FOLLOW
    ) {
      continue
    }
    await deleteSpaceRecord(pdsClient, {
      space: parsed.value.space.toString(),
      repo: did,
      collection: FOLLOW,
      rkey: parsed.value.rkey,
    })
  }
  const bySubject = new Map(store?.did === did ? store.bySubject : [])
  bySubject.delete(subject)
  changed(did, bySubject)
}
