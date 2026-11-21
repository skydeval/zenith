/*
 * Which notifications in a fresh first page are new since the list was
 * shown: those indexed after the newest one already there. A grouped row
 * that gained a like moves to the top with a later time, so it counts too.
 */
type Timed = {indexedAt: string}

export function newestTime(items: Timed[]): number {
  let max = 0
  for (const n of items) {
    const t = Date.parse(n.indexedAt)
    if (Number.isFinite(t) && t > max) max = t
  }
  return max
}

export function countNew(fresh: Timed[], shown: Timed[]): number {
  const since = newestTime(shown)
  return fresh.filter((n) => Date.parse(n.indexedAt) > since).length
}

/** Near enough the top that new rows can go in without moving what you're reading. */
export const AT_TOP_PX = 80
