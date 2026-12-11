import {createEffect, createRoot, createSignal, on} from 'solid-js'

import {type InboxUnread, inboxUnread, markInboxSeen, umbraeReportStates} from '../horizon/mod-inbox'
import {answeredSince} from '../lib/inbox-answered'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {umbraeReadable} from '../horizon/umbrae'

/*
 * The moderation inbox's unread counts, for the shield's badge and the
 * inbox's tab dots: read at start, every two minutes, and on coming back.
 * `umbrae` is Umbrae reports a moderator changed since you last opened your
 * reports, counted here (the service keeps no count for them).
 */
export type InboxCounts = InboxUnread & {umbrae: number}

const NONE: InboxCounts = {reports: 0, subjects: 0, accountStatus: 0, umbrae: 0}

const state = createRoot(() => {
  const [unread, setUnread] = createSignal<InboxCounts>(NONE, {
    equals: (a, b) => a.reports === b.reports && a.subjects === b.subjects && a.accountStatus === b.accountStatus && a.umbrae === b.umbrae,
  })
  return {unread, setUnread}
})

export const inboxUnreadCounts = state.unread
/** Everything unread in the inbox together. */
export const inboxUnreadTotal = () => {
  const u = state.unread()
  return u.reports + u.subjects + u.accountStatus + u.umbrae
}

/*
 * Each Umbrae report's state when this account last opened its reports, on
 * this device. With none kept yet, every closed report counts once.
 */
const seenKey = () => {
  const did = getCurrentClients()?.did
  return did ? `zenith:inbox-umbrae-seen:${did}` : undefined
}
function umbraeSeen(): Record<string, string> {
  const key = seenKey()
  try {
    const parsed = key ? (JSON.parse(localStorage.getItem(key) ?? '{}') as unknown) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}
function setUmbraeSeen(states: Record<string, string>) {
  const key = seenKey()
  try {
    if (key) localStorage.setItem(key, JSON.stringify(states))
  } catch {
    /* Storage blocked: the count comes back next time. */
  }
}

/* Bumped each time the reports are seen, so a read already under way doesn't bring the count back. */
let seenGen = 0

export async function refreshInboxUnread(): Promise<void> {
  const gen = seenGen
  const [services, states] = await Promise.all([
    inboxUnread().catch((): InboxUnread => state.unread()),
    umbraeReadable() ? umbraeReportStates() : Promise.resolve(undefined),
  ])
  const umbrae = gen !== seenGen ? 0 : states ? answeredSince(states, umbraeSeen()) : state.unread().umbrae
  state.setUnread({reports: services.reports, subjects: services.subjects, accountStatus: services.accountStatus, umbrae})
}

/** Mark a part of the inbox seen: its count clears at once, and at the services. */
export async function seeInbox(part: 'reports' | 'account'): Promise<void> {
  const u = state.unread()
  if (part === 'reports') seenGen++
  state.setUnread(part === 'reports' ? {...u, reports: 0, umbrae: 0} : {...u, subjects: 0, accountStatus: 0})
  if (part === 'reports' && umbraeReadable()) {
    /* Seen as they are now (the reports already seen stay, so one missing from this read isn't counted again). */
    void umbraeReportStates().then((states) => states && setUmbraeSeen({...umbraeSeen(), ...states}))
  }
  await markInboxSeen(part === 'reports' ? ['reports'] : ['subjects', 'accountStatus'])
}

/* Called from the shell, so the effect lives as long as it does. */
export function startInboxPolling(): () => void {
  void refreshInboxUnread()
  /*
   * Umbrae is known a moment after start: count its reports then, not two
   * minutes on, and once more shortly after (the very first read can come
   * back empty while the service is still checking membership).
   */
  let again: ReturnType<typeof setTimeout> | undefined
  createEffect(on(umbraeReadable, (readable) => {
    if (!readable) return
    void refreshInboxUnread()
    clearTimeout(again)
    again = setTimeout(() => void refreshInboxUnread(), 20_000)
  }, {defer: true}))
  const timer = setInterval(() => void refreshInboxUnread(), 120_000)
  const onVisible = () => document.visibilityState === 'visible' && void refreshInboxUnread()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    clearInterval(timer)
    clearTimeout(again)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
