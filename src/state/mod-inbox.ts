import {createRoot, createSignal} from 'solid-js'

import {type InboxUnread, inboxUnread, markInboxSeen} from '../horizon/mod-inbox'

/*
 * The moderation inbox's unread counts, for the shield's badge and the
 * inbox's tab dots: read at start, every two minutes, and on coming back.
 */
const state = createRoot(() => {
  const [unread, setUnread] = createSignal<InboxUnread>({reports: 0, subjects: 0, accountStatus: 0}, {
    equals: (a, b) => a.reports === b.reports && a.subjects === b.subjects && a.accountStatus === b.accountStatus,
  })
  return {unread, setUnread}
})

export const inboxUnreadCounts = state.unread
/** Everything unread in the inbox together. */
export const inboxUnreadTotal = () => {
  const u = state.unread()
  return u.reports + u.subjects + u.accountStatus
}

export async function refreshInboxUnread(): Promise<void> {
  state.setUnread(await inboxUnread().catch(() => state.unread()))
}

/** Mark a part of the inbox seen: its count clears at once, and at the services. */
export async function seeInbox(part: 'reports' | 'account'): Promise<void> {
  const u = state.unread()
  state.setUnread(part === 'reports' ? {...u, reports: 0} : {...u, subjects: 0, accountStatus: 0})
  await markInboxSeen(part === 'reports' ? ['reports'] : ['subjects', 'accountStatus'])
}

export function startInboxPolling(): () => void {
  void refreshInboxUnread()
  const timer = setInterval(() => void refreshInboxUnread(), 120_000)
  const onVisible = () => document.visibilityState === 'visible' && void refreshInboxUnread()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
