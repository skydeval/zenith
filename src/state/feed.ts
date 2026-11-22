import {createSignal} from 'solid-js'

import type {FeedItem} from '../types'

/** `fetched` is how many items the server sent, when some were filtered out before this. */
export type FeedPage = {feed: FeedItem[]; cursor?: string; fetched?: number}

const MIN_ITEMS_PER_LOAD = 8
const MAX_PAGES_PER_LOAD = 4

/**
 * A paged feed that survives leaving its screen, so coming back from a thread
 * shows the same posts at the same scroll position without refetching.
 */
export function createFeed(fetchPage: (cursor?: string) => Promise<FeedPage>) {
  const [items, setItems] = createSignal<FeedItem[]>([])
  const [loading, setLoading] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [done, setDone] = createSignal(false)
  let cursor: string | undefined
  let started = false
  let scrollY = 0
  const seen = new Set<string>()
  /* Goes up with each refresh: a page still loading from before it is dropped when it arrives. */
  let gen = 0

  async function more() {
    if (loading() || done()) return
    const g = gen
    setLoading(true)
    setError(undefined)
    try {
      /*
       * A filtered page can come back nearly empty, and the scroll sentinel
       * then stays in view without firing again, so fetch a few more pages
       * until there's enough to show.
       */
      let added = 0
      for (let tries = 0; tries < MAX_PAGES_PER_LOAD && added < MIN_ITEMS_PER_LOAD && !done(); tries++) {
        const page = await fetchPage(cursor)
        if (g !== gen) return
        cursor = page.cursor
        /* Keep one row per post, plus repost rows, so pages that overlap don't duplicate. */
        const fresh = page.feed.filter((it) => {
          const key = `${it.post.uri}|${it.reason?.by?.did ?? ''}`
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        added += fresh.length
        setItems((prev) => [...prev, ...fresh])
        if (!cursor || (page.fetched ?? page.feed.length) === 0) setDone(true)
      }
    } catch (e) {
      if (g === gen) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (g === gen) setLoading(false)
    }
  }

  /*
   * Read again from the top. The newest page is fetched first and only then
   * replaces what's shown, so the list never goes blank while it loads.
   */
  async function refresh() {
    const g = ++gen
    setLoading(true)
    setError(undefined)
    try {
      const page = await fetchPage(undefined)
      if (g !== gen) return
      cursor = page.cursor
      seen.clear()
      const fresh = page.feed.filter((it) => {
        const key = `${it.post.uri}|${it.reason?.by?.did ?? ''}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      setItems(fresh)
      setDone(!cursor || (page.fetched ?? page.feed.length) === 0)
    } catch (e) {
      if (g === gen) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (g === gen) setLoading(false)
    }
    if (g === gen && !done() && items().length < MIN_ITEMS_PER_LOAD) await more()
  }

  return {
    items,
    loading,
    error,
    done,
    more,
    refresh,
    start() {
      if (started) return
      started = true
      void more()
    },
    /** Read again from the top, if it has been shown at all. */
    reload() {
      if (started) void refresh()
    },
    saveScroll(y: number) {
      scrollY = y
    },
    savedScroll: () => scrollY,
  }
}

export type Feed = ReturnType<typeof createFeed>
