/*
 * Bookmarks of hidden posts (Umbrae v0.4.0): `tools.umbrae.bookmark`
 * records in the account's own Only me group, at a TID key, naming the
 * post by strong ref. Written to the account's own PDS; listed through
 * prism's `getBookmarks` (newest first, sealed cursor), which drops a
 * bookmark once its post is gone or no longer visible.
 *
 * prism marks every top-level hidden post view with `viewer.bookmarked`
 * (gaps build). Whether a post is bookmarked comes from, in order: a write
 * made here this session, the mark on the view, then the bookmarks read
 * here (kept in memory per account).
 *
 * Two bookmarks of one post are possible (nothing stops them being
 * written); prism lists each post once, as its newest bookmark. Removing a
 * bookmark removes every one of that post, found on the account's own PDS.
 */

import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'
import {t} from '@lingui/core/macro'

import {nextTidStr} from '#/horizon/tid-clock'
import {ensureOnlyMe} from './groups'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {
  createSpaceRecord,
  deleteSpaceRecord,
  listSpaceRecords,
} from './protocol'
import {feedPosts, type HiddenPostView, isInvalidCursor} from './read'
import {BOOKMARK} from './rules/lexicons'
import {onlyMeSpace} from './rules/space'
import {SpaceRecordUri} from './rules/uri'
import {validateRecord} from './rules/validate'

export type HiddenBookmark = {
  /** The bookmark record's address. */
  uri: string
  createdAt: string
  subject: {uri: string; cid: string}
  /** The post, as prism shows it to the viewer. */
  post: HiddenPostView
}

export type HiddenBookmarksPage = {
  bookmarks: HiddenBookmark[]
  cursor?: string
}

/** A bookmark that can't be written or removed; carries a message. */
export class HiddenBookmarkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenBookmarkError'
  }
}

/** One page of the viewer's bookmarks of hidden posts, newest first. */
export async function listHiddenBookmarks(
  pdsClient: Client,
  {cursor, limit = 30}: {cursor?: string; limit?: number} = {},
): Promise<HiddenBookmarksPage> {
  const page = await umbraeCall<{bookmarks?: unknown; cursor?: string}>(
    pdsClient,
    UMBRAE_METHODS.getBookmarks,
    {method: 'POST', body: {...(cursor ? {cursor} : {}), limit}},
  )
  return {
    bookmarks: parseBookmarks(page.bookmarks),
    ...(page.cursor ? {cursor: page.cursor} : {}),
  }
}

export function parseBookmarks(items: unknown): HiddenBookmark[] {
  if (!Array.isArray(items)) return []
  return items.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const each = item as {
      uri?: unknown
      createdAt?: unknown
      subject?: {uri?: unknown; cid?: unknown}
      post?: unknown
    }
    const [post] = feedPosts([each.post])
    if (
      typeof each.uri !== 'string' ||
      typeof each.subject?.uri !== 'string' ||
      typeof each.subject.cid !== 'string' ||
      !post
    ) {
      return []
    }
    return [
      {
        uri: each.uri,
        createdAt: typeof each.createdAt === 'string' ? each.createdAt : '',
        subject: {uri: each.subject.uri, cid: each.subject.cid},
        post,
      },
    ]
  })
}

/* The account's bookmarks in memory: post address -> bookmark addresses. */

type Store = {did: string; bySubject: Map<string, string[]>; version: number}

let store: Store | undefined
/* Posts bookmarked or unbookmarked here this session, per account. */
let written: {did: string; bySubject: Map<string, boolean>} | undefined
const listeners = new Set<() => void>()

function changed(next: Store) {
  store = {...next, version: (store?.version ?? 0) + 1}
  for (const listener of listeners) listener()
}

/** Listen for changes to the bookmarks held. Returns the unsubscribe. */
export function subscribeHiddenBookmarks(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** A number that changes whenever the bookmarks held change. */
export function hiddenBookmarksVersion(): number {
  return store?.version ?? 0
}

/** Whether the account's bookmarks have been read this session. */
export function hiddenBookmarksLoaded(did: string | undefined): boolean {
  return !!did && store?.did === did
}

/**
 * Whether `did` has bookmarked the hidden post `postUri`; undefined until
 * the bookmarks are read.
 */
export function isHiddenBookmarked(
  did: string | undefined,
  postUri: string,
): boolean | undefined {
  if (!did || store?.did !== did) return undefined
  return (store.bySubject.get(postUri)?.length ?? 0) > 0
}

/**
 * Whether `did` has bookmarked a hidden post, as shown: a write made here
 * this session, else prism's `viewer.bookmarked` on the view, else the
 * bookmarks read; undefined if none of them knows.
 */
export function hiddenBookmarkShown(
  did: string | undefined,
  view: {uri: string; viewer?: {bookmarked?: unknown}},
): boolean | undefined {
  if (!did) return undefined
  const mine =
    written?.did === did ? written.bySubject.get(view.uri) : undefined
  if (mine !== undefined) return mine
  const served = view.viewer?.bookmarked
  if (typeof served === 'boolean') return served
  return isHiddenBookmarked(did, view.uri)
}

function wrote(did: string, subject: string, bookmarked: boolean) {
  const bySubject = new Map(written?.did === did ? written.bySubject : [])
  bySubject.set(subject, bookmarked)
  written = {did, bySubject}
}

export function resetHiddenBookmarks() {
  store = undefined
  written = undefined
  for (const listener of listeners) listener()
}

/** The most pages read to learn which posts are bookmarked. */
const MAX_PAGES = 20

/**
 * Read all the account's bookmarks (up to 2000) to know which posts are
 * bookmarked. Never throws; on failure the old state stays.
 */
export async function loadHiddenBookmarks(pdsClient: Client, did: string) {
  try {
    const bySubject = new Map<string, string[]>()
    let cursor: string | undefined
    for (let i = 0; i < MAX_PAGES; i++) {
      let page: HiddenBookmarksPage
      try {
        page = await listHiddenBookmarks(pdsClient, {cursor, limit: 100})
      } catch (error) {
        if (cursor && isInvalidCursor(error)) break
        throw error
      }
      for (const each of page.bookmarks) {
        const held = bySubject.get(each.subject.uri) ?? []
        held.push(each.uri)
        bySubject.set(each.subject.uri, held)
      }
      cursor = page.cursor
      if (!cursor) break
    }
    changed({did, bySubject, version: 0})
  } catch {
    // Unread: what is bookmarked stays unknown until the next read.
  }
}

function hold(did: string, subject: string, uris: string[]) {
  const bySubject = new Map(store?.did === did ? store.bySubject : [])
  if (uris.length) bySubject.set(subject, uris)
  else bySubject.delete(subject)
  changed({did, bySubject, version: 0})
}

/**
 * Bookmark a hidden post: a `tools.umbrae.bookmark` in the viewer's Only me
 * group. Already bookmarked: nothing is written. Returns the bookmark's
 * address.
 */
export async function bookmarkHidden(
  pdsClient: Client,
  subject: {uri: string; cid: string},
): Promise<string> {
  const did = pdsClient.assertDid
  const held = store?.did === did ? store.bySubject.get(subject.uri) : undefined
  if (held?.length) return held[0]
  const space = await ensureOnlyMe(pdsClient, did)
  const rkey = nextTidStr(did)
  const uri = space.record(did, BOOKMARK, rkey)
  if (!uri.ok) {
    throw new HiddenBookmarkError(t`That post can’t be bookmarked.`)
  }
  const record = {
    $type: BOOKMARK,
    subject: {uri: subject.uri, cid: subject.cid},
    createdAt: toDatetimeString(new Date()),
  }
  try {
    validateRecord(uri.value, record)
  } catch {
    throw new HiddenBookmarkError(t`That post can’t be bookmarked.`)
  }
  await createSpaceRecord(pdsClient, {
    space: space.toString(),
    repo: did,
    collection: BOOKMARK,
    rkey,
    record,
  })
  const address = uri.value.toString()
  wrote(did, subject.uri, true)
  hold(did, subject.uri, [address])
  return address
}

/** The most pages of the account's own bookmark records read to remove one. */
const MAX_OWN_PAGES = 50

/**
 * Remove the viewer's bookmarks of the hidden post `postUri`: every
 * bookmark of it in their only-me group, read from their own PDS (prism
 * lists only the newest of each post's bookmarks).
 */
export async function unbookmarkHidden(pdsClient: Client, postUri: string) {
  const did = pdsClient.assertDid
  const space = onlyMeSpace(did)
  if (!space.ok) {
    throw new HiddenBookmarkError(t`That bookmark can’t be removed.`)
  }
  const spaceRef = space.value.toString()
  const found: string[] = []
  let cursor: string | undefined
  for (let i = 0; i < MAX_OWN_PAGES; i++) {
    const page = await listSpaceRecords(pdsClient, {
      space: spaceRef,
      repo: did,
      collection: BOOKMARK,
      limit: 100,
      ...(cursor ? {cursor} : {}),
    })
    for (const record of page.records) {
      const subject = (record.value as {subject?: {uri?: unknown}} | undefined)
        ?.subject?.uri
      if (subject === postUri) found.push(record.uri)
    }
    cursor = page.cursor
    if (!cursor) break
  }
  const held = store?.did === did ? (store.bySubject.get(postUri) ?? []) : []
  for (const each of new Set([...found, ...held])) {
    const parsed = SpaceRecordUri.parse(each)
    if (
      !parsed.ok ||
      parsed.value.author !== did ||
      parsed.value.collection !== BOOKMARK ||
      parsed.value.space.toString() !== spaceRef
    ) {
      continue
    }
    await deleteSpaceRecord(pdsClient, {
      space: spaceRef,
      repo: did,
      collection: BOOKMARK,
      rkey: parsed.value.rkey,
    })
  }
  wrote(did, postUri, false)
  hold(did, postUri, [])
}
