/*
 * Steady fetching ahead: what's likely to be opened next (the thread of a
 * post that has sat in view a moment) is read quietly in the background, so
 * opening it shows it at once. A small queue, two at a time, nothing while
 * the tab is hidden, and nothing asked for twice within a minute (the reads
 * keep their own caches).
 */
const MAX_AT_ONCE = 2
const AGAIN_AFTER_MS = 60_000
/* How long a post has to stay in view before its thread is read. */
const DWELL_MS = 500

type Job = {key: string; run: () => Promise<unknown>}
const queue: Job[] = []
const asked = new Map<string, number>()
let active = 0

function pump() {
  while (active < MAX_AT_ONCE && queue.length && document.visibilityState === 'visible') {
    const job = queue.shift()!
    active++
    void job
      .run()
      .catch(() => asked.delete(job.key))
      .finally(() => {
        active--
        pump()
      })
  }
}
document.addEventListener('visibilitychange', pump)

/** Read ahead once (per minute) under `key`. Newest first: what just came into view matters most. */
export function prefetch(key: string, run: () => Promise<unknown>) {
  const at = asked.get(key)
  if (at && Date.now() - at < AGAIN_AFTER_MS) return
  asked.set(key, Date.now())
  queue.unshift({key, run})
  /* A long fling past many posts: only the latest few are kept. */
  if (queue.length > 12) queue.length = 12
  pump()
}

/*
 * One observer for every post on screen (in any column): a post that stays
 * in view for a moment calls its `onDwell`.
 */
const dwellers = new WeakMap<Element, {onDwell: () => void; timer?: ReturnType<typeof setTimeout>}>()
const observer =
  typeof IntersectionObserver === 'undefined'
    ? undefined
    : new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            const d = dwellers.get(e.target)
            if (!d) continue
            if (e.isIntersecting) d.timer ??= setTimeout(() => d.onDwell(), DWELL_MS)
            else if (d.timer) {
              clearTimeout(d.timer)
              d.timer = undefined
            }
          }
        },
        {threshold: 0.4},
      )

/** Watch `el`; returns the cleanup. */
export function whenDwelling(el: Element, onDwell: () => void): () => void {
  if (!observer) return () => {}
  dwellers.set(el, {onDwell})
  observer.observe(el)
  return () => {
    const d = dwellers.get(el)
    if (d?.timer) clearTimeout(d.timer)
    dwellers.delete(el)
    observer.unobserve(el)
  }
}
