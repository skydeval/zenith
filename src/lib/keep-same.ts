/*
 * Keeping a list steady when it's read again: whatever came back unchanged
 * is the very same object as before, so nothing on screen that shows it is
 * rebuilt. Only the parts that really changed are new.
 */
const plain = (v: unknown): v is Record<string, unknown> | unknown[] => {
  if (typeof v !== 'object' || v === null) return false
  const proto = Object.getPrototypeOf(v)
  return Array.isArray(v) || proto === Object.prototype || proto === null
}

/**
 * `next`, with every part equal to the same part of `prev` swapped for `prev`'s.
 * A part `whole` picks is never rebuilt: it is kept as sent (something known
 * by its identity, like a Thread Lens placeholder).
 */
export function share<T>(prev: unknown, next: T, whole?: (v: unknown) => boolean): T {
  if (Object.is(prev, next)) return next
  if (!plain(prev) || !plain(next) || Array.isArray(prev) !== Array.isArray(next)) return next
  if (whole?.(next) || whole?.(prev)) return next
  const p = prev as Record<string, unknown>
  const n = next as Record<string, unknown>
  const keys = Object.keys(n)
  let same = keys.length === Object.keys(p).length
  const out: Record<string, unknown> = Array.isArray(n) ? ([] as unknown as Record<string, unknown>) : {}
  for (const k of keys) {
    const v = share(p[k], n[k], whole)
    out[k] = v
    if (!Object.hasOwn(p, k) || v !== p[k]) same = false
  }
  return (same ? prev : out) as T
}

/** A fresh list against the shown one: each item shares with the shown item of the same key. */
export function shareList<T>(prev: readonly T[], next: readonly T[], keyOf: (t: T) => string, whole?: (v: unknown) => boolean): T[] {
  const old = new Map<string, T>()
  for (const t of prev) old.set(keyOf(t), t)
  return next.map((t) => {
    const was = old.get(keyOf(t))
    return was === undefined ? t : share(was, t, whole)
  })
}

/** Keys for a keyed list, made unique (a repeat gets `#2`, `#3`…), so each row has one. */
export function uniqueKeys<T>(list: readonly T[], keyOf: (t: T) => string): string[] {
  const seen = new Map<string, number>()
  return list.map((t) => {
    const k = keyOf(t)
    const n = (seen.get(k) ?? 0) + 1
    seen.set(k, n)
    return n === 1 ? k : `${k}#${n}`
  })
}
