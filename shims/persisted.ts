/*
 * A stand-in for `#/state/persisted`, for the shared modules. The original
 * keeps a whole saved state there (one zod-checked blob); Zenith has its own
 * session and never writes that store.
 *
 * `session.accounts` is the switcher's accounts, each an OAuth sign-in,
 * listed only once its server is known: the shared
 * routing sends an account's writes to the `pdsUrl` it finds here, so an
 * account is never listed with a guessed one (it falls back to the
 * published current clients instead, as when the list was empty). The
 * system accounts read it to tell which accounts are the switcher's (never
 * revoked by their sweep) and to act as one that is both.
 */
import {currentAccountDid, knownAccounts} from '../src/auth'

type Account = {did: string; handle: string; service: string; pdsUrl: string; isOauthSession: true}
type Session = {accounts: Account[]; currentAccount?: {did: string}}

function session(): Session {
  const accounts = knownAccounts()
    .filter((a): a is typeof a & {pdsUrl: string} => !!a.pdsUrl)
    .map((a) => ({did: a.did, handle: a.handle ?? a.did, service: a.pdsUrl, pdsUrl: a.pdsUrl, isOauthSession: true as const}))
  const current = currentAccountDid()
  return {accounts, currentAccount: current ? {did: current} : undefined}
}

export function get<T = unknown>(key: string): T {
  return (key === 'session' ? session() : undefined) as T
}

export async function write(_key: string, _value: unknown): Promise<void> {}

export function onUpdate(_key: string, _cb: (v: unknown) => void): () => void {
  return () => {}
}

export async function init(): Promise<void> {}
export async function clearStorage(): Promise<void> {}
