import {hashKey, type QueryClient, type QueryKey} from '@tanstack/query-core'
import {createRoot, createSignal} from 'solid-js'

import {isPrivatePostUri} from '#/horizon/private/uri'
import {getAsterLabels, subscribeAster, type AsterLabels} from '#/horizon/routing/aster'
import {subscribePrismFeatures} from '#/horizon/routing/features'
import {subscribeMembership} from '#/horizon/routing/membership'
import {subscribeLocalPrefix} from '#/horizon/session/local-store'
import {type LensState} from '#/horizon/thread-lens/adapt'
import {getAsterPreference, setAsterPreference} from '#/horizon/thread-lens/aster-preference'
import {isLensServed} from '#/horizon/thread-lens/availability'
import {getThreadLensPreference, setThreadLensPreference} from '#/horizon/thread-lens/preference'
import {createThreadLens, renderedBelow} from '#/horizon/thread-lens/query'
import {hasLensGap} from '#/horizon/thread-lens/registry'

/*
 * Thread Lens in the app's UI, through the shared lens code: a thread is
 * read through the lens when it's served to the account and switched on,
 * and the answer (gaps and all) is held in the app's query client under
 * the lens key, where the shared "load more", "load earlier" and "retry"
 * steps update it.
 *
 * The switches and grants live in the shared stores; `lensTick` re-reads
 * whatever depends on them when any of them changes.
 */
const store = createRoot(() => {
  const [tick, setTick] = createSignal(0)
  const bump = () => setTick((n) => n + 1)
  subscribeAster(bump)
  subscribeMembership(bump)
  subscribePrismFeatures(bump)
  subscribeLocalPrefix('horizon:', bump)
  return {tick}
})
export const lensTick = store.tick

/*
 * Off in Zenith for now (2026-11-22): the client failed about 20 s
 * after a thread opened with it wired in. Back on once it can be tried on a
 * deployed preview. Off, no thread reads through the lens and the thread menu
 * offers neither switch.
 */
const LENS_ENABLED = false

/** What a thread's header menu offers for the lens, for this account and post. */
export function lensSwitches(did: string | undefined, anchor: string | undefined) {
  lensTick()
  const served = LENS_ENABLED && !!did && !!anchor && !isPrivatePostUri(anchor) && isLensServed(did)
  const labels: AsterLabels | undefined = did ? getAsterLabels(did) : undefined
  return {
    served,
    lens: served && getThreadLensPreference(did),
    setLens: (on: boolean) => setThreadLensPreference(did, on),
    asterLabels: labels,
    aster: !!labels && getAsterPreference(did),
    setAster: (on: boolean) => setAsterPreference(did, on),
  }
}

/** Whether the post at `uri` should be read through the lens now (on, or a known lens-only anchor). */
export function lensWanted(did: string | undefined, uri: string): boolean {
  if (!LENS_ENABLED) return false
  lensTick()
  if (!did || isPrivatePostUri(uri)) return false
  return (isLensServed(did) && getThreadLensPreference(did)) || hasLensGap(did, uri)
}

export type LensAnswer<T> = T & {lensState?: LensState; lensKey?: QueryKey; queueId?: string}

/**
 * Read a thread through the lens, or undefined when the lens isn't
 * involved. `stock` is the ordinary read, used when prism can't answer
 * (the lens then marks the fallback as such).
 */
export async function readLensThread<T>(
  qc: QueryClient,
  did: string,
  uri: string,
  opts: {sort: string; view: 'tree' | 'linear'},
  stock: () => Promise<T>,
): Promise<LensAnswer<T> | undefined> {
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
  const key = lens.key
  if (!key) return undefined
  const run = await lens.run({queryKey: key, signal: new AbortController().signal}, undefined)
  const data = run.data ?? run.tag(await stock())
  qc.setQueryData(key, data)
  return selectHeld(qc, key, lens.select) as LensAnswer<T>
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

/** Call `fn` whenever the held answer under `key` changes. Returns the stop. */
export function watchLens(qc: QueryClient, key: QueryKey, fn: () => void): () => void {
  const id = hashKey(key)
  return qc.getQueryCache().subscribe((e) => {
    if (e.query.queryHash === id && e.type === 'updated') fn()
  })
}
