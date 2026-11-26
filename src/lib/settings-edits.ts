import {toDatetimeString} from '@atproto/syntax'

import type {SavedFeed} from '../types'

/* Pure edits behind the settings pages, kept apart so they can be tested alone. */

type Sort = 'top' | 'oldest' | 'newest'

/** Thread sort: older values map onto the three on offer. */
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

/** When a mute of this length ends; undefined is forever. */
export function expiryFor(duration: Duration, now = Date.now()): string | undefined {
  const days = DAYS[duration]
  return days ? toDatetimeString(new Date(now + days * DAY)) : undefined
}

/* ---------- Who can reply ---------- */

/** One allow setting for who can reply (ThreadgateAllowUISetting). */
export type AllowSetting =
  | {type: 'everybody'}
  | {type: 'nobody'}
  | {type: 'mention'}
  | {type: 'following'}
  | {type: 'followers'}
  | {type: 'list'; list: string}

export type ReplyChoice = {mode: 'everybody' | 'nobody' | 'some'; some: string[]}

/** The form's choice: Anyone, Nobody, or a set of groups and lists ('list:<uri>'). */
export function replyChoice(allow: AllowSetting[]): ReplyChoice {
  if (!allow.length || allow.some((a) => a.type === 'everybody')) return {mode: 'everybody', some: []}
  if (allow.some((a) => a.type === 'nobody')) return {mode: 'nobody', some: []}
  return {mode: 'some', some: allow.map((a) => (a.type === 'list' ? `list:${a.list}` : a.type))}
}

/** Back to settings; ticking no groups at all means anyone. */
export function allowFrom(choice: ReplyChoice): AllowSetting[] {
  if (choice.mode === 'nobody') return [{type: 'nobody'}]
  if (choice.mode === 'everybody' || !choice.some.length) return [{type: 'everybody'}]
  return choice.some.map((v) =>
    v.startsWith('list:') ? {type: 'list', list: v.slice(5)} : ({type: v} as AllowSetting),
  )
}

/** Toggle one group or list in the "some" set; the result never mixes in Anyone or Nobody. */
export function toggleReplyGroup(choice: ReplyChoice, value: string, on: boolean): ReplyChoice {
  const base = choice.mode === 'some' ? choice.some : []
  const some = on ? [...new Set([...base, value])] : base.filter((v) => v !== value)
  return some.length ? {mode: 'some', some} : {mode: 'everybody', some: []}
}

/**
 * Umbrae: replies to an Umbrae post can be limited only to your Umbrae
 * lists, so any other list is left out. Leaving one out never opens the
 * replies: a choice of public lists alone becomes Nobody.
 */
export function keepListsWhere(choice: ReplyChoice, ok: (listUri: string) => boolean): ReplyChoice {
  if (choice.mode !== 'some') return choice
  const some = choice.some.filter((v) => !v.startsWith('list:') || ok(v.slice(5)))
  if (some.length === choice.some.length) return choice
  return some.length ? {mode: 'some', some} : {mode: 'nobody', some: []}
}

export const QUOTES_DISABLED = 'app.bsky.feed.postgate#disableRule'

/* ---------- Email codes ---------- */

const RESET_CODE = /^(?:[A-Z0-9]+|[A-Z0-9]{5}-[A-Z0-9]{5})$/i

/**
 * A code from an email, as it is sent: whitespace dropped,
 * then checkAndFormatResetCode (upper case, XXXXX-XXXXX for ten
 * characters), or the stripped code as typed if it isn't that shape.
 */
export function formatCode(raw: string): string {
  const stripped = raw.replace(/\s+/g, '')
  const fixed = stripped.toUpperCase()
  if (!RESET_CODE.test(fixed)) return stripped
  return fixed.length === 10 ? `${fixed.slice(0, 5)}-${fixed.slice(5)}` : fixed
}

/* ---------- Profile self-labels ---------- */

/**
 * Turn one of the account's own profile self-labels on or off, keeping the
 * rest of the record and any other self-labels. Used for the logged-out
 * opt-out and the automation label.
 */
export function withSelfLabel(existing: Record<string, unknown> | undefined, val: string, on: boolean): Record<string, unknown> {
  const rec = {...(existing ?? {})} as {labels?: {$type: string; values: Array<{val: string}>}}
  const labels =
    rec.labels?.$type === 'com.atproto.label.defs#selfLabels'
      ? {...rec.labels, values: rec.labels.values.filter((l) => l.val !== val)}
      : {$type: 'com.atproto.label.defs#selfLabels', values: [] as Array<{val: string}>}
  if (on) labels.values.push({val})
  if (labels.values.length) rec.labels = labels
  else delete rec.labels
  return rec as Record<string, unknown>
}

/* ---------- Profiles ---------- */

/**
 * The "Followed by" line: up to two names, then how many more. Shown
 * on others' profiles when some of your follows follow them.
 */
export function knownFollowersLine(p: {viewer?: unknown}): string | undefined {
  const kf = (p.viewer as {knownFollowers?: {count: number; followers: Array<{displayName?: string; handle: string}>}} | undefined)?.knownFollowers
  if (!kf || kf.count === 0 || !kf.followers.length) return undefined
  const names = kf.followers.slice(0, 2).map((f) => f.displayName || `@${f.handle}`)
  const others = kf.count - names.length
  if (others <= 0) return `Followed by ${names.join(' and ')}`
  return `Followed by ${names.join(', ')}, and ${others} ${others === 1 ? 'other' : 'others'}`
}

/*
 * A saved feed dragged onto another in the menu: it goes just before (or
 * after) it. Only within its own group, pinned or not; across groups
 * nothing changes, so a drag never pins or unpins by accident.
 */
export function moveSavedTo(list: SavedFeed[], id: string, targetId: string, after: boolean): SavedFeed[] {
  const from = list.findIndex((s) => s.id === id)
  const target = list.find((s) => s.id === targetId)
  if (from < 0 || !target || id === targetId || list[from]!.pinned !== target.pinned) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  const at = next.findIndex((s) => s.id === targetId) + (after ? 1 : 0)
  next.splice(at, 0, item!)
  return next.every((s, i) => s === list[i]) ? list : next
}

/** One step up or down within its own group, for the keyboard. */
export function stepSaved(list: SavedFeed[], id: string, by: -1 | 1): SavedFeed[] {
  const i = list.findIndex((s) => s.id === id)
  const item = list[i]
  if (!item) return list
  let j = i + by
  while (list[j] && list[j]!.pinned !== item.pinned) j += by
  const target = list[j]
  return target ? moveSavedTo(list, id, target.id, by > 0) : list
}
