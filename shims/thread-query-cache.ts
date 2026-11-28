/*
 * A stand-in for `#/state/queries/usePostThread/queryCache`, for the shared
 * modules: the original holds React Query thread caches, which pull in the
 * whole query layer. Zenith keeps its threads itself (state/threads.ts), so Thread Lens finds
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
