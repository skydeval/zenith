import {setThreadViewPrefs} from '@bsky/sdk'
import {createSignal} from 'solid-js'
import {fetchPrivateThreadV2} from '#/horizon/private/thread/fetch'
import {withPrivateBranches} from '#/horizon/private/thread/replies'
import {isPrivatePostUri, isPrivateRead} from '#/horizon/private/uri'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {withHiddenBranches} from '#/horizon/umbrae/branches'
import {canReadPrivate, isPrivateSpaceUri, ownerOf, privateThread} from '../horizon/private-reading'
import {fetchHiddenThreadV2} from '#/horizon/umbrae/thread'
import {isHiddenDisplay} from '#/horizon/umbrae/post-uri'

import type {Bridge} from '../horizon/bridge'
import {app} from '../lexicons'
import {phone} from '../lib/phone'
import {normalizeSort} from '../lib/settings-edits'
import type {PostView} from '../types'
import type {QueryClient, QueryKey} from '@tanstack/query-core'
import type {LensState} from '#/horizon/thread-lens/adapt'

import {accountPrefs, changeAccountPrefs} from './account-prefs'
import {heldLensThread, lensWanted, readLensThread} from './thread-lens'

/*
 * Threads: the
 * AppView's getPostThreadV2 with your sort and view (Thread preferences),
 * a member's kryphocron branches spliced in by the core
 * withPrivateBranches, and a kryphocron thread read from prism. Replies the
 * thread's author hid, or that you muted, come with "Show more replies"
 * (getPostThreadOtherV2).
 *
 * Threads are fetched ahead of the tap: hovering, focusing or pressing a
 * post starts the read, so the thread is usually ready when it opens.
 */
export type ThreadItem = {
  uri: string
  depth: number
  value:
    | {
        $type: 'app.bsky.unspecced.defs#threadItemPost'
        post: PostView
        moreParents: boolean
        moreReplies: number
        opThread: boolean
        hiddenByThreadgate: boolean
        mutedByViewer: boolean
      }
    | {$type: string}
}
/** `lensState`, `lensKey`, `queueId`: present when the thread came through Thread Lens (state/thread-lens.ts). */
export type ThreadAnswer = {thread: ThreadItem[]; hasOtherReplies?: boolean; lensState?: LensState; lensKey?: QueryKey; queueId?: string}

/**
 * The usual depth and branching for linear view (10, 1) and tree view (6), except
 * on a phone, where linear view reads every branch (as tree view does) and
 * builds the whole thread, rather than cutting a reply's other answers off
 * behind "N more replies".
 */
export function threadParams() {
  const prefs = accountPrefs()?.threadViewPrefs
  const tree = !!prefs?.lab_treeViewEnabled
  return {sort: normalizeSort(prefs?.sort), view: tree ? ('tree' as const) : ('linear' as const), below: tree ? 6 : 10, branchingFactor: tree || phone() ? undefined : 1}
}

const FRESH_MS = 60_000
type Entry = {at: number; promise: Promise<ThreadAnswer>}
const cache = new Map<string, Entry>()

/*
 * Every open thread read again now (a labeler subscribed to or dropped: the
 * labels come with the posts), and nothing kept from before.
 */
const [threadsReread, setThreadsReread] = createSignal(0)
export {threadsReread}
export function rereadThreads() {
  cache.clear()
  kryphCache.clear()
  hiddenCache.clear()
  setThreadsReread((n) => n + 1)
}

/*
 * Umbrae replies that came after a thread was shown without them: the
 * thread's cache takes them, and an open Thread screen swaps them in.
 */
const [lateBranches, setLateBranches] = createSignal<{uri: string; answer: ThreadAnswer}>()
export {lateBranches}
/* The lens answer is swapped in behind the ordinary one, so it can wait longer for them. */
const LENS_BRANCHES_MS = 5_000

/** What a thread's ordinary read depends on, for its cache and the screens' reload: the view and the sort. */
export function threadReadKey(_bridge: Bridge, uri: string) {
  const p = threadParams()
  return `${uri}|${p.sort}|${p.view}|${p.branchingFactor ?? 'all'}`
}

/*
 * A post in a Private account you may read: the AppView doesn't have it (or
 * can't read its address), so its thread comes from its owner's app.
 */
const anchorMissing = (a: ThreadAnswer) => {
  const first = a.thread.find((i) => i.depth === 0)
  return !first || (first.value as {$type?: string}).$type === 'app.bsky.unspecced.defs#threadItemNotFound'
}
async function withPrivateAccount(uri: string, stock: () => Promise<ThreadAnswer>): Promise<ThreadAnswer> {
  if (isPrivateSpaceUri(uri)) {
    /* Your own post, just written: its owner's app takes a few seconds to have it. */
    const mine = uri.includes(`/${getCurrentClients()?.did}/app.bsky.feed.post/`)
    for (let tries = mine ? 8 : 1; tries > 0; tries--) {
      const own = await privateThread(uri)
      if (own) return own as unknown as ThreadAnswer
      if (tries > 1) await new Promise((r) => setTimeout(r, 1500))
    }
    throw new Error('Post not found')
  }
  const answer = await stock().catch(async (e: unknown) => {
    const own = await privateThread(uri)
    if (own) return own as unknown as ThreadAnswer
    throw e
  })
  if (!anchorMissing(answer)) return answer
  return ((await privateThread(uri)) as unknown as ThreadAnswer | undefined) ?? answer
}

export function loadThread(bridge: Bridge, uri: string): Promise<ThreadAnswer> {
  const p = threadParams()
  const key = threadReadKey(bridge, uri)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise
  const opts = {below: p.below, branchingFactor: p.branchingFactor, sort: p.sort}
  const av = bridge.clients.appviewClient
  const stock = () =>
    (isPrivateRead(uri)
      ? fetchPrivateThreadV2(uri, opts)
      : withPrivateBranches(uri, opts, () =>
          av.call(app.bsky.unspecced.getPostThreadV2, {anchor: uri as never, below: p.below, branchingFactor: p.branchingFactor, sort: p.sort} as never) as never,
        )
    ).then(answer =>
      withHiddenBranches(uri, answer as ThreadAnswer, {
        onLate: merged => {
          if (cache.get(key)?.promise === promise) cache.set(key, {at: Date.now(), promise: Promise.resolve(merged)})
          setLateBranches({uri, answer: merged})
        },
      }),
    ) as Promise<ThreadAnswer>
  const promise: Promise<ThreadAnswer> = withPrivateAccount(uri, stock)
  promise.catch(() => cache.delete(key))
  cache.set(key, {at: Date.now(), promise})
  return promise
}

/*
 * The thread through Thread Lens, when it's wanted for this post (served
 * and switched on, or a post only the lens can read); undefined otherwise.
 * The screen shows the ordinary read first and swaps this in when it comes.
 */
export async function loadLensThread(bridge: Bridge, uri: string, fresh: boolean | 'held' = false): Promise<ThreadAnswer | undefined> {
  const did = bridge.clients.did
  const qc = (bridge.clients as {queryClient?: QueryClient}).queryClient
  if (!qc || !lensWanted(did, uri)) return undefined
  /* A Private account's post: its thread is its owner's app's, not the lens's. */
  const owner = ownerOf(uri)
  if (isPrivateSpaceUri(uri) || (owner && (await canReadPrivate(owner)))) return undefined
  const p = threadParams()
  const opts = {below: p.below, branchingFactor: p.branchingFactor, sort: p.sort}
  const av = bridge.clients.appviewClient
  const stock = () =>
    withPrivateBranches(uri, opts, () =>
      av.call(app.bsky.unspecced.getPostThreadV2, {anchor: uri as never, below: p.below, branchingFactor: p.branchingFactor, sort: p.sort} as never) as never,
    ).then(answer => withHiddenBranches(uri, answer as ThreadAnswer, {deadlineMs: LENS_BRANCHES_MS})) as Promise<ThreadAnswer>
  return readLensThread(qc, did, uri, {sort: p.sort, view: p.view, fresh}, stock)
}

/**
 * The lens answer already held for this thread, when the lens is wanted
 * for it: shown at once in place of the ordinary read (no second read of
 * prism for the same thread). `at`: when it was read.
 */
export function heldLensAnswer(bridge: Bridge, uri: string): {answer: ThreadAnswer; at: number} | undefined {
  const did = bridge.clients.did
  const qc = (bridge.clients as {queryClient?: QueryClient}).queryClient
  if (!qc || !did || !lensWanted(did, uri) || isPrivateSpaceUri(uri)) return undefined
  const p = threadParams()
  return heldLensThread<ThreadAnswer>(qc, did, uri, {sort: p.sort, view: p.view})
}

/** The replies the author hid or you muted, for "Show more replies". */
export async function loadOtherReplies(bridge: Bridge, uri: string): Promise<ThreadItem[]> {
  const r = (await bridge.clients.appviewClient.call(app.bsky.unspecced.getPostThreadOtherV2, {anchor: uri as never} as never)) as unknown as {thread: ThreadItem[]}
  return r.thread
}

/** Drop a cached thread, so its next open reads the server again. */
export function forgetThread(uri: string) {
  for (const key of cache.keys()) if (key.startsWith(`${uri}|`)) cache.delete(key)
}

/*
 * A kryphocron thread as its own screen reads it (prism's thread, a few
 * replies deep), kept a minute like the others, so one read ahead opens at
 * once.
 */
export const KRYPHOCRON_BELOW = 6
const kryphCache = new Map<string, Entry>()
export function loadKryphocronThread(uri: string): Promise<ThreadAnswer> {
  const hit = kryphCache.get(uri)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise
  const promise: Promise<ThreadAnswer> = fetchPrivateThreadV2(uri, {below: KRYPHOCRON_BELOW}).then(answer =>
    withHiddenBranches(uri, answer as unknown as ThreadAnswer, {
      onLate: merged => {
        if (kryphCache.get(uri)?.promise === promise) kryphCache.set(uri, {at: Date.now(), promise: Promise.resolve(merged)})
        setLateBranches({uri, answer: merged})
      },
    }),
  )
  promise.catch(() => kryphCache.delete(uri))
  kryphCache.set(uri, {at: Date.now(), promise})
  return promise
}
/** A kryphocron thread read again while shown, with its Umbrae replies. */
export async function fetchKryphocronThread(uri: string, below = KRYPHOCRON_BELOW): Promise<ThreadAnswer> {
  return withHiddenBranches(uri, (await fetchPrivateThreadV2(uri, {below})) as unknown as ThreadAnswer)
}
/** A kryphocron thread read again while shown: the cache keeps the newest. */
export function rememberKryphocronThread(uri: string, answer: unknown) {
  kryphCache.set(uri, {at: Date.now(), promise: Promise.resolve(answer as ThreadAnswer)})
}

/*
 * A hidden post's thread (Umbrae): prism's thread through the shared code's
 * fetchHiddenThreadV2, in the same flat shape as a kryphocron thread, so the
 * same screen shows it. Kept a minute like the others.
 */
const hiddenCache = new Map<string, Entry>()
export function loadHiddenThread(uri: string): Promise<ThreadAnswer> {
  const sort = threadParams().sort
  const key = `${uri}|${sort}`
  const hit = hiddenCache.get(key)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise
  const clients = getCurrentClients()
  if (!clients) return Promise.reject(new Error('Not signed in'))
  const promise = fetchHiddenThreadV2(clients, uri, {sort}) as unknown as Promise<ThreadAnswer>
  promise.catch(() => hiddenCache.delete(key))
  hiddenCache.set(key, {at: Date.now(), promise})
  return promise
}
/** A hidden thread read again while shown: the cache keeps the newest. */
export function rememberHiddenThread(uri: string, answer: unknown) {
  hiddenCache.set(`${uri}|${threadParams().sort}`, {at: Date.now(), promise: Promise.resolve(answer as ThreadAnswer)})
}
/** Read a hidden thread afresh (a refresh while it's shown), bypassing the cache. */
export function fetchHiddenThread(uri: string) {
  const clients = getCurrentClients()
  if (!clients) return Promise.reject(new Error('Not signed in'))
  return fetchHiddenThreadV2(clients, uri, {sort: threadParams().sort}) as unknown as Promise<ThreadAnswer>
}

/** Read a post's thread ahead, the way its screen will read it. */
export function prewarmThread(bridge: Bridge, uri: string) {
  const read = isHiddenDisplay(uri) ? loadHiddenThread(uri) : isPrivatePostUri(uri) ? loadKryphocronThread(uri) : loadThread(bridge, uri)
  void read.catch(() => {})
  return read
}

/** Change how threads show (tree or linear, reply sort): shown at once, saved to the account behind. */
export function setThreadPrefs(patch: {sort?: string; lab_treeViewEnabled?: boolean}) {
  return changeAccountPrefs(
    (p) => ({...p, threadViewPrefs: {...p.threadViewPrefs, ...patch}}),
    (pds) => pds.call(setThreadViewPrefs, patch),
  )
}
