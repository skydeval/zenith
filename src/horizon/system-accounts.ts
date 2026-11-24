import {type Client} from '@atproto/lex'

import {setPostingNotifier} from '#/horizon/posting-as/notify'
import {subscribeRegistration} from '#/horizon/system-accounts/register'
import {startSystemAccounts} from '#/horizon/system-accounts/runtime'
import {readList} from '#/horizon/system-accounts/sync'
import {resolvePdsForIdentifier} from '#/state/queries/pds-detection'

import {knownAccounts, notePdsUrl} from '../auth'
import {showMessage} from '../state/interactions'
import {bumpSystemAccounts, systemAccountsVersion} from '../state/system-accounts-store'

/*
 * System accounts in Zenith: the shared modules
 * (`#/horizon/system-accounts/*`, `#/horizon/posting-as/*`) run as they do
 * there; this is what the shared session provider and SystemAccountsHost do
 * around them:
 *
 * - the runtime reads the switcher (here, the switcher's accounts,
 *   each an OAuth sign-in) so its sweep never signs out one of them, and
 *   marks a linked account whose sign-in died "Sign in again";
 * - the current account's list is read from prism in the background on
 *   start (and the section reads it again when opened).
 *
 * the shared stores change in place; `systemAccountsVersion`
 * (state/system-accounts-store.ts) bumps with every change, so the views
 * read them again.
 */

/* The registration changes too (the section's dialogs read it). */
subscribeRegistration(bumpSystemAccounts)
/* Posting as's notices ("That account isn't signed in on this device") show in the app's message area. */
setPostingNotifier(showMessage)
export {bumpSystemAccounts, systemAccountsVersion}

/**
 * Every account in the app's switcher, in the shape the shared runtime reads.
 * All of them, server known or not: the sweep must see every switcher
 * account, so it never revokes a sign-in one of them shares with a linked
 * account. (Routing reads the persisted stand-in, which lists only those
 * whose server is known.)
 */
function switcherAccounts() {
  return knownAccounts().map((a) => ({did: a.did, handle: a.handle ?? a.did, service: a.pdsUrl ?? '', pdsUrl: a.pdsUrl, isOauthSession: true}))
}

export function runSystemAccounts(current: {did: string; pdsUrl?: string; pdsClient: Client}): () => void {
  if (current.pdsUrl) notePdsUrl(current.did, current.pdsUrl)

  let accounts = switcherAccounts()
  const listeners = new Set<() => void>()
  const refresh = () => {
    accounts = switcherAccounts()
    listeners.forEach((l) => l())
  }
  /* Another tab adding or removing a switcher account. */
  const onStorage = (e: StorageEvent) => {
    if (e.key === 'horizon-solid:accounts') refresh()
  }
  window.addEventListener('storage', onStorage)
  /* The switcher's other accounts' servers, from their DID documents (never guessed), one at a time. */
  let stopped = false
  void (async () => {
    for (const a of knownAccounts()) {
      if (stopped) return
      if (a.pdsUrl || a.did === current.did) continue
      const found = await resolvePdsForIdentifier(a.did).catch(() => null)
      if (found?.pdsUrl) notePdsUrl(a.did, found.pdsUrl)
    }
    refresh()
  })()

  const stopRuntime = startSystemAccounts({
    getState: () => ({accounts: accounts as never, currentBundleState: {did: current.did}}),
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
  })

  /* The current account's list, in the background. */
  void readList(current.did, current.pdsClient).finally(bumpSystemAccounts)

  return () => {
    stopped = true
    window.removeEventListener('storage', onStorage)
    stopRuntime()
  }
}
