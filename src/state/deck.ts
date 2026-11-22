import {createRoot, createSignal} from 'solid-js'

import {
  type BoxContent,
  clampWidth,
  COL,
  MENU,
  savedClosed,
  savedMenuWidth,
  closeBox,
  contentKey,
  fromSaved,
  indexOf,
  moveBox,
  openBox,
  openNext,
  placeBox,
  type Slot,
  toSaved,
  withPage,
} from '../lib/deck'

/*
 * The column deck for the signed-in account, kept in this browser (the
 * app's own storage, apart). Changes announce
 * themselves for screen readers.
 */
const key = (did: string) => `horizon-solid:deck:${did}`

const store = createRoot(() => {
  const [slots, setSlots] = createSignal<Slot[]>(fromSaved(undefined))
  const [announce, setAnnounce] = createSignal('')
  /** Which column should take focus and scroll into view next. */
  const [menuWidth, setMenuWidth] = createSignal(MENU.initial)
  const [closed, setClosed] = createSignal<string[]>([])
  const [focusId, setFocusId] = createSignal<{id: string; sel?: string}>()
  return {slots, setSlots, announce, setAnnounce, focusId, setFocusId, menuWidth, setMenuWidth, closed, setClosed}
})

let did: string | undefined

export const deckSlots = store.slots
export const deckAnnouncement = store.announce
export const deckFocusId = store.focusId
export const clearDeckFocus = () => store.setFocusId(undefined)

export function loadDeck(account: string) {
  did = account
  let saved: unknown
  try {
    const raw = localStorage.getItem(key(account))
    saved = raw ? JSON.parse(raw) : undefined
  } catch {
    saved = undefined
  }
  store.setSlots(fromSaved(saved))
  store.setMenuWidth(savedMenuWidth(saved))
  store.setClosed(savedClosed(saved))
}

/** The menu's drawers: open unless shut. */
export const drawerOpen = (name: string) => !store.closed().includes(name)
export function setDrawerOpen(name: string, open: boolean) {
  const rest = store.closed().filter((n) => n !== name)
  store.setClosed(open ? rest : [...rest, name])
  persist()
}

export const menuWidth = store.menuWidth

function commit(next: Slot[]) {
  store.setSlots(next)
  persist()
}

function persist() {
  if (!did) return
  try {
    localStorage.setItem(key(did), JSON.stringify(toSaved(store.slots(), store.menuWidth(), store.closed())))
  } catch {
    /* Storage full or blocked: the layout still works for this visit. */
  }
}

/* Widths change while dragging; they're kept once the drag or key press ends. */
let widthTimer: ReturnType<typeof setTimeout> | undefined
const persistSoon = () => {
  clearTimeout(widthTimer)
  widthTimer = setTimeout(persist, 250)
}

export function setMenuWidth(w: number) {
  store.setMenuWidth(clampWidth(w, MENU))
  persistSoon()
}

/** Kept on the box itself, so the column isn't re-created (and reloaded) when it changes. */
export function setBoxWidth(box: Slot, w: number) {
  if (box.kind === 'empty') return
  box.width = clampWidth(w, COL)
  persistSoon()
}

export function setBoxLive(box: Slot, live: boolean) {
  if (box.kind === 'empty') return
  if (live) box.live = true
  else delete box.live
  persist()
}

export const nameOf = (c: BoxContent | Slot, pageTitle = 'Page') =>
  c.kind === 'feed' || c.kind === 'list' ? c.name : c.kind === 'page' ? pageTitle : FIXED_NAMES[c.kind]

const FIXED_NAMES = {
  following: 'Following',
  notifications: 'Notifications',
  messages: 'Chats',
  search: 'Search',
  saved: 'Saved posts',
  post: 'Post',
  empty: 'Empty column',
} as const

/** Read out through the deck's live region. */
export const announceDeck = (text: string) => say(text)

const say = (text: string) => {
  /* Same words twice still announce: clear first. */
  store.setAnnounce('')
  queueMicrotask(() => store.setAnnounce(text))
}

export function isOpen(c: BoxContent) {
  return indexOf(store.slots(), c) >= 0
}

/** Open in the first empty column (or show it where it's already open). `sel`: what in it gets focus, rather than its title. */
export function openInDeck(c: BoxContent, sel?: string) {
  const r = openBox(store.slots(), c)
  const already = r.slots === store.slots()
  if (!already) commit(r.slots)
  store.setFocusId({id: r.slots[r.index]!.id, sel})
  say(already ? `${nameOf(c)} is open in column ${r.index + 2}` : `Opened ${nameOf(c)} in column ${r.index + 2}`)
}

/** A post opened from the column with this box id, in the column after it. */
export function openPostNext(fromId: string, uri: string) {
  const from = store.slots().findIndex((s) => s.id === fromId)
  if (from < 0) return
  const r = openNext(store.slots(), from, {kind: 'post', uri})
  if (r.slots !== store.slots()) commit(r.slots)
  store.setFocusId({id: r.slots[r.index]!.id})
  say(`Opened the post in column ${r.index + 2}`)
}

/** `sel`: the control inside the moved column to keep focus on (its Move buttons). */
export function moveInDeck(from: number, to: number, sel?: string) {
  const s = store.slots()
  const box = s[from]
  if (!box || box.kind === 'empty' || to < 0 || from === to) return
  commit(moveBox(s, from, to))
  store.setFocusId({id: box.id, sel})
  say(`Moved ${nameOf(box)} to column ${to + 2}`)
}

export function placeInDeck(c: BoxContent, to: number) {
  const r = placeBox(store.slots(), c, to)
  commit(r.slots)
  store.setFocusId({id: r.slots[to]!.id})
  say(r.replaced ? `${nameOf(c)} replaced ${nameOf(r.replaced)} in column ${to + 2}` : `Opened ${nameOf(c)} in column ${to + 2}`)
}

export function closeInDeck(i: number) {
  const box = store.slots()[i]
  if (!box || box.kind === 'empty') return
  const next = closeBox(store.slots(), i)
  commit(next)
  /* Focus goes to the column that moved into its place, else the one before it. */
  const land = [next[i], next[i - 1]].find((s) => s && s.kind !== 'empty')
  if (land) store.setFocusId({id: land.id})
  say(`Closed ${nameOf(box)}`)
}

/** The address's page has a column while it's away from Home. */
export function showPage(shown: boolean) {
  const before = store.slots()
  const next = withPage(before, shown)
  if (next === before) return
  /* The page isn't saved, but trimming empties is. */
  commit(next)
}

export const sameContent = (a: BoxContent, b: Slot) => b.kind !== 'empty' && contentKey(a) === contentKey(b)

/*
 * Dragging, with pointer events so a mouse, pen or finger all work. What's
 * held is a column (by its index) or a feed from the menu; `over` is the
 * column under the pointer.
 */
/*
 * What's being dragged: a column (`from`), or something from the menu to
 * open in one (`content`). A menu feed can also carry `reorder`: then
 * dropping it on another of the menu's feeds (`[data-reorder-id]`) puts it
 * before or after that one instead.
 */
export type Reorder = {id: string; drop: (targetId: string, after: boolean) => void}
export type Held = {from: number} | {content: BoxContent; reorder?: Reorder}
const drag = createRoot(() => {
  const [held, setHeld] = createSignal<{what: Held; label: string; x: number; y: number}>()
  const [over, setOver] = createSignal<number>()
  const [listOver, setListOver] = createSignal<{id: string; after: boolean}>()
  return {held, setHeld, over, setOver, listOver, setListOver}
})
export const dragHeld = drag.held
export const dragOver = drag.over

const THRESHOLD = 6
let suppressClick = false

/** True once after a drag ends, so the press that began it doesn't also click. */
export function consumeDragClick() {
  const s = suppressClick
  suppressClick = false
  return s
}

function slotAt(x: number, y: number): number | undefined {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-slot]')
  return el ? Number(el.dataset.slot) : undefined
}

/** Where in the menu's feed list a reordering drag is: on which feed, and its top or bottom half. */
function listSpotAt(x: number, y: number, self: string): {id: string; after: boolean} | undefined {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-reorder-id]')
  const id = el?.dataset.reorderId
  if (!el || !id || id === self) return undefined
  const r = el.getBoundingClientRect()
  return {id, after: y > r.top + r.height / 2}
}

/** The menu feed a reordering drag would drop next to, for its marker. */
export const reorderOver = () => drag.listOver()

/** Wire on a handle's pointerdown. Only primary-button presses, and only after a little movement. */
export function startDrag(e: PointerEvent, what: Held, label: string) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button:not([data-drag]), a:not([data-drag]), label, input, select, textarea')) return
  const handle = e.currentTarget as HTMLElement
  const sx = e.clientX
  const sy = e.clientY
  let active = false
  let raf = 0
  let lastX = sx
  /* The columns scroll on their own on wide screens; on a phone the whole row does. */
  const deck = [...document.querySelectorAll<HTMLElement>('.deck, .deck-row')].find((el) => el.scrollWidth > el.clientWidth)

  /* Near the deck's edges, scroll it so far columns can be reached. */
  const edgeScroll = () => {
    if (!deck || !active) return
    const r = deck.getBoundingClientRect()
    const edge = 64
    if (lastX > r.right - edge) deck.scrollLeft += 14
    else if (lastX < r.left + edge) deck.scrollLeft -= 14
    raf = requestAnimationFrame(edgeScroll)
  }

  const move = (ev: PointerEvent) => {
    lastX = ev.clientX
    if (!active) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return
      active = true
      try {
        handle.setPointerCapture(ev.pointerId)
      } catch {
        /* Pointer already gone. */
      }
      document.documentElement.classList.add('dragging')
      raf = requestAnimationFrame(edgeScroll)
    }
    ev.preventDefault()
    drag.setHeld({what, label, x: ev.clientX, y: ev.clientY})
    const spot = 'reorder' in what && what.reorder ? listSpotAt(ev.clientX, ev.clientY, what.reorder.id) : undefined
    drag.setListOver(spot)
    drag.setOver(spot ? undefined : slotAt(ev.clientX, ev.clientY))
  }
  const end = (drop: boolean) => (ev?: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', key)
    cancelAnimationFrame(raf)
    document.documentElement.classList.remove('dragging')
    const to = ev ? slotAt(ev.clientX, ev.clientY) : undefined
    const spot = drag.listOver()
    drag.setHeld(undefined)
    drag.setOver(undefined)
    drag.setListOver(undefined)
    if (!active) return
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    if (drop && spot && 'reorder' in what && what.reorder) return what.reorder.drop(spot.id, spot.after)
    if (!drop || to === undefined) return
    if ('from' in what) moveInDeck(what.from, to)
    else placeInDeck(what.content, to)
  }
  const up = end(true)
  const cancel = end(false)
  const key = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && active) {
      ev.preventDefault()
      cancel()
      say('Move cancelled')
    }
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', key)
}
