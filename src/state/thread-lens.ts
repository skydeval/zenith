import {hashKey, type QueryClient, type QueryKey} from '@tanstack/query-core'
import {ignoringBlocks} from './reveal-mode'
import {createRoot, createSignal} from 'solid-js'

import {isPrivatePostUri} from '#/horizon/private/uri'
import {subscribePrismFeatures} from '#/horizon/routing/features'
import {subscribeMembership} from '#/horizon/routing/membership'
import {subscribeLocalPrefix} from '#/horizon/session/local-store'
import {type LensState} from '#/horizon/thread-lens/adapt'
import {isLensServed} from '#/horizon/thread-lens/availability'
import {readLensPreference, threadLensPreferenceKey} from '#/horizon/thread-lens/preference'
import {writeLocal} from '#/horizon/session/local-store'
import {createThreadLens, renderedBelow} from '#/horizon/thread-lens/query'
import {hasLensGap} from '#/horizon/thread-lens/registry'

/*
 * Thread Lens, through the core lens code: a thread is
 * read through the lens when it's served to the account and switched on,
 * and the answer (gaps and all) is held in the app's query client under
 * the lens key, where the core "load more", "load earlier" and "retry"
 * steps update it.
 *
 * The switches and grants live in the core stores; `lensTick` re-reads
 * whatever depends on them when any of them changes.
 */
const store = createRoot(() => {
  const [tick, setTick] = createSignal(0)
  const bump = () => setTick((n) => n + 1)
  subscribeMembership(bump)
  subscribePrismFeatures(bump)
  subscribeLocalPrefix('horizon:', bump)
  return {tick}
})
export const lensTick = store.tick

/*
 * Thread Lens is built so it can't drag the client down
 * (the first wiring failed about 20 s into a thread: a fresh full lens read
 * on every 20 s refresh, and a full redraw on every write to its cache):
 *
 * - The thread shows from the ordinary read first; the lens answer swaps in
 *   when it arrives, rows that didn't change kept (screens/Thread.tsx).
 * - One lens per thread and sort and view, reused; one read in flight per
 *   thread; a lens thread reads again at most once a minute.
 * - Writes to its cache entry (the core load more, retry and the counts
 *   it fills in after) redraw at most once a frame, and only when the held
 *   answer really changed.
 * - A safety switch: a thread whose lens keeps changing in a burst goes
 *   back to the ordinary thread; reads that keep failing turn the lens off
 *   for this visit. Either way the thread stays.
 */
const LENS_ENABLED = true

/*
 * In Zenith the lens is on by default for every account where it's served,
 * not only once membership reads as settled; your choice on this device,
 * either way, is kept as written.
 */
function getThreadLensPreference(did: string | undefined): boolean {
  if (!did) return false
  return readLensPreference(did) ?? true
}
function setThreadLensPreference(did: string | undefined, on: boolean) {
  if (did) writeLocal(threadLensPreferenceKey(did), on ? '1' : '0')
}

/* Lens reads that failed recently; three in five minutes turn the lens off until reload. */
const failures: number[] = []
const FAIL_WINDOW_MS = 5 * 60_000
let tripped = false
function noteFailure() {
  const now = Date.now()
  failures.push(now)
  while (failures.length && now - failures[0]! > FAIL_WINDOW_MS) failures.shift()
  if (failures.length >= 3 && !tripped) {
    tripped = true
    console.warn('thread lens: off for this visit after repeated failures')
  }
}
/** Whether the lens is out of action for this visit (repeated failures). */
export const lensTripped = () => tripped

/** What a thread's header menu offers for the lens, for this account and post. */
export function lensSwitches(did: string | undefined, anchor: string | undefined) {
  lensTick()
  const served = LENS_ENABLED && !!did && !!anchor && !isPrivatePostUri(anchor) && isLensServed(did)
  return {
    served,
    lens: served && getThreadLensPreference(did),
    setLens: (on: boolean) => setThreadLensPreference(did, on),
  }
}

/** Whether the post at `uri` should be read through the lens now (on, or a known lens-only anchor). */
export function lensWanted(did: string | undefined, uri: string): boolean {
  if (!LENS_ENABLED || tripped) return false
  lensTick()
  if (!did || isPrivatePostUri(uri)) return false
  /* Either Reveal ignoring blocks: every public thread is read past its blocks, through the lens. */
  if (ignoringBlocks()) return true
  return (isLensServed(did) && getThreadLensPreference(did)) || hasLensGap(did, uri)
}

export type LensAnswer<T> = T & {lensState?: LensState; lensKey?: QueryKey; queueId?: string}

type Held = {lens: ReturnType<typeof createThreadLens>; inflight?: Promise<unknown>; at: number}
/* One lens per account, thread, sort and view, reused across reads. */
const held = new Map<string, Held>()
/* Ignoring blocks reads a different thread: its own held answer, so a switch (or a grant arriving late) never reuses the other. */
const heldId = (did: string, uri: string, opts: {sort: string; view: string}) =>
  `${did}|${uri}|${opts.sort}|${opts.view}${ignoringBlocks() ? '|unblocked' : ''}`
/** A lens thread is read again no more often than this. */
export const LENS_REFRESH_MS = 60_000

/**
 * Read a thread through the lens, or undefined when the lens isn't
 * involved. `stock` is the ordinary read, used when prism can't answer
 * (the lens then marks the fallback as such). One read in flight per
 * thread; another call while one runs shares it, and within a minute of
 * the last one gets the held answer again unless `fresh`. With `fresh:
 * 'held'`, any held answer comes back at once whatever its age (a Reveal
 * switch flipped back; the screen's own refresh brings it up to date).
 */
export async function readLensThread<T>(
  qc: QueryClient,
  did: string,
  uri: string,
  opts: {sort: string; view: 'tree' | 'linear'; fresh?: boolean | 'held'},
  stock: () => Promise<T>,
): Promise<LensAnswer<T> | undefined> {
  const id = heldId(did, uri, opts)
  let h = held.get(id)
  if (!h) {
    const served = isLensServed(did)
    const on = served && getThreadLensPreference(did)
    const lens = createThreadLens(
      qc,
      {
        did,
        anchor: uri,
        sort: opts.sort,
        view: opts.view,
        below: renderedBelow(opts.view, true),
        active: on,
        lensOnly: hasLensGap(did, uri),
        marked: false,
        inactiveReason: on ? undefined : served ? 'off' : 'not-served',
      },
      undefined,
    )
    h = {lens, at: 0}
    held.set(id, h)
  }
  /* Ignoring blocks keeps its own cached answer beside the usual one, so flipping a Reveal switch swaps between them. */
  const base = h.lens.key
  if (!base) return undefined
  const key = (id.endsWith('|unblocked') ? [base[0], {...(base[1] as object), unblocked: true}] : base) as typeof base
  if (h.inflight) return (await h.inflight, selectHeld(qc, key, h.lens.select) as LensAnswer<T>)
  if (opts.fresh !== true && h.at && (opts.fresh === 'held' || Date.now() - h.at < LENS_REFRESH_MS) && qc.getQueryData(key) !== undefined) {
    return selectHeld(qc, key, h.lens.select) as LensAnswer<T>
  }
  const entry = h
  const read = (async () => {
    const run = await entry.lens.run({queryKey: key, signal: AbortSignal.timeout(30_000)}, undefined)
    const data = run.data ?? run.tag(await stock())
    qc.setQueryData(key, data)
    entry.at = Date.now()
  })()
  entry.inflight = read
  try {
    await read
  } catch (e) {
    noteFailure()
    throw e
  } finally {
    entry.inflight = undefined
  }
  return selectHeld(qc, key, entry.lens.select) as LensAnswer<T>
}

/**
 * The lens answer already held for this thread, read nothing: what a thread
 * opens with instead of the ordinary read, so one open doesn't ask prism
 * twice. `at` is when it was read (0 when it never finished).
 */
export function heldLensThread<T>(qc: QueryClient, did: string, uri: string, opts: {sort: string; view: string}): {answer: LensAnswer<T>; at: number} | undefined {
  const id = heldId(did, uri, opts)
  const h = held.get(id)
  const base = h?.lens.key
  if (!h || !h.at || !base) return undefined
  const key = (id.endsWith('|unblocked') ? [base[0], {...(base[1] as object), unblocked: true}] : base) as typeof base
  if (qc.getQueryData(key) === undefined) return undefined
  return {answer: selectHeld(qc, key, h.lens.select) as LensAnswer<T>, at: h.at}
}

/* The select of each key, to redraw a held answer after a lens step updates it. */
const selects = new Map<string, <D>(d: D) => D>()

function selectHeld(qc: QueryClient, key: QueryKey, select: <D>(d: D) => D) {
  const id = hashKey(key)
  selects.set(id, select)
  const selected = select(qc.getQueryData(key)) as object
  return {...selected, lensKey: key, queueId: id}
}

/** The held answer under `key` again, as its select draws it (after a load-more, earlier, or retry). */
export function reselectLens<T>(qc: QueryClient, key: QueryKey): LensAnswer<T> | undefined {
  const select = selects.get(hashKey(key))
  if (!select || qc.getQueryData(key) === undefined) return undefined
  return selectHeld(qc, key, select) as LensAnswer<T>
}

/*
 * Call `fn` when the held answer under `key` changes: at most once a frame,
 * and only when the data itself is new (the cache also reports fetch-state
 * changes, which aren't). More than BURST changes inside BURST_MS calls
 * `onBurst` once instead and stops watching: a lens that won't settle goes
 * back to the ordinary thread rather than redrawing without end.
 * Returns the stop.
 */
const BURST = 12
const BURST_MS = 10_000
export function watchLens(qc: QueryClient, key: QueryKey, fn: () => void, onBurst?: () => void): () => void {
  const id = hashKey(key)
  let last = qc.getQueryData(key)
  let frame = 0
  let stopped = false
  const times: number[] = []
  const flush = () => {
    frame = 0
    if (stopped) return
    const now = qc.getQueryData(key)
    if (now === last) return
    last = now
    const t = Date.now()
    times.push(t)
    while (times.length && t - times[0]! > BURST_MS) times.shift()
    if (times.length > BURST) {
      stop()
      console.warn('thread lens: kept changing; showing the ordinary thread')
      onBurst?.()
      return
    }
    fn()
  }
  const unsubscribe = qc.getQueryCache().subscribe((e) => {
    if (stopped || e.query.queryHash !== id || e.type !== 'updated' || frame) return
    frame = requestAnimationFrame(flush)
  })
  function stop() {
    stopped = true
    if (frame) cancelAnimationFrame(frame)
    unsubscribe()
  }
  return stop
}
