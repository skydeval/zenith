import {createRoot, createSignal} from 'solid-js'

import type {Bridge} from '../horizon/bridge'
import {unreadCounts} from '../horizon/notifications'

/* The nav badge's count, public plus kryphocron-only, refreshed every minute and on return. */
const state = createRoot(() => {
  const [count, setCount] = createSignal(0)
  return {count, setCount}
})

export const unreadCount = state.count

/* Asked for from the bell: an open Notifications list brings in what's new at once, live or not. */
const [refreshAsked, setRefreshAsked] = createRoot(() => createSignal(0))
export const notificationsRefreshAsked = refreshAsked
export const askNotificationsRefresh = () => setRefreshAsked((n) => n + 1)

export async function refreshUnread(bridge: Bridge) {
  try {
    const c = await unreadCounts(bridge)
    state.setCount(c.public + c.kryphocron)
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
