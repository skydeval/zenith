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

export async function refreshUnread(bridge: Bridge) {
  try {
    const c = await unreadCounts(bridge)
    state.setCounts({public: c.public, kryphocron: c.kryphocron, hidden: c.hidden})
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
