import {createRoot, createSignal} from 'solid-js'

import type {Bridge} from '../horizon/bridge'
import {unreadCounts} from '../horizon/notifications'

/* The nav badge's count, public plus kryphocron-only plus hidden (Umbrae), refreshed every minute and on return. */
const state = createRoot(() => {
  const [counts, setCounts] = createSignal(
    {public: 0, kryphocron: 0, hidden: 0},
    {equals: (a, b) => a.public === b.public && a.kryphocron === b.kryphocron && a.hidden === b.hidden},
  )
  return {counts, setCounts}
})

export const unreadCount = () => state.counts().public + state.counts().kryphocron + state.counts().hidden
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
  state.setCounts({...state.counts(), [kind]: 0})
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
