/*
 * A stand-in for `#/state/cache/post-shadow`, for the shared modules: the
 * original is a React Query post shadow. Zenith keeps its own optimistic overrides
 * (state/interactions.ts, state/saved.ts), so these are no-ops here.
 */
export function updatePostShadow(): void {}
export function findShadowPosts(): never[] {
  return []
}
export function dangerousGetPostShadow(): undefined {
  return undefined
}
