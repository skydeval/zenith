/*
 * A stand-in for `#/horizon/session/session-death`, for the shared modules. As
 * in the original, only a refresh failure in this window is a session's death (another
 * tab's sign-out, a popup replacing a session and Horizon's own
 * revocations never are), and every lost-listener hears of it, for any
 * account. Zenith's own "signed out" banner for the open account
 * is in auth.ts; nothing here touches the original's account store.
 */
import {addOAuthSessionDeletedListener, isOAuthRefreshFailure} from '../src/auth'

type LostListener = (did: string) => void
const lostListeners = new Set<LostListener>()

export function addOAuthSessionLostListener(listener: LostListener) {
  lostListeners.add(listener)
  return () => void lostListeners.delete(listener)
}

export function reportOAuthSessionLost(did: string) {
  lostListeners.forEach((listener) => listener(did))
}

/* Callers may pass an account store; Zenith has none to update. */
export function watchOAuthSessionDeath(_store?: unknown) {
  return addOAuthSessionDeletedListener((did, cause) => {
    if (isOAuthRefreshFailure(cause)) reportOAuthSessionLost(did)
  })
}
