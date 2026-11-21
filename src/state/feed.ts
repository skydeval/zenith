import {createSignal} from 'solid-js'

import type {FeedItem} from '../types'

export type FeedPage = {feed: FeedItem[]; cursor?: string}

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

  async function more() {
    if (loading() || done()) return
    setLoading(true)
    setError(undefined)
    try {
      const page = await fetchPage(cursor)
      cursor = page.cursor
      /* Keep one row per post, plus repost rows, so pages that overlap don't duplicate. */
      const fresh = page.feed.filter((it) => {
        const key = `${it.post.uri}|${it.reason?.by?.did ?? ''}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      setItems((prev) => [...prev, ...fresh])
      if (!cursor || page.feed.length === 0) setDone(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function refresh() {
    cursor = undefined
    seen.clear()
    setDone(false)
    setItems([])
    await more()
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
    saveScroll(y: number) {
      scrollY = y
    },
    savedScroll: () => scrollY,
  }
}

export type Feed = ReturnType<typeof createFeed>
