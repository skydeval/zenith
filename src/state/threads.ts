import type {Api} from '../api'
import type {ThreadNode} from '../types'

/*
 * Threads are fetched ahead of the tap: hovering, focusing or pressing a post
 * starts the request, so the thread is usually ready when it opens. Entries
 * live for a short while; a fresh open after that refetches.
 */
const FRESH_MS = 60_000

type Entry = {at: number; promise: Promise<ThreadNode>}
const cache = new Map<string, Entry>()

export function loadThread(api: Api, uri: string): Promise<ThreadNode> {
  const hit = cache.get(uri)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise
  const promise = api.thread(uri).then((r) => r.thread)
  promise.catch(() => cache.delete(uri))
  cache.set(uri, {at: Date.now(), promise})
  return promise
}

/** Drop a cached thread, so its next open reads the server again. */
export function forgetThread(uri: string) {
  cache.delete(uri)
}

export function prewarmThread(api: Api, uri: string) {
  void loadThread(api, uri).catch(() => {})
}
