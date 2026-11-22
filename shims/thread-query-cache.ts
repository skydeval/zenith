/*
 * `#/state/queries/usePostThread/queryCache` for the shared modules: the shared code's
 * React Query thread caches, which pull in its whole query layer. The app's
 * client keeps its threads itself (state/threads.ts), so Thread Lens finds
 * no stock placeholder here, and the cache edits are no-ops.
 */
export function getThreadPlaceholder(): undefined {
  return undefined
}
export function* getThreadPlaceholderCandidates(): Generator<never> {}
export function* findAllPostsInQueryData(): Generator<never> {}
export function* findAllProfilesInQueryData(): Generator<never> {}
export function createCacheMutator() {
  return new Proxy({}, {get: () => () => {}})
}
export function useUpdatePostThreadThreadgateQueryCache(): never {
  throw new Error('useUpdatePostThreadThreadgateQueryCache: not in Zenith')
}
