/*
 * `#/state/queries/profile` for the shared modules: its query key, matching
 * the shared code exactly, and the cache helpers they call, as no-ops (the app's
 * client keeps no React Query profile cache).
 */
const RQKEY_ROOT = 'profile'
export const RQKEY = (did: string) => [RQKEY_ROOT, did]
export function precacheProfile(): void {}
export function findProfileQueryData(): undefined {
  return undefined
}
