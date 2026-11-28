/*
 * A stand-in for `#/state/queries/profile`, for the shared modules: its query
 * key, matching the original exactly, and the cache helpers they call, as
 * no-ops (Zenith keeps no React Query profile cache).
 */
const RQKEY_ROOT = 'profile'
export const RQKEY = (did: string) => [RQKEY_ROOT, did]
export function precacheProfile(): void {}
export function findProfileQueryData(): undefined {
  return undefined
}
