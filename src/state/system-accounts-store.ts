import {createRoot, createSignal} from 'solid-js'

import {subscribePrismFeatures} from '#/horizon/routing/features'
import {ACT_AS_CONTROLS, SYSTEM_ACCOUNTS} from '#/horizon/switches'
import {subscribeAnnouncer} from '#/horizon/system-accounts/announce'
import {getList, subscribeLists} from '#/horizon/system-accounts/list-store'
import {subscribeEntries} from '#/horizon/system-accounts/session-store'

/*
 * The light end of the system accounts: a version that changes whenever
 * the shared device stores do (their lists, each account's sign-in here, the
 * announcer, prism's features), so the views read them again, and
 * whether the current account has any system accounts to act as. Reads
 * only the cached list on this device; the rest of the system accounts'
 * code loads when it's used.
 */
const state = createRoot(() => {
  const [version, setVersion] = createSignal(0)
  return {version, bump: () => setVersion((n) => n + 1)}
})
for (const subscribe of [subscribeLists, subscribeEntries, subscribeAnnouncer, subscribePrismFeatures]) subscribe(state.bump)

/** Reactive. */
export const systemAccountsVersion = state.version
export const bumpSystemAccounts = state.bump

/** Whether `did` has system accounts to act as (leaving out `exclude`, a profile can't follow itself). Reactive. */
export function canActAsOthers(did: string | undefined, exclude?: string): boolean {
  state.version()
  if (!SYSTEM_ACCOUNTS || !ACT_AS_CONTROLS || !did) return false
  return (getList(did)?.accounts ?? []).some((a) => a.did !== exclude)
}

/*
 * "Manage system accounts…" (the composer's Posting as menu): your profile
 * opens with `?edit=system-accounts`, on Edit profile's Plurality tab, and
 * the section scrolls to and focuses its heading the next time it shows.
 */
let focusRequested = false
export const SYSTEM_ACCOUNTS_EDIT = 'system-accounts'
export function requestSystemAccountsFocus() {
  focusRequested = true
}
export function takeSystemAccountsFocus(): boolean {
  const was = focusRequested
  focusRequested = false
  return was
}
