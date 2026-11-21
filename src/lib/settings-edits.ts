import {toDatetimeString} from '@atproto/syntax'

import type {SavedFeed} from '../types'

/* Pure edits behind the settings pages, kept apart so they can be tested alone. */

type Sort = 'top' | 'oldest' | 'newest'

/** the shared normalizeSort: older values map onto the three it offers. */
export function normalizeSort(sort: string | undefined): Sort {
  if (sort === 'oldest' || sort === 'newest') return sort
  return 'top'
}

/** Move, pin, unpin or remove one feed in the account's list; pure, for tests. */
export function editSaved(list: SavedFeed[], id: string, op: 'up' | 'down' | 'pin' | 'unpin' | 'remove'): SavedFeed[] {
  const i = list.findIndex((s) => s.id === id)
  if (i < 0) return list
  const next = list.map((s) => ({...s}))
  const item = next[i]!
  if (op === 'remove') {
    next.splice(i, 1)
    return next
  }
  if (op === 'pin' || op === 'unpin') {
    item.pinned = op === 'pin'
    next.splice(i, 1)
    /* Newly pinned goes last among the pinned; unpinned goes first among the rest. */
    const lastPinned = next.reduce((at, s, k) => (s.pinned ? k : at), -1)
    next.splice(lastPinned + 1, 0, item)
    return next
  }
  /* Up and down move among the pinned only, as the tabs are. */
  const pinnedIdx = next.map((s, k) => (s.pinned ? k : -1)).filter((k) => k >= 0)
  const at = pinnedIdx.indexOf(i)
  const swapWith = op === 'up' ? pinnedIdx[at - 1] : pinnedIdx[at + 1]
  if (at < 0 || swapWith === undefined) return list
  next[i] = next[swapWith]!
  next[swapWith] = item
  return next
}

/* ---------- Muted words ---------- */

const DAY = 24 * 60 * 60 * 1000

export type Duration = 'forever' | '24_hours' | '7_days' | '30_days'
const DAYS: Record<Duration, number | undefined> = {forever: undefined, '24_hours': 1, '7_days': 7, '30_days': 30}

/** When a mute of this length ends, as the shared code computes it; undefined is forever. */
export function expiryFor(duration: Duration, now = Date.now()): string | undefined {
  const days = DAYS[duration]
  return days ? toDatetimeString(new Date(now + days * DAY)) : undefined
}
