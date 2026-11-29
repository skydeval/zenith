/*
 * The column deck's layout, as plain data so it can be tested: a row of
 * slots after the fixed menu column, each holding one box or nothing. With
 * nothing open there are two empty columns; once something is, one empty
 * column at the end, so there's always somewhere to
 * open or drop the next thing and no wall of blank columns.
 */
export type Engagement = 'liked-by' | 'reposted-by' | 'quotes'
export const ENGAGEMENTS: readonly Engagement[] = ['liked-by', 'reposted-by', 'quotes']

export type BoxContent =
  | {kind: 'following'}
  | {kind: 'notifications'}
  | {kind: 'messages'}
  | {kind: 'search'}
  | {kind: 'saved'}
  /** Zenith Amp's playlists, taken out of the top bar's player into a column of their own. */
  | {kind: 'playlists'}
  /** Zenith Amp's video, in a column of its own: it plays on while the column is scrolled out of sight. */
  | {kind: 'video'}
  /** One post's thread, opened from another column (`from`: that column's box id). */
  | {kind: 'post'; uri: string; from?: string}
  /** Who liked or reposted a post, or its quotes, opened beside the column it was asked from. */
  | {kind: 'engagement'; of: Engagement; uri: string; from?: string}
  | {kind: 'feed' | 'list'; uri: string; name: string}
  /** Whatever page the address shows (a thread, a profile, settings…). */
  | {kind: 'page'}
  /** Posts being written (each its own editor, one under another); there can be several of these columns. Not kept. */
  | {kind: 'compose'; key: string}
  /** Any other page of the app, by its address (settings, a profile, a hashtag…), in a column of its own. */
  | {kind: 'route'; path: string; from?: string}

/** `width`: the column's own width in pixels, once resized. `live`: a notifications column shows new ones as they come. */
/** `pinned`: stays where it is; it isn't moved, swapped or closed until unpinned. */
export type Box = BoxContent & {id: string; width?: number; live?: boolean; pinned?: boolean}
type Kept = {width?: number; live?: boolean; pinned?: boolean}
const isPinned = (s: Slot | undefined) => !!s && s.kind !== 'empty' && !!s.pinned
export type Empty = {kind: 'empty'; id: string}
export type Slot = Box | Empty

/** Empty columns when nothing is open. */
export const EMPTY_DECK_SLOTS = 2

/* Widths in pixels. A column is never so narrow that posts need a sideways scroll. */
export const COL = {min: 440, initial: 470, max: 960}
export const MENU = {min: 200, initial: 250, max: 420}
export const clampWidth = (w: unknown, r: {min: number; initial: number; max: number}) =>
  typeof w === 'number' && Number.isFinite(w) ? Math.round(Math.min(r.max, Math.max(r.min, w))) : r.initial

let n = 0
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(n++).toString(36)}`
export const empty = (): Empty => ({kind: 'empty', id: newId('empty')})
export const makeBox = (c: BoxContent): Box => ({...c, id: newId('box')})

/** Two boxes showing the same thing: one feed is never open twice. */
export function contentKey(c: BoxContent | Slot): string {
  if (c.kind === 'feed' || c.kind === 'list' || c.kind === 'post') return `${c.kind}|${c.uri}`
  if (c.kind === 'engagement') return `${c.kind}|${c.of}|${c.uri}`
  if (c.kind === 'route') return `${c.kind}|${c.path}`
  if (c.kind === 'compose') return `${c.kind}|${c.key}`
  return c.kind
}

/*
 * One empty column at the end (two when nothing's open). Gaps between
 * columns close up, except to the left of a pinned column, which never
 * moves. Existing empties are reused so their columns aren't re-created.
 */
export function normalize(slots: Slot[]): Slot[] {
  let lastPinned = -1
  slots.forEach((s, i) => isPinned(s) && (lastPinned = i))
  const out = slots.filter((s, i) => s.kind !== 'empty' || i < lastPinned)
  const want = out.some((s) => s.kind !== 'empty') ? out.length + 1 : EMPTY_DECK_SLOTS
  const spare = slots.filter((s) => s.kind === 'empty' && !out.includes(s))
  while (out.length < want) out.push(spare.shift() ?? empty())
  return out
}

export function indexOf(slots: Slot[], c: BoxContent): number {
  const k = contentKey(c)
  return slots.findIndex((s) => s.kind !== 'empty' && contentKey(s) === k)
}

/*
 * System boxes (the page the address shows: feeds, lists, moderation,
 * settings, a profile; and Saved posts) open at the left end, after any
 * system boxes already there, so they line up left to right ahead of your
 * own columns, which move along to make room.
 */
export const isSystem = (c: BoxContent | Slot) => c.kind === 'page' || c.kind === 'saved' || (c.kind === 'route' && !c.from)

/** Open in the first empty slot (a system box: at the left end). Already open: nothing moves. Returns the new slots and where it is. */
export function openBox(slots: Slot[], c: BoxContent): {slots: Slot[]; index: number} {
  const at = indexOf(slots, c)
  if (at >= 0) return {slots, index: at}
  if (isSystem(c)) {
    let index = 0
    while (slots[index] && isSystem(slots[index]!)) index++
    const next = [...slots]
    next.splice(index, 0, makeBox(c))
    return {slots: normalize(next), index}
  }
  const free = slots.findIndex((s) => s.kind === 'empty')
  const next = [...slots]
  const index = free >= 0 ? free : next.length
  next[index] = makeBox(c)
  return {slots: normalize(next), index}
}

/*
 * "Close columns to the left", "to the right" or "Close other columns" of
 * column `i`: every column on that side (or every other one) goes, except
 * pinned ones, and what's left closes up to the left.
 */
export function closeSide(slots: Slot[], i: number, side: 'left' | 'right' | 'others'): Slot[] {
  const next = slots.filter((s, k) => (side === 'left' ? k >= i : side === 'right' ? k <= i : k === i) || isPinned(s))
  return next.length === slots.length ? slots : normalize(next)
}

/** A box dragged onto another slot: the two swap places (an empty slot just takes it). */
export function moveBox(slots: Slot[], from: number, to: number): Slot[] {
  if (from === to || !slots[from] || to < 0 || isPinned(slots[from]) || isPinned(slots[to])) return slots
  const next = [...slots]
  while (next.length <= to) next.push(empty())
  ;[next[from], next[to]] = [next[to]!, next[from]!]
  return normalize(next)
}

/*
 * A feed dragged from the menu onto a slot: it goes in there, and whatever
 * was there moves along to the right (nothing is replaced). If it's already
 * open elsewhere, that box moves there instead (swapping), so nothing doubles.
 */
export function placeBox(slots: Slot[], c: BoxContent, to: number): {slots: Slot[]; replaced?: Box} {
  const at = indexOf(slots, c)
  if (at >= 0) return {slots: moveBox(slots, at, to)}
  const next = [...slots]
  while (next.length < to) next.push(empty())
  if (next[to]?.kind === 'empty' || to >= next.length) next[to] = makeBox(c)
  else next.splice(to, 0, makeBox(c))
  return {slots: normalize(next)}
}

/*
 * Something opened from a column (a post from Notifications, who liked a
 * post, a page) gets a new column of its own right after that column; the
 * columns after it move along. Nothing already open is ever replaced. If
 * it's already open somewhere, that column is shown instead.
 */
export function openNext(slots: Slot[], from: number, c: Extract<BoxContent, {kind: 'post' | 'engagement' | 'route'}>): {slots: Slot[]; index: number} {
  const at = indexOf(slots, c)
  if (at >= 0) return {slots, index: at}
  const source = slots[from]
  const box = makeBox({...c, from: source?.id})
  const to = from + 1
  const next = [...slots]
  if (next[to]?.kind === 'empty') next[to] = box
  else next.splice(to, 0, box)
  return {slots: normalize(next), index: to}
}

export function closeBox(slots: Slot[], i: number): Slot[] {
  if (!slots[i] || slots[i]!.kind === 'empty' || isPinned(slots[i])) return slots
  const next = [...slots]
  next.splice(i, 1)
  return normalize(next)
}

/** What's saved: the boxes in their places, without the page (which follows the address). */
/** `closed`: the menu's drawers that are shut. */
export type SavedDeck = {v: 1; slots: ((BoxContent & Kept) | null)[]; menu?: number; closed?: string[]}

export function toSaved(slots: Slot[], menu?: number, closed?: string[]): SavedDeck {
  return {
    v: 1,
    ...(menu === undefined ? {} : {menu}),
    ...(closed?.length ? {closed} : {}),
    /* The page follows the address, so it's left out, and nothing moves up into a gap for it. */
    slots: slots
      .filter((s) => s.kind !== 'page' && s.kind !== 'compose')
      .map((s) => {
        if (s.kind === 'empty') return null
        const {id: _id, ...content} = s
        return content
      }),
  }
}

export const DEFAULT_DECK: SavedDeck = {v: 1, slots: [{kind: 'following'}]}

/** `fallback`: the deck to start with when nothing's saved (signed out, it's Discover). */
export function fromSaved(saved: unknown, fallback: SavedDeck = DEFAULT_DECK): Slot[] {
  const d = saved as Partial<SavedDeck> | null
  const raw = d && d.v === 1 && Array.isArray(d.slots) ? d.slots : fallback.slots
  const seen = new Set<string>()
  const slots = raw.map((c): Slot => {
    const ok =
      c &&
      (c.kind === 'following' ||
        c.kind === 'notifications' ||
        c.kind === 'messages' ||
        c.kind === 'search' ||
        c.kind === 'saved' ||
        c.kind === 'playlists' ||
        c.kind === 'video' ||
        (c.kind === 'post' && typeof c.uri === 'string' && c.uri.startsWith('at://')) ||
        (c.kind === 'engagement' && ENGAGEMENTS.includes(c.of) && typeof c.uri === 'string' && c.uri.startsWith('at://')) ||
        (c.kind === 'route' && typeof c.path === 'string' && c.path.startsWith('/') && !c.path.startsWith('//')) ||
        ((c.kind === 'feed' || c.kind === 'list') && typeof c.uri === 'string' && c.uri.startsWith('at://') && typeof c.name === 'string'))
    if (!ok || seen.has(contentKey(c))) return empty()
    seen.add(contentKey(c))
    const {width, live, pinned, ...content} = c as BoxContent & Kept
    const box = makeBox(content as BoxContent)
    if (width !== undefined) box.width = clampWidth(width, COL)
    if (live === true) box.live = true
    if (pinned === true) box.pinned = true
    return box
  })
  return normalize(slots)
}

export const savedClosed = (saved: unknown): string[] => {
  const c = (saved as Partial<SavedDeck> | null)?.closed
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === 'string') : []
}

export const savedMenuWidth = (saved: unknown) => clampWidth((saved as Partial<SavedDeck> | null)?.menu, MENU)

/** Where the address's page goes: where it already is, else the first empty slot. */
export function withPage(slots: Slot[], shown: boolean): Slot[] {
  const at = slots.findIndex((s) => s.kind === 'page')
  if (shown) return at >= 0 ? slots : openBox(slots, {kind: 'page'}).slots
  return at >= 0 ? closeBox(slots, at) : slots
}

/*
 * Where a row being dragged in a list would land: its new index, from the
 * rows' midpoints as they were when the drag began (so the rows sliding
 * aside don't change the answer under the pointer). `groups` keeps it
 * among the rows of its own group, which sit together.
 */
export function reorderTarget(mids: number[], groups: unknown[], from: number, y: number): number {
  const own = mids.map((_, i) => i).filter((i) => groups[i] === groups[from])
  const before = own.filter((i) => i !== from && mids[i]! < y).length
  return own[0]! + before
}

/** How far a row shifts while another moves from `from` to `to`, in rows: -1, 0 or 1 (the moving row itself: to - from). */
export function reorderShift(i: number, from: number, to: number): number {
  if (i === from) return to - from
  if (from < to && i > from && i <= to) return -1
  if (to < from && i >= to && i < from) return 1
  return 0
}

/*
 * The compose column for a new compose. A reply or quote (`fromId`, the
 * column it came from) gets a column all to its own right after that
 * column; nothing else moves for it. A new post goes in the new-posts
 * column at the very start, stacking under any new posts already there, or
 * a new one is made there.
 */
export function composeSlot(slots: Slot[], fromId: string | undefined): {slots: Slot[]; index: number; id: string} {
  const f = fromId ? slots.findIndex((s) => s.id === fromId) : -1
  if (f >= 0) return insertCompose(slots, f + 1, 'reply')
  const first = slots[0]
  if (first?.kind === 'compose' && first.key.startsWith('new')) return {slots, index: 0, id: first.id}
  return insertCompose(slots, 0, 'new')
}

let composeKeys = 0
/** A new compose column at `at` (into an empty slot there, else moving the rest along). */
/** A new box with `c` at slot `at` (into an empty slot there, else pushing the rest right). */
export function insertBox(slots: Slot[], at: number, c: BoxContent): {slots: Slot[]; index: number; id: string} {
  const box = makeBox(c)
  const next = [...slots]
  while (next.length < at) next.push(empty())
  if (next[at]?.kind === 'empty') next[at] = box
  else next.splice(at, 0, box)
  return {slots: normalize(next), index: at, id: box.id}
}

export function insertCompose(slots: Slot[], at: number, kind: 'new' | 'reply' | 'moved' = 'moved'): {slots: Slot[]; index: number; id: string} {
  const box = makeBox({kind: 'compose', key: `${kind}${++composeKeys}`})
  const next = [...slots]
  while (next.length < at) next.push(empty())
  if (next[at]?.kind === 'empty') next[at] = box
  else next.splice(at, 0, box)
  return {slots: normalize(next), index: at, id: box.id}
}

/* When a box was opened, from its id (`box-<time>-<count>`, both base 36). */
function openedAt(id: string): [number, number] {
  const m = /^[a-z]+-([0-9a-z]+)-([0-9a-z]+)$/.exec(id)
  return m ? [parseInt(m[1]!, 36), parseInt(m[2]!, 36)] : [Infinity, Infinity]
}

/** Home's column: the feed open the longest (Following, Discover, any feed or list), if one is open. */
export function homeColumn(slots: Slot[]): Box | undefined {
  let best: Box | undefined
  let bestAt: [number, number] = [Infinity, Infinity]
  for (const s of slots) {
    if (s.kind !== 'following' && s.kind !== 'feed' && s.kind !== 'list') continue
    const at = openedAt(s.id)
    if (at[0] < bestAt[0] || (at[0] === bestAt[0] && at[1] < bestAt[1])) (best = s), (bestAt = at)
  }
  return best
}
