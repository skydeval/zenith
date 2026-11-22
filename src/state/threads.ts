import {setThreadViewPrefs} from '@bsky/sdk'
import {fetchPrivateThreadV2} from '#/horizon/private/thread/fetch'
import {withPrivateBranches} from '#/horizon/private/thread/replies'
import {isPrivateRead} from '#/horizon/private/uri'

import type {Bridge} from '../horizon/bridge'
import {app} from '../lexicons'
import {normalizeSort} from '../lib/settings-edits'
import type {PostView} from '../types'
import type {QueryClient, QueryKey} from '@tanstack/query-core'
import type {LensState} from '#/horizon/thread-lens/adapt'

import {accountPrefs, changeAccountPrefs} from './account-prefs'
import {lensWanted, readLensThread} from './thread-lens'

/*
 * Threads as the shared code reads them (state/queries/usePostThread): the
 * AppView's getPostThreadV2 with your sort and view (Thread preferences),
 * a member's kryphocron branches spliced in by the shared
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

/** the shared LINEAR_VIEW_BELOW / BF and TREE_VIEW_BELOW_DESKTOP / BF. */
export function threadParams() {
  const prefs = accountPrefs()?.threadViewPrefs
  const tree = !!prefs?.lab_treeViewEnabled
  return {sort: normalizeSort(prefs?.sort), view: tree ? ('tree' as const) : ('linear' as const), below: tree ? 6 : 10, branchingFactor: tree ? undefined : 1}
}

const FRESH_MS = 60_000
type Entry = {at: number; promise: Promise<ThreadAnswer>}
const cache = new Map<string, Entry>()

/** What a thread's read depends on, for its cache and the screens' reload: the view, the sort, and whether Thread Lens reads it. */
export function threadReadKey(bridge: Bridge, uri: string) {
  const p = threadParams()
  return `${uri}|${p.sort}|${p.view}|${lensWanted(bridge.clients.did, uri) ? 'lens' : ''}`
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
        )) as Promise<ThreadAnswer>
  const did = bridge.clients.did
  const qc = (bridge.clients as {queryClient?: QueryClient}).queryClient
  /* Through Thread Lens when it's on (or the post is only readable through it); else the ordinary read. */
  const promise =
    qc && lensWanted(did, uri)
      ? readLensThread(qc, did, uri, {sort: p.sort, view: p.view}, stock).then(
          (a) => a ?? stock(),
          /* Anything going wrong in the lens: the ordinary thread, quietly. */
          (e) => {
            console.warn('thread lens: fell back', e)
            return stock()
          },
        )
      : stock()
  promise.catch(() => cache.delete(key))
  cache.set(key, {at: Date.now(), promise})
  return promise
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

export function prewarmThread(bridge: Bridge, uri: string) {
  void loadThread(bridge, uri).catch(() => {})
}

/** Change how threads show (tree or linear, reply sort): shown at once, saved to the account behind, as the shared thread menu does. */
export function setThreadPrefs(patch: {sort?: string; lab_treeViewEnabled?: boolean}) {
  return changeAccountPrefs(
    (p) => ({...p, threadViewPrefs: {...p.threadViewPrefs, ...patch}}),
    (pds) => pds.call(setThreadViewPrefs, patch),
  )
}
