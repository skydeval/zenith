/*
 * Umbrae v0.5.0 moved space addresses from `at://{did}/space/…` to
 * `at:space/{did}/…`. Horizon builds and parses only the new form, but an
 * answer can still carry the old one: a server not yet on v0.5.0, a record
 * value written before the change (its bytes are the author's and are
 * never rewritten), an old cursor. Every whole string in an answer that is
 * a valid old-form address is read as its new form here, as prism does on
 * its side (`space_uri.rs`). Strings that merely contain one are left
 * alone.
 */

import {isLegacySpaceUri, upgradeLegacy} from './rules/uri'

/** `value` with every whole-string old-form space address upgraded. */
export function upgradeAddresses<T>(value: T): T {
  return walk(value) as T
}

function walk(value: unknown): unknown {
  if (typeof value === 'string') {
    if (!isLegacySpaceUri(value)) return value
    return upgradeLegacy(value) ?? value
  }
  if (Array.isArray(value)) {
    let changed = false
    const out = value.map(item => {
      const next = walk(item)
      if (next !== item) changed = true
      return next
    })
    return changed ? out : value
  }
  if (value && typeof value === 'object') {
    // Only plain JSON objects; anything else (bytes, class instances) as is.
    const proto = Object.getPrototypeOf(value)
    if (proto !== Object.prototype && proto !== null) return value
    let changed = false
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      const next = walk(item)
      if (next !== item) changed = true
      out[key] = next
    }
    return changed ? out : value
  }
  return value
}
