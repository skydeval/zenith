/*
 * Which notifications in a fresh first page are new since the list was
 * shown: those indexed after the newest one already there. A grouped row
 * that gained a like moves to the top with a later time, so it counts too.
 */
type Timed = {indexedAt: string}
type Item = Timed & {id: string}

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

/*
 * A fresh first page put on top of the shown list: the fresh rows, then
 * the shown ones older than all of them that aren't among them. If the
 * fresh page is wholly newer than everything shown, there may be a gap, so
 * it replaces the list instead (`replaced`: its cursor goes with it).
 */
export function mergeFresh<T extends Item>(fresh: T[], shown: T[]): {list: T[]; replaced: boolean} {
  if (!shown.length || !fresh.length) return {list: fresh.length ? fresh : shown, replaced: !shown.length}
  let oldest = Infinity
  for (const n of fresh) {
    const t = Date.parse(n.indexedAt)
    if (Number.isFinite(t) && t < oldest) oldest = t
  }
  if (oldest > newestTime(shown)) return {list: fresh, replaced: true}
  const ids = new Set(fresh.map((n) => n.id))
  const rest = shown.filter((n) => !ids.has(n.id) && Date.parse(n.indexedAt) < oldest)
  return {list: [...fresh, ...rest], replaced: false}
}
