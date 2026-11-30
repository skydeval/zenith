import {createRoot, createSignal} from 'solid-js'

import type {Bridge} from '../horizon/bridge'
import {unreadCounts} from '../horizon/notifications'

/* The nav badge's count, public plus kryphocron-only plus hidden (Umbrae), refreshed every minute and on return. */
const state = createRoot(() => {
  const [counts, setCounts] = createSignal<{public: number; kryphocron: number; hidden: number; hiddenAtLeast?: boolean}>(
    {public: 0, kryphocron: 0, hidden: 0},
    {equals: (a, b) => a.public === b.public && a.kryphocron === b.kryphocron && a.hidden === b.hidden && !!a.hiddenAtLeast === !!b.hiddenAtLeast},
  )
  return {counts, setCounts}
})

/*
 * A live Notifications column on screen takes in its side's notifications as
 * they come, so the bell leaves that side out: it never lights for what the
 * column is about to show. Counted per side, since several columns may watch.
 */
const watch = createRoot(() => {
  const [watched, setWatched] = createSignal<Record<Kind, number>>({public: 0, kryphocron: 0, hidden: 0})
  return {watched, setWatched}
})

/** While on, the bell leaves out `kind`. Returns the function that stops it. */
export function watchUnread(kind: Kind): () => void {
  watch.setWatched((w) => ({...w, [kind]: w[kind] + 1}))
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    watch.setWatched((w) => ({...w, [kind]: Math.max(0, w[kind] - 1)}))
  }
}

/** The bell's count: every side not watched by a live column on screen. */
export const unreadCount = () => {
  const c = state.counts()
  const w = watch.watched()
  return (w.public ? 0 : c.public) + (w.kryphocron ? 0 : c.kryphocron) + (w.hidden ? 0 : c.hidden)
}
/** Whether the bell's count is only a floor (a count it's part of was capped). */
export const unreadAtLeast = () => !watch.watched().hidden && !!state.counts().hiddenAtLeast

/** The bell's number as shown: up to 999, with "+" past that or when it's a floor. */
export function unreadLabel(n: number, atLeast = false): string {
  return n > 999 ? '999+' : atLeast ? `${n}+` : String(n)
}

/** Every side's unread together, watched or not: what tells a live column to look. */
export const totalUnread = () => state.counts().public + state.counts().kryphocron + state.counts().hidden
/** Each side's unread, for the dots on Notifications' Public, Kryphocron and Hidden tabs. */
export const unreadByKind = state.counts

/* Asked for from the bell: an open Notifications list brings in what's new at once, live or not. */
const [refreshAsked, setRefreshAsked] = createRoot(() => createSignal(0))
export const notificationsRefreshAsked = refreshAsked
export const askNotificationsRefresh = () => setRefreshAsked((n) => n + 1)

/*
 * Just after a side is marked seen, its server can still answer with the old
 * count for a few seconds. So marking seen clears that side at once, and for
 * SEEN_SETTLE_MS a refresh keeps it clear; one more refresh follows the wait.
 */
const SEEN_SETTLE_MS = 20_000
const settleUntil: Record<Kind, number> = {public: 0, kryphocron: 0, hidden: 0}
type Kind = 'public' | 'kryphocron' | 'hidden'

export function clearUnread(bridge: Bridge, kind: Kind) {
  settleUntil[kind] = Date.now() + SEEN_SETTLE_MS
  state.setCounts({...state.counts(), [kind]: 0, ...(kind === 'hidden' ? {hiddenAtLeast: false} : {})})
  setTimeout(() => void refreshUnread(bridge), SEEN_SETTLE_MS + 500)
}

export async function refreshUnread(bridge: Bridge) {
  try {
    const c = await unreadCounts(bridge)
    const now = Date.now()
    const prev = state.counts()
    state.setCounts({
      public: now < settleUntil.public ? prev.public : c.public,
      kryphocron: now < settleUntil.kryphocron ? prev.kryphocron : c.kryphocron,
      hidden: now < settleUntil.hidden ? prev.hidden : c.hidden,
      hiddenAtLeast: now < settleUntil.hidden ? prev.hiddenAtLeast : c.hiddenAtLeast,
    })
  } catch {
    /* Keep the last count. */
  }
}

export function startUnreadPolling(bridge: Bridge): () => void {
  void refreshUnread(bridge)
  const timer = setInterval(() => void refreshUnread(bridge), 60_000)
  const onVisible = () => document.visibilityState === 'visible' && void refreshUnread(bridge)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
